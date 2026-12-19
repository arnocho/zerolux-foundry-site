import { resolve as temporaryPath } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { resolve as absolute } from 'node:path';

// CDP pipes and intercepted resources keep the browser entirely offline.
// `policy` also sends the content policy of the host. It is asked for by the checks that use the
// pages as a reader does: many others build their control cases by adding styles, which it refuses.
export async function browser({ policy = false } = {}) {
  // Keep the original resource paths, but give each browser its own disposable root.
  const absolute = (...parts) => parts[0] === '.verification-'
    ? temporaryPath(tmpdir(), '.verification-') : temporaryPath(...parts);
  const temporary = await mkdtemp(absolute('.verification-'));
  const resolve = (...parts) => parts[0] === '.verification/chromium'
    ? absolute(temporary, 'chromium') : absolute(...parts);
  let process, closed;
  async function cleanup() {
    try {
      if (process && process.exitCode === null && process.signalCode === null) process.kill('SIGKILL');
      await closed;
    } finally {
      await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
  try {
  const profile = resolve('.verification/chromium');
  await mkdir(profile, { recursive: true });
  const child = spawn('chromium', [
    '--headless', '--no-sandbox', '--disable-gpu', '--disable-background-networking',
    '--disable-component-update', '--disable-default-apps', '--disable-sync',
    '--no-first-run', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  process = child;
  closed = new Promise(resolve => child.once('close', resolve));
  let sequence = 0, buffer = '';
  const pending = new Map(), listeners = new Map();
  let failure;
  function fail(error) {
    failure = error;
    for (const task of pending.values()) task.reject(error);
    pending.clear();
  }
  child.once('error', fail);
  child.once('exit', () => fail(new Error('Browser exited')));
  child.stdio[3].on('error', fail);
  child.stdio[4].on('error', fail);
  child.stdio[4].on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id) {
        const task = pending.get(message.id);
        if (!task) continue;
        pending.delete(message.id);
        if (message.error) task.reject(new Error(JSON.stringify(message.error)));
        else task.resolve(message.result);
      } else for (const listener of listeners.get(message.method) ?? []) listener(message.params);
    }
  });
  function send(method, params = {}, sessionId) {
    if (failure) return Promise.reject(failure);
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
  // The pages are tested under the headers the host sends with them, read from its own file in web/.
  const rules = JSON.parse(await readFile(resolve('web', 'vercel.json'), 'utf8')).headers
    .map(rule => ({ match: new RegExp(`^${rule.source}$`), headers: rule.headers }));
  const headers = path => rules.filter(rule => rule.match.test(path)).flatMap(rule => rule.headers);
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
    const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp',
      '.ico': 'image/x-icon', '.png': 'image/png', '.jpg': 'image/jpeg', '.xml': 'application/xml', '.txt': 'text/plain' };
    // A navigation or the end of a test may drop an image still on its way: no one is left to read that answer.
    const answer = response => command('Fetch.fulfillRequest', { requestId, ...response }).catch(error => {
      if (!/Invalid InterceptionId|Session with given id not found|Browser exited/.test(error.message)) throw error;
    });
    let data;
    try {
      if (!file.startsWith(resolve('web') + '/')) throw new Error('Outside web');
      data = await readFile(file);
    } catch {
      await answer({ responseCode: 404 });
      return;
    }
    resources.push(url.pathname);
    await answer({ responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: types[extname(file)] ?? 'application/octet-stream' },
        ...headers(path).filter(({ key }) => policy || key !== 'Content-Security-Policy').map(({ key, value }) => ({ name: key, value }))],
      body: data.toString('base64') });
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
      // A page that sends its reader to the other language drops its context on the way.
      if (await evaluate(expression).catch(error => { if (!/context|navigat/i.test(error.message)) throw error; })) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(`Timed out: ${expression}; ${JSON.stringify(await evaluate('({scrollY, innerHeight, hero: document.querySelector(".hero").getBoundingClientRect().toJSON()})'))}`);
  }
  let languageScript;
  let script;
  return { command, evaluate, wait, external, errors, resources,
    async viewport(width, height = 900) {
      await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    },
    async load({ prefix = '/', setup = '', js = true } = {}) {
      const language = arguments[0]?.language ?? { languages: ['fr-FR'], language: 'fr-FR' };
      if (languageScript) await command('Page.removeScriptToEvaluateOnNewDocument', { identifier: languageScript });
      languageScript = (await command('Page.addScriptToEvaluateOnNewDocument', {
        source: `for (const [key, value] of Object.entries(${JSON.stringify(language)})) {
          Object.defineProperty(navigator, key, { configurable: true, value });
        }`,
      })).identifier;
      if (script) await command('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
      script = setup ? (await command('Page.addScriptToEvaluateOnNewDocument', { source: setup })).identifier : null;
      await command('Emulation.setScriptExecutionDisabled', { value: !js });
      await command('Page.navigate', { url: `http://foundry.test${prefix}?case=${++sequence}` });
      await wait('document.readyState === "complete" && !!document.querySelector(".hero") && document.documentElement.style.visibility !== "hidden"');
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
      if (failure) return cleanup();
      try {
      const exited = new Promise(resolve => child.once('exit', resolve));
      await send('Browser.close');
      await exited;
      await rm(profile, { recursive: true, force: true });
      } finally {
        await cleanup();
      }
    },
  };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
