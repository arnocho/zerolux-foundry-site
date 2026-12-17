import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const drawn = `[...document.querySelectorAll('.swap > span:last-child i')].map(i => i.dataset.letter).join('')`;
const sentence = `document.querySelector('#titre').innerText.replace(/\\s+/g, ' ').trim()`;
const height = `document.querySelector('#titre').offsetHeight`;
// Finishing the empty clock animation reaches the next ending without waiting for it.
const turn = `document.querySelector('#titre').getAnimations().forEach(a => a.finish())`;
const media = (page, name, value) => page.command('Emulation.setEmulatedMedia', { features: [{ name, value }] });
const ready = page => page.wait('!!document.querySelector(".hero .mist.painted.running")');
const french = 'Vous écrivez le ticket. Foundry livre le code.';

test('the title changes its ending without changing its text, its lines or the page width', { timeout: 60000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  for (const [width, least] of [[320, 3], [768, 5], [1440, 5]]) {
    await page.viewport(width, 800);
    await page.load({ prefix: '/nested/' });
    await ready(page);
    const lines = await page.evaluate(height), seen = new Set();
    for (let n = 0; n < 6; n++) {
      const before = await page.evaluate(drawn);
      await page.evaluate(turn);
      await page.wait(`${drawn} !== ${JSON.stringify(before)}`);
      seen.add(await page.evaluate(drawn));
      await page.evaluate(`document.querySelector('.swap').getAnimations().forEach(a => a.finish())`);
      assert.equal(await page.evaluate(height), lines, `${width}: ${[...seen].at(-1)}`);
      assert.equal(await page.evaluate(sentence), french);
      assert.equal(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
      assert.ok(await page.evaluate(`document.querySelectorAll('.swap > span').length`) <= 2);
      assert.equal(await page.evaluate(`document.querySelectorAll('.swap > span:not([aria-hidden=true])').length`), 0);
    }
    assert.ok(seen.size >= least && seen.has('le code.'), `${width}: ${[...seen]}`);
  }
  assert.deepEqual(page.errors, []);
});

test('reduced motion, forced colors and print show the original sentence', { timeout: 30000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  await page.viewport(1440, 800);
  await page.load();
  await ready(page);
  await page.evaluate(turn);
  await page.wait(`!!document.querySelector('.arriving')`);
  const plain = `getComputedStyle(document.querySelector('.swap')).color === getComputedStyle(document.querySelector('#titre')).color
    && [...document.querySelectorAll('.swap > span')].every(e => getComputedStyle(e).display === 'none')`;
  assert.equal(await page.evaluate(plain), false);
  await media(page, 'forced-colors', 'active');
  assert.equal(await page.evaluate(plain), true);
  await page.command('Emulation.setEmulatedMedia', { media: 'print', features: [] });
  assert.equal(await page.evaluate(plain), true);
  await page.command('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.wait(plain);
  await page.load();
  await page.wait('!!document.querySelector(".hero .mist.painted")');
  assert.equal(await page.evaluate(`document.querySelector('#titre').getAnimations().some(a => a.playState === 'running')`), false);
  assert.equal(await page.evaluate(`document.querySelector('.swap')`), null);
  assert.deepEqual(page.errors, []);
});
