import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

// Pause only the entrance effects. Drive them together at exact points in their timelines.
const stop = `
  const animate = Element.prototype.animate;
  window.steps = [];
  Element.prototype.animate = function(frames, options) {
    const a = animate.call(this, frames, options);
    if (options?.fill === 'both') { a.pause(); steps.push(a); }
    return a;
  };
  window.seek = ms => steps.forEach(a => { a.currentTime = ms; });
`;
const done = `!document.querySelector('.construction') && !document.documentElement.matches('.priming,.constructing')
  && getComputedStyle(document.querySelector('h1')).opacity === '1'`;

test('three cursors put the real home page together without moving the next section', { timeout: 60000 }, async t => {
  const page = await browser({ policy: true });
  t.after(() => page.close());
  for (const width of [320, 390, 760, 768, 1024, 1440]) {
    await page.viewport(width, 800);
    await page.load({ prefix: '/nested/', setup: stop });
    const y = () => page.evaluate('document.querySelector("#demo").offsetTop');
    const before = await y();
    assert.equal(await page.evaluate('document.querySelectorAll(".pointer").length'), 3);
    assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('.pointer .agent')].map(e =>
      [e.firstChild.data, e.lastElementChild.textContent])`), [['Sam','Agent IA'], ['Ada','Agent IA'], ['Lou','Agent IA']]);
    assert.equal(await page.evaluate('!!document.querySelector("#tickets, .mini")'), false);
    assert.equal(await page.evaluate('document.querySelector(".construction").getAttribute("aria-hidden")'), 'true');
    assert.equal(await page.evaluate(`seek(0); [...document.querySelectorAll('header .brand,.hero .mist,h1,.hero .button,.logos span')]
      .every(el => +getComputedStyle(el).opacity === 0)`), true);
    assert.equal(await page.evaluate('Math.round(Math.max(...steps.map(a => a.effect.getComputedTiming().endTime)))'), 4000);
    for (const time of [620, 1330, 2130, 2800, 3660, 3920]) {
      await page.evaluate('seek(' + time + ')');
      assert.equal(await page.evaluate(`[...document.querySelectorAll('.pointer .agent')].every(label => {
        const {left, right, width} = label.getBoundingClientRect();
        return width > 0 && left >= 0 && right <= innerWidth;
      })`), true, 'agent labels fit at ' + width + 'px, ' + time + 'ms');
      assert.equal(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
      assert.equal(await y(), before);
    }
    assert.equal(await page.evaluate(`[...document.querySelectorAll('h1,header .brand,.hero .button,.logos span,.hero .mist')]
      .every(el => +getComputedStyle(el).opacity === 1)`), true);
    await page.evaluate('steps.forEach(a => a.finish())');
    await page.wait(done);
    assert.equal(await y(), before);
    await page.evaluate('document.querySelector(".rebuild").click()');
    assert.equal(await page.evaluate('document.querySelectorAll(".pointer").length'), 3);
    await page.key('Tab');
    assert.equal(await page.evaluate(done), true);
    assert.equal(await page.evaluate('document.activeElement.className'), 'skip-link');
  }
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});

test('motion preferences, interruption and missing scripts leave a complete page', { timeout: 30000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  await page.viewport(1280);
  for (const event of ['pointerdown', 'scroll', 'resize', 'beforeprint', 'pagehide']) {
    await page.load({ setup: stop });
    await page.evaluate(`window.dispatchEvent(new Event('${event}'))`);
    assert.equal(await page.evaluate(done), true, event);
  }
  await page.load({ setup: stop });
  await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.wait(done);
  for (const js of [true, false]) {
    await page.load({ js, prefix: '/nested/' });
    assert.equal(await page.evaluate(done), true);
    assert.equal(await page.evaluate('document.querySelector(".rebuild").getClientRects().length'), 0);
  }
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});

test('integrations: only GitHub is announced as available', { timeout: 60000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  await page.viewport(1440); await page.load({ prefix: '/nested/' });
  assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('.tool:not(.ask)')].map(e =>
    [e.querySelector('h3').textContent, e.querySelector('.state').textContent])`), [
    ['GitHub', 'Disponible'], ['Jira', 'En préparation'], ['Linear', 'En préparation'],
    ['Slack', 'En préparation'], ['Teams', 'En préparation'],
  ]);
  assert.equal(await page.evaluate(`document.querySelectorAll('.wires .live').length`), 1, 'one full line, for what exists');
  // The ticket opens with its title and its questions filled in: tests/claims.test.mjs reads them.
  assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('.bridge a')].map(e => [e.href.split('?')[0], e.rel])`),
    [['https://github.com/arnocho/zerolux-foundry/issues/new', 'noopener noreferrer']]);
  await page.evaluate(`document.querySelector('#integrations').scrollIntoView()`);
  await page.wait(`[...document.querySelectorAll('.tool img')].every(e => e.complete && e.naturalWidth > 0)`);
  for (const width of [280, 320, 390, 760, 761, 1000, 1001, 1100, 1440]) {
    await page.viewport(width);
    assert.deepEqual(await page.evaluate(`(() => {
      const bad = [], frame = document.querySelector('.network').getBoundingClientRect();
      for (const e of document.querySelectorAll('.tool, .hub, .side-name')) {
        const r = e.getBoundingClientRect();
        if (r.left < frame.left || r.right > frame.right || r.bottom > frame.bottom) bad.push(e.textContent.trim());
      }
      for (const e of document.querySelectorAll('.tool')) {
        const box = e.getBoundingClientRect();
        for (const child of e.querySelectorAll('h3, p, .state, a')) {
          const r = child.getBoundingClientRect();
          if (r.right > box.right || r.bottom > box.bottom || r.top < box.top) bad.push('cut ' + child.textContent.trim());
        }
      }
      if (document.documentElement.scrollWidth > innerWidth) bad.push('page');
      return bad;
    })()`), [], `${width}px`);
  }
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});
