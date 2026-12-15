import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const frame = `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`;
const snapshot = `(() => {
  const story = document.querySelector('.story'), control = story.querySelector('.theme-switch');
  return {
    part: story.dataset.part, checked: control.getAttribute('aria-checked'),
    background: getComputedStyle(story.querySelector('.settings')).backgroundColor,
    track: getComputedStyle(control, '::before').backgroundColor,
    knob: getComputedStyle(control.querySelector('i')).transform,
    transitions: story.getAnimations({subtree:true}).filter(a => a instanceof CSSTransition).length,
    timers: demoTimers.size,
  };
})()`;

test('motion preference changes outside the scene prepare its first painted frame', { timeout: 90000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  const motion = async reduce => {
    await page.command('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }],
    });
    await value(frame);
  };
  const load = async (setup, reduced) => {
    await motion(reduced); await page.viewport(1440);
    await page.load({ setup: `
      window.demoTimers = new Map(); let nextId = 0;
      window.setTimeout = (fn, delay) => { demoTimers.set(++nextId, { fn, delay }); return nextId; };
      window.clearTimeout = id => demoTimers.delete(id);
      ${setup}
    ` });
    await value(frame);
  };
  const checkLight = state => {
    assert.equal(state.part, 'light');
    assert.equal(state.checked, 'false');
    assert.equal(state.background, 'rgb(255, 255, 255)');
    assert.equal(state.track, 'rgb(218, 216, 214)');
    assert.ok(['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(state.knob));
    assert.equal(state.transitions, 0);
  };

  for (const setup of ['', 'delete window.IntersectionObserver;']) {
    await t.test(`${setup || 'native observer'}: control fixture keeps reduced motion stable`, async () => {
      await load(setup, true);
      await value(`document.querySelector('.story').scrollIntoView({block:'center'})`);
      await value(frame);
      const state = await value(snapshot);
      assert.equal(state.part, 'dark'); assert.equal(state.checked, 'true');
      assert.equal(state.background, 'rgb(34, 33, 36)');
      assert.equal(state.timers, 0); assert.equal(state.transitions, 0);
    });

    for (const initialReduced of [true, false]) {
      for (const exit of ['scrollTo(0, 0)', 'scrollTo(0, document.body.scrollHeight)']) {
        await t.test(`${setup || 'native observer'}: initial reduced=${initialReduced}, ${exit}`, async () => {
          for (const fraction of [.01, .379, .38, 1]) {
            await load(setup, initialReduced);
            await value(exit); await value(frame);
            assert.equal(await value(`(() => {
              const r = document.querySelector('.story').getBoundingClientRect();
              return r.bottom <= 0 || r.top >= innerHeight;
            })()`), true);
            if (!initialReduced) await motion(true);
            assert.equal((await value(snapshot)).part, 'dark');
            await motion(false);
            // Sample before observer delivery and across subsequent painted frames.
            const frames = await value(`new Promise(resolve => {
              const frames = []; let count = 0;
              const r = document.querySelector('.story').getBoundingClientRect();
              scrollTo(0, scrollY + r.top - innerHeight + r.height * ${fraction});
              function capture() {
                const box = document.querySelector('.settings').getBoundingClientRect();
                if (box.bottom > 0 && box.top < innerHeight) frames.push(${snapshot});
                if (++count < 8) requestAnimationFrame(capture); else resolve(frames);
              }
              capture();
            })`);
            assert.ok(frames.length > 0);
            frames.forEach(checkLight);
            const active = await value(`(() => {
              const r = document.querySelector('.story').getBoundingClientRect();
              return (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height >= .38;
            })()`);
            assert.equal((await value(snapshot)).timers, Number(active));
          }
        });
      }
    }

    await t.test(`${setup || 'native observer'}: partial visibility retains either manual theme`, async () => {
      for (const dark of [false, true]) {
        await load(setup, true);
        await value(`document.querySelector('.story').scrollIntoView({block:'center'})`);
        await value(frame);
        await value(`document.querySelector('.theme-switch').click()`);
        if (dark) await value(`document.querySelector('.theme-switch').click()`);
        await value(`const r = document.querySelector('.story').getBoundingClientRect();
          scrollTo(0, scrollY + r.top - innerHeight + r.height * .01)`);
        await value(frame); await motion(false);
        const state = await value(snapshot);
        assert.equal(state.part, dark ? 'dark' : 'light');
        assert.equal(state.checked, String(dark)); assert.equal(state.timers, 0);
        await value(`document.querySelector('.story').scrollIntoView({block:'center'})`);
        await value(frame);
        assert.equal((await value(snapshot)).part, state.part);
        assert.equal((await value(snapshot)).timers, 0);
      }
    });
  }
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});
