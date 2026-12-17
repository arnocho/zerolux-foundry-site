import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { mkdtemp, rm, stat, symlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const call = (fn, ...args) => `(${fn})(${args.map(arg => JSON.stringify(arg)).join(',')})`;
// Native frame turns remain available for screenshots and style commits. All application
// work is held by this deterministic clock, so early-control checks cannot race a fast CPU.
function installClock() {
  const tasks = new Map();
  let id = 0;
  const queue = (kind, fn) => { tasks.set(++id, { kind, fn }); return id; };
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = fn => queue('frame', fn);
  window.cancelAnimationFrame = id => tasks.delete(id);
  window.setTimeout = fn => queue('timer', fn);
  window.clearTimeout = id => tasks.delete(id);
  window.setInterval = fn => queue('interval', fn);
  window.clearInterval = id => tasks.delete(id);
  window.mistClock = {
    tasks, frame, uploads: [],
    step() {
      const task = tasks.entries().next().value;
      if (!task) return false;
      if (task[1].kind !== 'interval') tasks.delete(task[0]);
      task[1].fn(); return true;
    },
    finish() { let n = 0; while (this.step()) { if (++n > 250) throw Error('Residual work'); } return n; },
  };
  const put = CanvasRenderingContext2D.prototype.putImageData;
  CanvasRenderingContext2D.prototype.putImageData = function (...args) {
    mistClock.uploads.push(this.canvas.id || 'grain');
    return put.apply(this, args);
  };
  for (const name of ['MessageChannel', 'requestIdleCallback', 'scheduler', 'localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(window, name, { configurable: true, get() { throw Error(`Unexpected ${name}`); } });
  }
  Object.defineProperty(document, 'cookie', { get() { throw Error('Cookie read'); }, set() { throw Error('Cookie write'); } });
}
function texts() {
  const selectors = ['h1', '.intro p', '.logos', '.destination h2', '.choices button', '.play', '.actions a'];
  return selectors.map(selector => [...document.querySelectorAll(selector)]
    .filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
    .map(e => e.innerText.replace(/\s+/gu, ' ').trim()));
}
function composition() {
  return ['header', 'h1', '.intro p', '.hero .actions', '.logos', '.mist'].map(selector => {
    const r = document.querySelector(selector).getBoundingClientRect();
    return [r.x + scrollX, r.y + scrollY, r.width, r.height];
  });
}
function state() {
  const mist = document.querySelector('.mist');
  return { painted: mist.classList.contains('painted'), running: mist.classList.contains('running'),
    gradient: getComputedStyle(mist).backgroundImage,
    filters: [...mist.querySelectorAll('canvas')].map(e => getComputedStyle(e).filter),
    uploads: mistClock.uploads, tasks: mistClock.tasks.size };
}

// Using finally and an abort listener guarantees cleanup even when assertions or
// cancellation abort a check. The existing driver owns and closes its CDP pipes and child.
async function usingBrowser(t, check) {
  const cwd = process.cwd(), temporary = await mkdtemp(join(tmpdir(), 'mist-browser-'));
  let page, closing;
  const close = () => closing ??= page?.close();
  const abort = () => { void close().catch(() => {}); };
  try {
    await symlink(resolve(cwd, 'web'), join(temporary, 'web'), 'dir');
    process.chdir(temporary);
    page = await browser();
    t.signal.addEventListener('abort', abort, { once: true });
    return await check(page);
  } finally {
    t.signal.removeEventListener('abort', abort);
    try { await close(); }
    finally { process.chdir(cwd); await rm(temporary, { recursive: true, force: true }); }
  }
}

test('first paint, stable rendered text and early keyboard controls at narrow and wide widths', { timeout: 60000 }, async t => {
  await usingBrowser(t, async page => {
    for (const width of [320, 1440]) {
      await page.viewport(width);
      // A rendered, unenhanced control uses exactly the same extraction and whitespace rules.
      await page.load({ js: false, prefix: '/nested/' });
      const baseline = await referenceTexts(page);
      assert.deepEqual(baseline[3], ['Du ticket à l’écran.', 'Rien ne passe sans avoir été testé et relu.', 'Ce site est livré par Foundry.', 'Gardez la main sur votre backlog.', 'Bientôt dans vos outils.', 'Lancez votre premier ticket.']);
      assert.ok(baseline.every(group => group.length && group.every(Boolean)));
      await page.command('Emulation.setScriptExecutionDisabled', { value: false });
      const { identifier } = await page.command('Page.addScriptToEvaluateOnNewDocument', { source: call(installClock) });
      try {
        await page.command('Page.navigate', { url: 'http://foundry.test/nested/' });
        await page.wait('document.readyState === "complete" && !!window.mistClock && !!document.querySelector(".hero")');
        await page.evaluate('document.fonts.ready.then(() => true)');
        assert.deepEqual(await page.evaluate(call(texts)), baseline);
        const initial = await page.evaluate(call(state));
        assert.equal(initial.painted, false);
        assert.equal(initial.tasks, 1);
        assert.deepEqual(initial.uploads, []);
        assert.match(initial.gradient, /radial-gradient/);
        assert.deepEqual(initial.filters, ['opacity(0)', 'opacity(0)']);
        const layout = await page.evaluate(call(composition));
        assert.equal(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        const first = await page.command('Page.captureScreenshot', { format: 'png' });
        assert.equal(Buffer.from(first.data, 'base64').readUInt32BE(16), width);
        await page.evaluate('for (let i = 0; i < 30; i++) mistClock.step()');
        const partial = await page.evaluate(call(state));
        assert.equal(partial.painted, false);
        assert.deepEqual(partial.uploads, []);
        const during = await page.command('Page.captureScreenshot', { format: 'png' });
        assert.equal(during.data, first.data, 'Partial work leaves the first gradient paint intact');

        // The native keyboard checks run while incomplete artwork is still held.
        await page.key('Tab');
        assert.equal(await page.evaluate('document.activeElement.className'), 'skip-link');
        assert.equal(await page.evaluate('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
        await page.key('Enter');
        assert.equal(await page.evaluate('document.activeElement.id'), 'contenu');
        const focus = async selector => {
          await page.evaluate(call(selector => document.querySelector(selector).focus({ preventScroll: true }), selector));
          assert.equal(await page.evaluate('document.activeElement.matches(":focus-visible")'), true);
          assert.equal(await page.evaluate('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
        };
        if (width === 320) {
          await focus('.menu'); await page.key('Enter');
          assert.equal(await page.evaluate('document.querySelector(".menu").getAttribute("aria-expanded")'), 'true');
          await page.key('Escape');
        }
        await focus('.theme-switch');
        const checked = await page.evaluate('document.activeElement.getAttribute("aria-checked")');
        await page.key(' ');
        assert.equal(await page.evaluate('document.activeElement.getAttribute("aria-checked")'), String(checked !== 'true'));
        await focus('#f1'); await page.key('Enter');
        assert.equal(await page.evaluate('document.querySelector("#f1").getAttribute("aria-expanded")'), 'true');
        await focus('#t3'); await page.key('Enter');
        assert.equal(await page.evaluate('document.activeElement.getAttribute("aria-current")'), 'step');
        // Hold the replay: only the mist must remain scheduled for the checks below.
        await focus('.pace'); await page.key('Enter');
        assert.equal((await page.evaluate(call(state))).painted, false);

        await page.evaluate('scrollTo(0,0); document.activeElement.blur()');
        await page.evaluate('new Promise(resolve => mistClock.frame(() => mistClock.frame(resolve)))');
        await page.evaluate('mistClock.finish()');
        assert.equal((await page.evaluate(call(state))).painted, true);
        assert.equal((await page.evaluate(call(state))).tasks, 0);
        assert.deepEqual((await page.evaluate(call(state))).uploads.sort(), ['grain', 'sky', 'veil']);
        // Sample transition start and middle deterministically through the Web Animations API.
        const fades = await page.evaluate(call(() => ['#sky', '#veil', '.mist .grain'].map(selector => {
          const layer = document.querySelector(selector);
          getComputedStyle(layer).filter;
          const transition = layer.getAnimations().find(a => a.transitionProperty === 'filter');
          if (!transition) return null;
          transition.pause(); transition.currentTime = 0;
          const start = getComputedStyle(layer).filter;
          transition.currentTime = 300;
          const middle = getComputedStyle(layer).filter;
          transition.finish();
          return { start, middle, end: getComputedStyle(layer).filter };
        })));
        for (const fade of fades) {
          assert.ok(fade, 'Every completed layer fades over the gradient');
          assert.equal(fade.start, 'opacity(0)');
          const opacity = Number(fade.middle.match(/[\d.]+/)[0]);
          assert.ok(opacity > 0 && opacity < 1);
          assert.equal(fade.end, 'none');
        }
        assert.deepEqual(fades[0], fades[1]);
        assert.deepEqual(fades[0], fades[2]);
        await page.evaluate(call(() => {
          for (const animation of document.querySelector('.mist').getAnimations({ subtree: true })) {
            if (animation.transitionProperty) animation.finish();
          }
        }));
        assert.equal(await page.evaluate('document.querySelector(".mist").getAnimations({subtree:true}).length'), 2);
        assert.equal(await page.evaluate('mistClock.tasks.size'), 0);
        assert.deepEqual(await page.evaluate(call(composition)), layout, 'Preparation preserves the composition');
        const final = await page.command('Page.captureScreenshot', { format: 'png' });
        assert.equal(Buffer.from(final.data, 'base64').readUInt32BE(16), width);
        assert.notEqual(final.data, first.data, 'Completed artwork is actually visible');
      } finally { await page.command('Page.removeScriptToEvaluateOnNewDocument', { identifier }); }
    }
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  });
});

test('ordinary browser timers finish offline, reduced motion and deferred failures leave no preparation loop', { timeout: 30000 }, async t => {
  await usingBrowser(t, async page => {
    await page.viewport(320);
    const absent = `for (const name of ['MessageChannel','requestIdleCallback','scheduler']) delete window[name];`;
    await page.load({ prefix: '/nested/', setup: absent });
    assert.equal(await page.evaluate('document.querySelector(".mist").classList.contains("painted")'), true);
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.load({ setup: absent });
    assert.equal(await page.evaluate('document.querySelector(".mist").getAnimations({subtree:true}).length'), 0);
    assert.equal(await page.evaluate('getComputedStyle(document.querySelector("#sky")).filter'), 'none');
    await page.load({ setup: absent + `HTMLCanvasElement.prototype.toDataURL = () => { throw Error('Deferred graphics failure'); };` });
    assert.equal(await page.evaluate('document.querySelector(".mist").classList.contains("fallback")'), true);
    assert.equal(await page.evaluate('getComputedStyle(document.querySelector("#sky")).display'), 'none');
    await page.evaluate('document.querySelector(".menu").focus()'); await page.key('Enter');
    assert.equal(await page.evaluate('document.querySelector(".menu").getAttribute("aria-expanded")'), 'true');
    assert.deepEqual(page.external, []); assert.deepEqual(page.errors, []);
  });
});

test('browser verification releases resources after success, an assertion and explicit cancellation', { timeout: 30000 }, async t => {
  const children = [], profiles = [], spawn = childProcess.spawn;
  t.mock.method(childProcess, 'spawn', (file, args, options) => {
    profiles.push(args.find(arg => arg.startsWith('--user-data-dir=')).slice('--user-data-dir='.length));
    const child = spawn(file, args, options); children.push(child); return child;
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  for (const outcome of ['success', 'assertion', 'cancellation']) {
    const controller = new AbortController();
    const check = () => usingBrowser({ signal: controller.signal }, async page => {
      await page.command('Page.addScriptToEvaluateOnNewDocument', { source: call(installClock) });
      await page.command('Page.navigate', { url: 'http://foundry.test/nested/' });
      await page.wait('document.readyState === "complete" && !!window.mistClock && mistClock.tasks.size === 1');
      if (outcome === 'cancellation') controller.abort();
      if (outcome !== 'success') assert.fail(outcome);
    });
    if (outcome === 'success') await check();
    else await assert.rejects(check, { message: outcome, code: 'ERR_ASSERTION' });
    const child = children.at(-1);
    assert.ok(child.exitCode !== null || child.signalCode !== null, 'Browser process has terminated');
    assert.equal(child.stdio[3].destroyed, true);
    assert.equal(child.stdio[4].destroyed, true);
    await assert.rejects(stat(dirname(profiles.at(-1))), { code: 'ENOENT' });
  }
});

// Shared content still comes from rendered text. Only interactive control labels
// come from the static DOM, where the controls themselves may be hidden.
async function referenceTexts(page) {
  const baseline = await page.evaluate(call(texts));
  const entries = await page.evaluate(call(() =>
    ['.choices button', '.play'].map(selector =>
      [...document.querySelectorAll(selector)].map(el => {
        const copy = el.cloneNode(true);
        copy.querySelectorAll('svg, [aria-hidden=true]').forEach(node => node.remove());
        return { id: el.id, label: copy.textContent.replace(/\s+/gu, ' ').trim() };
      }))));
  assert.deepEqual(entries.map(group => group.map(entry => entry.id)), [
    ['f0', 'f1', 'f2'], ['t1', 't2', 't3', 't4'],
  ]);
  const controls = entries.map(group => group.map(entry => entry.label));
  for (const labels of controls) {
    assert.ok(labels.every(Boolean), 'Every static control needs a nonempty label');
  }
  [baseline[4], baseline[5]] = controls;
  return baseline;
}

const controlSelectors = ['#f0', '#f1', '#f2', '#t1', '#t2', '#t3', '#t4'];

// Retain the original nodes (including listeners), and restore their position
// even when a mutation removes or moves its clone or an assertion fails.
async function withTextMutation(page, selector, change, check) {
  await page.evaluate(call(selector => {
    const original = document.querySelector(selector);
    const marker = document.createComment('text regression');
    const copy = original.cloneNode(true);
    original.replaceWith(marker);
    marker.after(copy);
    window.restoreTextMutation = () => {
      copy.remove();
      marker.replaceWith(original);
      delete window.restoreTextMutation;
    };
  }, selector));
  try {
    await page.evaluate(`(${change})(document.querySelector(${JSON.stringify(selector)}))`);
    await check();
  } finally {
    await page.evaluate('window.restoreTextMutation()');
  }
}

const textChanges = {
  display: el => el.style.setProperty('display', 'none', 'important'),
  visibility: el => el.style.setProperty('visibility', 'hidden', 'important'),
  labelHidden: el => {
    const label = document.createElement('span');
    label.textContent = el.textContent;
    label.style.display = 'none';
    el.replaceChildren(label);
  },
  rename: el => { el.textContent = 'Unexpected title'; },
  empty: el => { el.textContent = ''; },
  whitespace: el => { el.textContent = ' \n\t\u00a0 '; },
  remove: el => el.remove(),
  reorder: el => {
    const group = [...document.querySelectorAll(el.matches('.play') ? '.play' : '.choices button')];
    if (el === group[0]) group.at(-1).after(el);
    else group[0].before(el);
  },
  wrongId: el => { el.id = 'unexpected-control'; },
  decorationsOnly: el => {
    el.innerHTML = '<svg><title>Icon title</title><text>Icon text</text></svg><span aria-hidden="true">+</span>';
  },
  markup: el => {
    const label = el.textContent.replace(/\s+/gu, ' ').trim();
    el.innerHTML = '<svg><title>Icon title</title></svg><span aria-hidden="true" hidden>Decoration</span>';
    const span = document.createElement('span');
    span.textContent = ` \n ${label}\t `;
    el.append(span);
  },
};

test('static control labels survive hidden commands but reject missing, empty or reordered HTML', { timeout: 30000 }, async t => {
  await usingBrowser(t, async page => {
    for (const width of [320, 1440]) {
      await page.viewport(width);
      await page.load({ js: false, prefix: '/nested/' });
      const baseline = await referenceTexts(page);
      const rendered = await page.evaluate(call(texts));
      for (const index of [0, 1, 2, 3, 6]) assert.deepEqual(baseline[index], rendered[index]);
      for (const selector of [...controlSelectors, '.choices', '.tickets']) {
        for (const change of ['display', 'visibility']) {
          await withTextMutation(page, selector, textChanges[change], async () => {
            assert.deepEqual(await referenceTexts(page), baseline, `${width}: static ${selector} ${change}`);
          });
        }
      }
      for (const [index, selector] of controlSelectors.entries()) {
        const group = index < 3 ? 4 : 5, position = index < 3 ? index : index - 3;
        for (const change of ['remove', 'empty', 'whitespace', 'decorationsOnly', 'reorder', 'wrongId']) {
          await withTextMutation(page, selector, textChanges[change], async () => {
            await assert.rejects(() => referenceTexts(page), { code: 'ERR_ASSERTION' }, `${width}: ${selector} ${change}`);
          });
          assert.deepEqual(await referenceTexts(page), baseline);
        }
        for (const change of ['markup', 'labelHidden']) {
          await withTextMutation(page, selector, textChanges[change], async () => {
            assert.deepEqual(await referenceTexts(page), baseline, 'Static labels survive nested markup and hidden text');
          });
        }
        await withTextMutation(page, selector, textChanges.rename, async () => {
          const expected = structuredClone(baseline);
          expected[group][position] = 'Unexpected title';
          assert.deepEqual(await referenceTexts(page), expected, 'Labels are read from HTML, not hardcoded');
        });
      }
      for (const selector of ['.choices', '.tickets']) {
        await withTextMutation(page, selector, el => el.append(el.querySelector('button').cloneNode(true)), async () => {
          await assert.rejects(() => referenceTexts(page), { code: 'ERR_ASSERTION' }, 'Extra controls cannot enter the reference');
        });
      }
      assert.deepEqual(await referenceTexts(page), baseline);
    }
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  });
});

test('first paint detects invisible, missing, renamed or reordered commands and lost shared text', { timeout: 30000 }, async t => {
  await usingBrowser(t, async page => {
    for (const width of [320, 1440]) {
      await page.viewport(width);
      await page.load({ js: false, prefix: '/nested/' });
      const baseline = await referenceTexts(page);
      await page.evaluate(call(() => {
        const style = document.createElement('style');
        style.textContent = '.choices button, .play {display:none!important}';
        document.head.append(style);
      }));
      assert.deepEqual((await page.evaluate(call(texts))).slice(4, 6), [[], []]);
      assert.deepEqual(await referenceTexts(page), baseline);
      // A hidden shared heading must remain absent from the rendered reference.
      await withTextMutation(page, '#feat-h', textChanges.display, async () => {
        const expected = structuredClone(baseline);
        expected[3].splice(3, 1);
        assert.deepEqual(await referenceTexts(page), expected);
      });
      await page.command('Emulation.setScriptExecutionDisabled', { value: false });
      const { identifier } = await page.command('Page.addScriptToEvaluateOnNewDocument', { source: call(installClock) });
      try {
        await page.command('Page.navigate', { url: 'http://foundry.test/nested/' });
        await page.wait('document.readyState === "complete" && !!window.mistClock && !!document.querySelector(".hero")');
        await page.evaluate('document.fonts.ready.then(() => true)');
        const actual = () => page.evaluate(call(texts));
        assert.deepEqual(await actual(), baseline);
        for (const selector of controlSelectors) {
          await withTextMutation(page, selector, textChanges.markup, async () => {
            assert.deepEqual(await actual(), baseline, 'Visible nested labels retain the same whitespace rules');
          });
        }
        const commonSelectors = ['h1', '.intro p', '.logos', '#demo-h', '#feat-h', '#bridge-h', '.actions a'];
        for (const selector of [...controlSelectors, ...commonSelectors]) {
          for (const change of ['display', 'visibility', 'labelHidden', 'rename', 'empty', 'whitespace', 'remove',
            ...(controlSelectors.includes(selector) ? ['reorder'] : [])]) {
            await withTextMutation(page, selector, textChanges[change], async () => {
              assert.notDeepEqual(await actual(), baseline, `${width}: interactive ${selector} ${change}`);
            });
            assert.deepEqual(await actual(), baseline, 'Every mutation is restored independently');
          }
        }
        for (const selector of ['.choices', '.tickets']) {
          for (const change of ['display', 'visibility']) {
            await withTextMutation(page, selector, textChanges[change], async () => {
              assert.notDeepEqual(await actual(), baseline, 'Hidden ancestors cannot expose interactive labels');
            });
          }
        }
        assert.deepEqual(await actual(), baseline);
        const initial = await page.evaluate(call(state));
        assert.equal(initial.painted, false);
        assert.equal(initial.tasks, 1);
        assert.deepEqual(initial.uploads, []);
      } finally { await page.command('Page.removeScriptToEvaluateOnNewDocument', { identifier }); }
    }
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  });
});
