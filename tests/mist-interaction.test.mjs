import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

test('mist follows the mouse on both ends of the page without moving any content', async t => {
  const page = await browser();
  t.after(() => page.close());
  await page.viewport(1280, 800);
  await page.load();
  const move = (x, y) => page.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const drift = selector => `parseFloat(getComputedStyle(document.querySelector('${selector}')).translate)`;
  const position = selector => page.evaluate(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`);
  for (const [area, y] of [['.hero', 250], ['.outro', 750]]) {
    if (area === '.outro') {
      await page.evaluate('scrollTo(0, document.body.scrollHeight)');
      await page.wait('!!document.querySelector(".outro .mist.painted.running")');
      assert.equal(await page.evaluate('!!document.querySelector(".hero .running")'), false);
      assert.equal(await page.evaluate(`['sky','veil'].every(id =>
        document.getElementById(id).toDataURL() === document.querySelector('.outro .' + id).toDataURL())`), true);
    }
    const sky = drift(area + ' .sky'), veil = drift(area + ' .veil');
    const before = await position(area + ' .button');
    await move(80, y);
    await page.wait(`${sky} < -5 && ${veil} < -10`);
    await move(1200, y);
    await page.wait(`${sky} > 5 && ${veil} > 10`);
    const [far, near] = await page.evaluate(`[${sky},${veil}]`);
    assert.ok(far <= 12 && near > far && near <= 27);
    assert.deepEqual(await position(area + ' .button'), before);
    await page.evaluate('document.dispatchEvent(new PointerEvent("pointerleave"))');
    await page.wait(`${sky} === 0 && ${veil} === 0`);
  }
  await page.command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await page.wait('!document.querySelector(".mist.running")');
  await move(50, 700);
  assert.equal(await page.evaluate('document.querySelector(".outro .mist").getAnimations({subtree:true}).length'), 0);
  assert.deepEqual(page.errors, []);
});

test('both hero links scroll through intermediate positions, keep focus and respect reduced motion', async t => {
  const page = await browser();
  t.after(() => page.close());
  for (const width of [375, 1280]) {
    await page.viewport(width, 800);
    for (const reduced of [false, true]) {
      await page.command('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }],
      });
      await page.load({ prefix: '/nested/' });
      for (const id of ['demo', 'fonctionnalites']) {
        await page.evaluate('scrollTo(0,0)');
        await page.wait('scrollY === 0');
        const target = await page.evaluate(`(() => {
          const section = document.getElementById('${id}');
          const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).scrollMarginTop)
            - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
          document.querySelector('.actions a[href="#${id}"]').click();
          return top;
        })()`);
        if (!reduced) await page.wait(`scrollY > 0 && scrollY < ${target - 2}`);
        else assert.ok(Math.abs((await page.evaluate('scrollY')) - target) < 1);
        await page.wait(`Math.abs(scrollY - ${target}) < 1`);
        assert.equal(await page.evaluate('location.hash'), '#' + id);
        assert.equal(await page.evaluate('document.activeElement.id'), id);
      }
    }
  }
  assert.deepEqual(page.errors, []);
});
