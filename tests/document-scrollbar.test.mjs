import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browser } from './browser-helper.mjs';
import { classicScrollbar } from './classic-scrollbar-fixture.mjs';

const call = (fn, ...args) => `(${fn.toString()})(${args.map(arg => JSON.stringify(arg)).join(',')})`;
const legacy = ':root {scrollbar-width:auto; scrollbar-gutter:stable} :root::-webkit-scrollbar {display:revert}';
const selectors = ['#titre', '#demo-h', '#feat-h', '#proof-h', '.actions a', '#f0', '#f1', '#f2', '#shots-tab', '#checks-tab', '#review-tab'];
function rendered(selectors) {
  return selectors.flatMap(selector => [...document.querySelectorAll(selector)].map(e => {
    const s = getComputedStyle(e);
    return [selector, e.getClientRects().length && s.visibility !== 'hidden'
      ? e.innerText.replace(/\s+/gu, ' ').trim() : null];
  }));
}
function metrics() {
  const root = document.documentElement, body = document.body;
  return { viewport: innerWidth, root: root.clientWidth, body: body.getBoundingClientRect().width,
    horizontal: root.scrollWidth > innerWidth, long: root.scrollHeight > innerHeight,
    native: [root, body].every(e => !['hidden', 'clip'].includes(getComputedStyle(e).overflowY)),
    gutter: getComputedStyle(root).scrollbarGutter };
}
function fullWidth(state) {
  assert.equal(state.root, state.viewport, 'document scrollbar occupies no width');
  assert.equal(state.body, state.viewport, 'no reserved gutter or compensating body margin');
  assert.equal(state.horizontal, false, 'no horizontal overflow');
  assert.equal(state.native, true, 'native scrolling is not clipped or hidden');
  assert.equal(state.gutter, 'auto', 'no space reserved when overflow disappears');
}

// The shared browser helper stores its profile relative to cwd. Give it a complete
// disposable public tree, so neither captures nor profiles ever enter the checkout.
test('document scrollbar is hidden without losing space, input or nested scrollbars', { timeout: 120000 }, async t => {
  const cwd = process.cwd(), temporary = await mkdtemp(join(tmpdir(), 'foundry-document-scroll-'));
  let page;
  try {
    await cp(new URL('../web/', import.meta.url), join(temporary, 'web'), { recursive: true });
    process.chdir(temporary);
    page = await browser();
    t.after(() => page.close());
    const run = (fn, ...args) => page.evaluate(call(fn, ...args));
    const frame = () => run(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const fixture = async (css, verify) => {
      await run(css => {
        window.scrollFixture = document.createElement('style');
        scrollFixture.textContent = css; document.head.append(scrollFixture);
      }, css);
      try { await frame(); return await verify(); }
      finally { await run(() => scrollFixture.remove()); await frame(); }
    };
    const media = (motion = 'reduce', forced = 'none') => page.command('Emulation.setEmulatedMedia', {
      media: 'screen', features: [{name: 'prefers-reduced-motion', value: motion}, {name: 'forced-colors', value: forced}],
    });
    const tabTo = async selector => {
      for (let i = 0; i < 50; i++) {
        await page.key('Tab');
        if (await run(selector => document.activeElement.matches(selector), selector)) return;
      }
      assert.fail(`Keyboard cannot reach ${selector}`);
    };
    const nativeInput = async width => {
      await run(() => { document.activeElement.blur(); scrollTo(0, 0); });
      await frame();
      await page.command('Input.dispatchMouseEvent', {
        type: 'mouseWheel', x: width / 2, y: 450, deltaX: 0, deltaY: 400,
      });
      await page.wait('scrollY > 0');
      await run(() => scrollTo(0, 0)); await frame();
      for (const type of ['keyDown', 'keyUp']) await page.command('Input.dispatchKeyEvent', {
        type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34,
      });
      await page.wait('scrollY > 0');
      await run(() => scrollTo(0, 0)); await frame();
      await page.command('Emulation.setTouchEmulationEnabled', { enabled: true });
      await page.command('Input.synthesizeScrollGesture', {
        x: width / 2, y: 600, yDistance: -350, gestureSourceType: 'touch', speed: 800,
      });
      await page.wait('scrollY > 0');
      await run(() => scrollTo(0, 0)); await frame();
    };
    const nested = async () => {
      const state = await run(() => {
        const e = document.querySelector('#scroll-probe'), s = getComputedStyle(e);
        e.scrollTop = 100;
        return { standard: s.scrollbarWidth, webkit: getComputedStyle(e, '::-webkit-scrollbar').display,
          gutter: e.offsetWidth - e.clientWidth, scrolled: e.scrollTop > 0 };
      });
      assert.equal(state.standard, 'auto', 'inner scrollbar keeps its standard style');
      assert.notEqual(state.webkit, 'none', 'inner WebKit scrollbar is not suppressed');
      assert.ok(state.gutter > 0, 'classic inner scrollbar remains visible');
      assert.equal(state.scrolled, true);
    };

    await t.test('unchanged controls and rendered labels establish the baseline first', async () => {
      for (const width of [320, 1440]) {
        await page.viewport(width); await media(); await page.load();
        const before = await fixture(legacy, async () => {
          const state = await run(metrics);
          assert.ok(state.root < state.viewport, 'legacy control has a classic scrollbar');
          await nativeInput(width);
          await tabTo('.actions a[href="#demo"]'); await page.key('Enter');
          await page.wait('location.hash === "#demo" && document.activeElement.id === "demo"');
          const labels = await run(rendered, selectors);
          assert.ok(labels.every(([, text]) => text), 'stable headings and labels are rendered');
          return labels;
        });
        assert.deepEqual(await run(rendered, selectors), before, 'compare normalized rendered text to rendered text');
      }
    });

    await t.test('classic capture controls are explicit, reversible and isolated from real page loads', async () => {
      for (const width of [320, 1440]) {
        for (const motion of ['no-preference', 'reduce']) {
          await page.viewport(width); await media(motion); await page.load();
          fullWidth(await run(metrics));
          const before = await run(rendered, selectors);
          const remove = await classicScrollbar(page);
          const state = await run(metrics);
          assert.ok(state.root < state.viewport, 'control really restores a visible classic scrollbar');
          assert.equal(state.gutter, 'stable');
          assert.equal(state.native, true);
          const viewportUnitWidth = await run(() => {
            const probe = document.createElement('div');
            probe.style.cssText = 'position:fixed;width:100vw;height:0';
            document.body.append(probe);
            const width = probe.getBoundingClientRect().width;
            probe.remove();
            return width;
          });
          assert.equal(viewportUnitWidth, state.root, 'classic fixture restores viewport units as well as the visible scrollbar');
          assert.deepEqual(await run(rendered, selectors), before);
          await remove();
          fullWidth(await run(metrics));
          assert.deepEqual(await run(rendered, selectors), before);
          // A control must neither persist across navigation nor alter the default
          // capture contract. Check actual page geometry in both motion modes.
          await classicScrollbar(page); await page.load();
          fullWidth(await run(metrics));
          const geometry = () => [...document.querySelectorAll('.destination h2')].map(e => {
            const r = e.getBoundingClientRect();
            return [r.x, r.y + scrollY, r.width, r.height, getComputedStyle(e).fontSize];
          });
          const positions = await run(geometry);
          for (const id of ['demo', 'fonctionnalites', 'console']) {
            const clip = await run(id => {
              const r = document.getElementById(id).getBoundingClientRect();
              return { x: 0, y: r.y + scrollY, width: innerWidth, height: r.height, scale: 1 };
            }, id);
            await page.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
            assert.deepEqual(await run(geometry), positions);
            fullWidth(await run(metrics));
          }
        }
      }
    });

    await t.test('first frame and responsive boundaries use the entire viewport', async () => {
      const setup = call(() => {
        for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
          Object.defineProperty(window, name, { get() { throw Error('Storage accessed'); } });
        }
        Object.defineProperty(document, 'cookie', {
          get() { throw Error('Cookie read'); }, set() { throw Error('Cookie write'); },
        });
      }) + `;document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(() => {
        window.firstScrollFrame = (${metrics.toString()})();
      }), {once:true});`;
      for (const width of [280, 319, 320, 321, 364, 365, 366, 389, 390, 391, 434, 435, 436,
        499, 500, 501, 568, 569, 570, 759, 760, 761, 929, 930, 931, 1099, 1100, 1101, 1440, 1920]) {
        await page.viewport(width); await media(); await page.load({ setup });
        await page.wait('!!window.firstScrollFrame');
        fullWidth(await run(() => firstScrollFrame));
        fullWidth(await run(metrics));
        assert.equal((await run(metrics)).long, true);
        // Natural overflow disappearance must not move centered titles.
        const horizontal = () => run(() => [...document.querySelectorAll('.destination h2')].map(e => {
          const r = e.getBoundingClientRect(); return [r.x, r.width];
        }));
        const before = await horizontal();
        await page.viewport(width, 24000);
        assert.equal((await run(metrics)).long, false);
        fullWidth(await run(metrics)); assert.deepEqual(await horizontal(), before);
        await page.viewport(width); assert.deepEqual(await horizontal(), before);
      }
    });

    await t.test('wheel, touch, keyboard, anchors and visible focus survive modes and missing scripts or fonts', async () => {
      for (const width of [320, 1440]) {
        for (const mode of ['ordinary', 'reduced', 'forced', 'no-scripts', 'no-fonts']) {
          await page.viewport(width); await media(mode === 'ordinary' ? 'no-preference' : 'reduce', mode === 'forced' ? 'active' : 'none');
          if (mode === 'no-fonts') await rename(join(temporary, 'web/fonts'), join(temporary, 'fonts'));
          try {
            await page.load({ js: mode !== 'no-scripts' });
            // Application scripts were skipped during navigation. Re-enable only
            // evaluation callbacks so the input probes can await animation frames.
            if (mode === 'no-scripts') await page.command('Emulation.setScriptExecutionDisabled', { value: false });
            fullWidth(await run(metrics));
            await page.key('Tab');
            const focus = await run(() => {
              const e = document.activeElement, r = e.getBoundingClientRect(), s = getComputedStyle(e);
              return { skip: e.matches('.skip-link:focus-visible'), outline: s.outlineStyle,
                width: parseFloat(s.outlineWidth), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
            });
            assert.equal(focus.skip, true); assert.equal(focus.inside, true);
            assert.notEqual(focus.outline, 'none'); assert.ok(focus.width >= 3);
            const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
            assert.equal(Buffer.from(data, 'base64').readUInt32BE(16), width);
            await nativeInput(width);
            await tabTo('.actions a[href="#demo"]'); await page.key('Enter');
            await page.wait('location.hash === "#demo" && scrollY > 0');
            assert.equal(await run(() => document.activeElement.id), 'demo');
            assert.equal(await run(() => getComputedStyle(document.querySelector('#demo-h')).textDecorationLine), 'underline');
            fullWidth(await run(metrics));
          } finally {
            if (mode === 'no-fonts') await rename(join(temporary, 'fonts'), join(temporary, 'web/fonts'));
          }
        }
      }
    });

    await t.test('standard and WebKit paths independently hide only the document scrollbar', async () => {
      await page.viewport(1440); await media(); await page.load();
      await run(() => {
        const probe = document.createElement('div'); probe.id = 'scroll-probe';
        probe.style.cssText = 'position:fixed;left:0;top:200px;width:120px;height:80px;overflow:auto';
        const content = document.createElement('div'); content.style.height = '400px';
        probe.append(content); document.body.append(probe);
      });
      // Validate the unrelated inner control against unchanged document behavior.
      await fixture(legacy, nested);
      await nested(); fullWidth(await run(metrics));
      await fixture(':root {scrollbar-width:auto}', async () => {
        fullWidth(await run(metrics)); await nested(); await nativeInput(1440);
      });
      await fixture(':root::-webkit-scrollbar {display:block; width:15px}', async () => {
        fullWidth(await run(metrics)); await nested(); await nativeInput(1440);
      });
      for (const css of [legacy,
        ':root {scrollbar-width:auto;scrollbar-color:transparent transparent;scrollbar-gutter:stable} :root::-webkit-scrollbar {display:block;width:15px;background:transparent}',
        ':root {scrollbar-gutter:stable both-edges}',
        'html {overflow-y:hidden}', 'html {overflow-y:clip}', 'body {overflow-y:hidden}',
        'body {width:calc(100% - 15px)}', 'body {width:calc(100% + 15px)}']) {
        fullWidth(await run(metrics));
        await fixture(css, async () => {
          const state = await run(metrics);
          assert.throws(() => fullWidth(state), { code: 'ERR_ASSERTION' }, css);
        });
        fullWidth(await run(metrics));
      }
      for (const css of ['* {scrollbar-width:none}', '*::-webkit-scrollbar {display:none}']) {
        await nested();
        await fixture(css, () => assert.rejects(nested, { code: 'ERR_ASSERTION' }, css));
        await nested();
      }
      await run(() => document.querySelector('#scroll-probe').remove());
      // Capture must not perturb typography now that no gutter exists.
      const before = await run(() => [...document.querySelectorAll('.destination h2')].map(e => {
        const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height, getComputedStyle(e).fontSize];
      }));
      await page.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
        clip: { x: 0, y: 900, width: 1440, height: 1600, scale: 1 } });
      assert.deepEqual(await run(() => [...document.querySelectorAll('.destination h2')].map(e => {
        const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height, getComputedStyle(e).fontSize];
      })), before);
    });
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  } finally {
    try { await page?.close(); }
    finally { process.chdir(cwd); await rm(temporary, { recursive: true, force: true }); }
  }
});
