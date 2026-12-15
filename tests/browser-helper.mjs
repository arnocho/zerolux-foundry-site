import { spawn } from 'node:child_process';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { resolve, extname } from 'node:path';

// CDP pipes and intercepted resources keep the browser entirely offline.
export async function browser() {
  const profile = resolve('.verification/chromium');
  await mkdir(profile, { recursive: true });
  const child = spawn('chromium', [
    '--headless', '--no-sandbox', '--disable-gpu', '--disable-background-networking',
    '--disable-component-update', '--disable-default-apps', '--disable-sync',
    '--no-first-run', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let sequence = 0, buffer = '';
  const pending = new Map(), listeners = new Map();
  child.stdio[4].on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id) {
        const task = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) task.reject(new Error(JSON.stringify(message.error)));
        else task.resolve(message.result);
      } else for (const listener of listeners.get(message.method) ?? []) listener(message.params);
    }
  });
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const command = (method, params) => send(method, params, sessionId);
  const external = [], errors = [], resources = [];
  listeners.set('Runtime.exceptionThrown', [event => errors.push(event.exceptionDetails)]);
  listeners.set('Fetch.requestPaused', [async ({ requestId, request }) => {
    const url = new URL(request.url);
    if (url.hostname !== 'foundry.test') {
      external.push(request.url);
      await command('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
      return;
    }
    let path = url.pathname.replace(/^\/nested\//, '/');
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve('web', '.' + path);
    const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.woff2': 'font/woff2' };
    try {
      if (!file.startsWith(resolve('web') + '/')) throw new Error('Outside web');
      const data = await readFile(file);
      resources.push(url.pathname);
      await command('Fetch.fulfillRequest', { requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: types[extname(file)] ?? 'application/octet-stream' }],
        body: data.toString('base64') });
    } catch {
      await command('Fetch.fulfillRequest', { requestId, responseCode: 404 });
    }
  }]);
  await command('Page.enable');
  await command('Page.bringToFront');
  await command('Runtime.enable');
  await command('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async function wait(expression) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(`Timed out: ${expression}; ${JSON.stringify(await evaluate('({scrollY, innerHeight, hero: document.querySelector(".hero").getBoundingClientRect().toJSON()})'))}`);
  }
  let script;
  return { command, evaluate, wait, external, errors, resources,
    async viewport(width, height = 900) {
      await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    },
    async load({ prefix = '/', setup = '', js = true } = {}) {
      if (script) await command('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
      script = setup ? (await command('Page.addScriptToEvaluateOnNewDocument', { source: setup })).identifier : null;
      await command('Emulation.setScriptExecutionDisabled', { value: !js });
      await command('Page.navigate', { url: `http://foundry.test${prefix}?case=${++sequence}` });
      await wait('document.readyState === "complete" && !!document.querySelector(".hero")');
      if (js) await wait('document.querySelector(".mist").matches(".painted, .fallback")');
      await evaluate('document.fonts.ready.then(() => true)');
    },
    async key(key, code = key, modifiers = 0) {
      const virtual = { Tab: 9, Enter: 13, Escape: 27, ' ': 32 }[key];
      for (const type of ['keyDown', 'keyUp']) await command('Input.dispatchKeyEvent', {
        type, key, code, modifiers, windowsVirtualKeyCode: virtual,
        text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined,
      });
    },
    async close() {
      const exited = new Promise(resolve => child.once('exit', resolve));
      await send('Browser.close');
      await exited;
      await rm(profile, { recursive: true, force: true });
    },
  };
}
