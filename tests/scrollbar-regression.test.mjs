import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';
import { classicScrollbar } from './classic-scrollbar-fixture.mjs';

const ids = ['demo', 'fonctionnalites', 'integrations'];
const geometry = page => page.evaluate(`(() => {
  const selectors = ['.hero h1', '#demo-h', '#feat-h', '#bridge-h', '.choices', '.window'];
  return selectors.map(selector => {
    const nodes = document.querySelectorAll(selector);
    if (nodes.length !== 1) throw Error('Ambiguous or missing geometry target: ' + selector);
    const e = nodes[0], r = e.getBoundingClientRect();
    return [selector, r.x, r.y + scrollY, r.width, r.height, getComputedStyle(e).fontSize];
  });
})()`);
const headings = async page => (await geometry(page)).filter(([s]) => /-h$/.test(s));
const settle = page => page.wait(`document.querySelector('#fonctionnalites').getAnimations({subtree:true})
  .every(a => a.playState === 'finished')`);

async function load(page, width, motion = 'reduce') {
  // Reset Chromium's layout viewport after a previous capture before taking a baseline.
  await page.viewport(width + 1);
  await page.viewport(width);
  await page.command('Emulation.setEmulatedMedia', {
    features: [{name: 'prefers-reduced-motion', value: motion}],
  });
  await page.load();
  await settle(page);
}

async function capture(page, id) {
  const clip = await page.evaluate(`(() => {
    const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();
    return {x: 0, y: r.y + scrollY, width: innerWidth, height: r.height, scale: 1};
  })()`);
  const { data } = await page.command('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true, clip,
  });
  const png = Buffer.from(data, 'base64');
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), clip.width);
  // No screenshot files or browser artifacts survive the test.
}

async function nativeScrolling(page, width) {
  assert.equal(await page.evaluate(`(() => {
    const root = document.documentElement, s = getComputedStyle(root);
    return root.clientWidth < innerWidth && root.scrollHeight > innerHeight &&
      !['hidden', 'clip'].includes(s.overflowY) && s.scrollbarWidth !== 'none' &&
      getComputedStyle(root, '::-webkit-scrollbar').display !== 'none';
  })()`), true, 'classic scrollbar remains visible and available');
  await page.evaluate('document.activeElement.blur(); scrollTo(0, 0)');
  await page.command('Input.dispatchMouseEvent', {
    type: 'mouseWheel', x: width / 2, y: 450, deltaX: 0, deltaY: 400,
  });
  await page.wait('scrollY > 0');
  await page.evaluate('scrollTo(0, 0)');
  for (const type of ['keyDown', 'keyUp']) await page.command('Input.dispatchKeyEvent', {
    type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34,
  });
  await page.wait('scrollY > 0');
  await page.evaluate('scrollTo(0, 0)');
}

for (const motion of ['no-preference', 'reduce']) {
  test(`all destination dimensions and typography survive clipped capture: ${motion}`, {timeout: 60000}, async t => {
    const page = await browser();
    t.after(() => page.close());
    for (const width of [320, 1440]) {
      await load(page, width, motion);
      // These assertions intentionally cover the visible-scrollbar control.
      await classicScrollbar(page);
      await nativeScrolling(page, width);
      const before = await geometry(page);
      for (const id of ids) {
        await capture(page, id);
        assert.deepEqual(await geometry(page), before,
          `${width}, ${id}: x, document y, width, height AND font size stay fixed`);
      }
      // CDP capture temporarily expands Chromium's layout viewport. Restore the
      // normal viewport before checking its native scrollbar and scrolling again.
      await page.viewport(width + 1);
      await page.viewport(width);
      assert.deepEqual(await geometry(page), before, 'restoring the native viewport is stable');
      await nativeScrolling(page, width);
    }
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  });
}

test('measurement controls isolate viewport typography from gutter and unrelated sample text', {timeout: 30000}, async t => {
  const page = await browser();
  t.after(() => page.close());
  for (const motion of ['no-preference', 'reduce']) {
    await load(page, 1440, motion);
    await classicScrollbar(page);
    // Validate the fixed control first, then change only heading sizing to the former rule.
    const fixed = await headings(page);
    await capture(page, 'demo');
    assert.deepEqual(await headings(page), fixed);
    await load(page, 1440, motion);
    await classicScrollbar(page);
    await page.evaluate(`const fixture = document.createElement('style');
      fixture.textContent = '.destination h2 {font-size:clamp(34px,3.8vw,64px)}';
      document.head.append(fixture)`);
    const before = await headings(page);
    assert.deepEqual(before, fixed, 'the former rule matches before capture');
    await capture(page, 'demo');
    const after = await headings(page);
    for (let i = 0; i < ids.length; i++) {
      assert.equal(after[i][1], before[i][1], 'x alone misses the bug');
      assert.equal(after[i][3], before[i][3], 'width alone misses the bug');
      assert.notEqual(after[i][4], before[i][4], 'each heading height exposes the bug');
      assert.notEqual(after[i][5], before[i][5], 'each heading font size exposes the bug');
    }
  }
  // Natural overflow disappearance exercises the gutter independently of font sizing.
  await load(page, 1440);
  await classicScrollbar(page);
  const horizontal = async () => (await headings(page)).map(([id, x, , w]) => [id, x, w]);
  const stable = await horizontal();
  await page.viewport(1440, 12000);
  assert.deepEqual(await horizontal(), stable, 'unchanged gutter control passes');
  await load(page, 1440);
  await classicScrollbar(page);
  await page.evaluate("document.documentElement.style.scrollbarGutter = 'auto'");
  const unreserved = await horizontal();
  assert.deepEqual(unreserved, stable, 'classic scrollbar initially occupies the same width');
  await page.viewport(1440, 12000);
  assert.notDeepEqual(await horizontal(), unreserved, 'missing reservation moves centered titles');
});

test('fluid sizing preserves the original layout and nested page container at responsive boundaries', {timeout: 60000}, async t => {
  const page = await browser();
  t.after(() => page.close());
  // These selectors size the section against the page. Everything inside the small
  // page deliberately keeps units relative to .window, not to the real page.
  const pageRules = ['.ledger', '.ledger-head p', '.making', '.delay', '.what', '.ledger h2'];
  for (const width of [280, 319, 320, 321, 364, 365, 366, 389, 390, 391, 434, 435, 436,
    499, 500, 501, 568, 569, 570, 759, 760, 761, 929, 930, 931, 1099, 1100, 1101, 1439, 1440, 1441, 1920]) {
    await load(page, width);
    const before = await geometry(page);
    const windowGeometry = () => page.evaluate(`(() => {
      return [...document.querySelectorAll('.window, .mini, .mini-brand, .mini-title, .mini-actions b, .mini-logos')].map(e => {
        const r = e.getBoundingClientRect(), s = getComputedStyle(e);
        return [r.x, r.y + scrollY, r.width, r.height, s.fontSize, s.padding, s.gap];
      });
    })()`);
    const nested = await windowGeometry();
    await page.evaluate(`(() => {
      function original(rules, makingSheet) {
        return [...rules].map(rule => {
          if (rule.cssRules) return rule.cssText.slice(0, rule.cssText.indexOf('{') + 1) + original(rule.cssRules, makingSheet) + '}';
          if (!rule.style || !rule.cssText.includes('cqw')) return '';
          if (makingSheet && !${JSON.stringify(pageRules)}.includes(rule.selectorText)) return '';
          return rule.cssText.replaceAll('cqw', 'vw');
        }).join('\\n');
      }
      const css = [...document.styleSheets].map(s => original(s.cssRules, s.href?.endsWith('/making.css'))).join('\\n');
      window.fixture = document.createElement('style');
      fixture.textContent = css + 'body {container-type:normal}';
      document.head.append(fixture);
    })()`);
    assert.deepEqual(await geometry(page), before, `${width}: original page geometry preserved`);
    assert.deepEqual(await windowGeometry(), nested, `${width}: small page keeps its own sizing`);
    await page.evaluate('fixture.remove()');
    for (const id of ids) {
      await capture(page, id);
      assert.deepEqual(await geometry(page), before, `${width}, ${id}: capture boundary`);
      assert.deepEqual(await windowGeometry(), nested, `${width}: small page stable after capture`);
    }
    const horizontal = async () => (await headings(page)).map(([id, x, , w]) => [id, x, w]);
    const regular = await horizontal();
    await page.viewport(width, 12000);
    assert.equal(await page.evaluate('document.documentElement.scrollHeight <= innerHeight'), true);
    assert.deepEqual(await horizontal(), regular, `${width}: natural scrollbar disappearance`);
    await page.viewport(width);
    assert.deepEqual(await horizontal(), regular, `${width}: scrollbar restoration`);
    assert.equal(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  }
  // Independently resize only the nested container. Its own query and units must respond.
  await load(page, 1440);
  for (const width of [420, 640, 900]) {
    await page.evaluate(`document.querySelector('.window').style.width = '${width}px'`);
    const result = await page.evaluate(`(() => {
      const size = selector => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize);
      return [document.querySelector('.window').clientWidth, size('.mini-title'), size('.mini-logos')];
    })()`);
    assert.equal(result[0], width);
    assert.ok(Math.abs(result[1] - width * .0543) < .02);
    assert.ok(Math.abs(result[2] - width * .0215) < .02);
  }
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});

test('motion changes never anchor scrolling to decorative canvas transforms', {timeout: 30000}, async t => {
  const page = await browser();
  t.after(() => page.close());
  const frame = 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))';
  const partial = async fraction => {
    await page.evaluate(`document.querySelector('.story').scrollIntoView({block:'center'})`);
    await page.evaluate(frame);
    await page.evaluate(`document.querySelector('.theme-switch').click();
      { const r = document.querySelector('.story').getBoundingClientRect();
        scrollTo(0, scrollY + r.top - innerHeight + r.height * ${fraction}); }`);
    await page.evaluate(frame);
  };
  const motion = async value => {
    await page.command('Emulation.setEmulatedMedia', {
      features: [{name: 'prefers-reduced-motion', value}],
    });
    await page.evaluate(frame);
  };
  for (const width of [320, 1440]) {
    for (const fraction of [.01, .379, .38, 1]) {
      await load(page, width);
      await partial(fraction);
      const before = await geometry(page), scroll = await page.evaluate('scrollY');
      const checked = await page.evaluate("document.querySelector('.theme-switch').getAttribute('aria-checked')");
      for (const preference of ['no-preference', 'reduce', 'no-preference']) {
        await motion(preference);
        assert.equal(await page.evaluate('scrollY'), scroll, `${width}, ${fraction}: no scroll jump`);
        assert.deepEqual(await geometry(page), before, 'motion keeps the document layout fixed');
        assert.equal(await page.evaluate("document.querySelector('.theme-switch').getAttribute('aria-checked')"), checked);
      }
    }
  }
  // The passing control above comes first. Let only decorative canvas transforms
  // participate in anchoring again to reproduce the lost partial visibility.
  await load(page, 1440);
  await page.evaluate("document.querySelector('.mist').style.overflowAnchor = 'auto'");
  await partial(.01);
  const scroll = await page.evaluate('scrollY');
  await motion('no-preference');
  assert.notEqual(await page.evaluate('scrollY'), scroll, 'automatic mist anchoring reproduces the jump');
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});
