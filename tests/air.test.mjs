import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const media = (page, name, value) => page.command('Emulation.setEmulatedMedia', { features: [{ name, value }] });
const ready = page => page.wait('!!document.querySelector(".hero .mist.painted.running")');

test('the pointer stirs the air only while it moves, then every trace of it leaves', { timeout: 60000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  await page.viewport(1280, 800);
  await page.load();
  await ready(page);
  const stroke = async y => {
    for (let x = 200; x <= 1000; x += 40) await page.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  };
  assert.equal(await page.evaluate(`document.querySelector('.stir')`), null);
  if (!await page.evaluate(`!!document.createElement('canvas').getContext('webgl2')`)) {
    // This browser has no WebGL: the simple drift remains and nothing is added or thrown.
    await stroke(300);
    assert.equal(await page.evaluate(`document.querySelector('.stir')`), null);
    await page.wait(`parseFloat(getComputedStyle(document.querySelector('.hero .sky')).translate) > 3`);
    assert.deepEqual(page.errors, []);
    t.diagnostic('WebGL unavailable: fallback checked');
    return;
  }
  const place = `document.querySelector('.actions').getBoundingClientRect().toJSON()`;
  const before = await page.evaluate(place);
  await stroke(300);
  await page.wait(`!!document.querySelector('.hero .mist > .stir + .grain')`);
  assert.deepEqual(await page.evaluate(place), before);
  // The mist takes a few seconds to settle, longer than an ordinary wait.
  await page.evaluate(`new Promise(resolve => { const poll = setInterval(() => {
    if (!document.querySelector('.stir')) { clearInterval(poll); resolve(true); }
  }, 50); })`);
  await stroke(300);
  await page.wait(`!!document.querySelector('.stir')`);
  await media(page, 'prefers-reduced-motion', 'reduce');
  await page.wait(`!document.querySelector('.stir')`);
  await stroke(350);
  assert.equal(await page.evaluate(`document.querySelector('.stir')`), null);
  assert.deepEqual(page.errors, []);
});

test('a browser without WebGL keeps the simple drift', { timeout: 30000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  await page.viewport(1280, 800);
  await page.load({ setup: `const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : real.call(this, kind, ...rest); };` });
  await ready(page);
  for (const x of [700, 900, 1200]) await page.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: 250 });
  await page.wait(`parseFloat(getComputedStyle(document.querySelector('.hero .sky')).translate) > 5`);
  assert.equal(await page.evaluate(`document.querySelector('.stir')`), null);
  assert.deepEqual(page.errors, []);
});
