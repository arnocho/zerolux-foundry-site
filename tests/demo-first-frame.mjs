import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

// Only the timeout clock is controlled. Chromium owns styles, frames and observers.
const clock = `
  window.demoTimers = new Map(); let timerId = 0;
  window.setTimeout = (fn, delay) => {
    demoTimers.set(++timerId, { fn, delay }); return timerId;
  };
  window.clearTimeout = id => demoTimers.delete(id);
  window.nextPhase = () => {
    if (demoTimers.size !== 1) throw new Error('Expected one live cycle');
    const [id, timer] = [...demoTimers][0];
    demoTimers.delete(id); timer.fn(); return timer.delay;
  };
`;
const frame = `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`;
const snapshot = `(() => {
  const story = document.querySelector('.story'), control = story.querySelector('.theme-switch');
  const settings = story.querySelector('.settings');
  return {
    part: story.dataset.part, checked: control.getAttribute('aria-checked'),
    background: getComputedStyle(settings).backgroundColor,
    track: getComputedStyle(control, '::before').backgroundColor,
    knob: getComputedStyle(control.querySelector('i')).transform,
    transitions: story.getAnimations({subtree:true}).filter(a => a instanceof CSSTransition).length,
  };
})()`;
const light = state => {
  assert.equal(state.part, 'light');
  assert.equal(state.checked, 'false');
  assert.equal(state.background, 'rgb(255, 255, 255)', 'First light frame must already be white');
  assert.equal(state.track, 'rgb(218, 216, 214)', 'Switch track must already be off');
  assert.ok(['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(state.knob), 'Switch knob must already be off');
  assert.equal(state.transitions, 0, 'No reset transition may leak into the first frame');
};

test('painted first frames and subsequent theme transitions', { timeout: 90000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  const motion = reduce => page.command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }],
  });
  const load = async (setup = '') => {
    await motion(false); await page.viewport(1440);
    await page.load({ setup: clock + setup });
    await value(frame);
  };
  const enter = async () => {
    await value(`document.querySelector('.story').scrollIntoView({block:'center'})`);
    await page.wait('demoTimers.size === 1');
  };
  const settle = async () => {
    await value(`document.querySelector('.story').getAnimations({subtree:true})
      .filter(a => a instanceof CSSTransition).forEach(a => a.finish())`);
    await value(frame);
  };
  const dark = async () => {
    assert.equal(await value('nextPhase()'), 12600);
    await value(frame); await settle();
    const state = await value(snapshot);
    assert.equal(state.part, 'dark'); assert.equal(state.checked, 'true');
    assert.equal(state.background, 'rgb(34, 33, 36)');
  };
  // Capture before observer delivery as well as after it, without waiting out a fade.
  const sample = action => value(`new Promise(resolve => {
    const frames = []; let count = 0;
    function capture() {
      const r = document.querySelector('.settings').getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) frames.push(${snapshot});
      if (++count < 8) requestAnimationFrame(capture); else resolve(frames);
    }
    ${action}; capture();
  })`);

  await t.test('control fixture observes the unmodified cycle and real CSS interpolation', async () => {
    await load(); await enter(); await settle();
    assert.equal(await value('nextPhase()'), 12600);
    await value(frame);
    const transition = await value(`(() => {
      const a = document.querySelector('.settings').getAnimations()
        .find(a => a instanceof CSSTransition && a.transitionProperty === 'background-color');
      if (!a) return null;
      a.pause(); a.currentTime = 325;
      return {duration: a.effect.getTiming().duration, color: getComputedStyle(document.querySelector('.settings')).backgroundColor};
    })()`);
    assert.equal(transition?.duration, 650);
    assert.notEqual(transition.color, 'rgb(255, 255, 255)');
    assert.notEqual(transition.color, 'rgb(34, 33, 36)');
    await settle();
    assert.equal(await value('nextPhase()'), 5600);
    await value(frame); await settle();
    light(await value(snapshot));
  });

  await t.test('hero to demo starts light, even before the playback threshold', async () => {
    for (const setup of ['', 'delete window.IntersectionObserver;']) {
      for (const fraction of [.01, .379, .38, 1]) {
        await load(setup);
        const frames = await sample(`{
          const r = document.querySelector('.story').getBoundingClientRect();
          scrollTo(0, scrollY + r.top - innerHeight + r.height * ${fraction});
        }`);
        assert.ok(frames.length > 0);
        for (const state of frames) light(state);
        // scrollTo rounds to device pixels; use the actual visible proportion.
        const active = await value(`(() => {
          const r = document.querySelector('.story').getBoundingClientRect();
          return (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height >= .38;
        })()`);
        assert.equal(await value('demoTimers.size'), Number(active));
      }
    }
  });

  await t.test('complete exit prepares light before either forward or backward re-entry', async () => {
    for (const setup of ['', 'delete window.IntersectionObserver;']) {
      for (const exit of ['scrollTo(0, 0)', 'scrollTo(0, document.body.scrollHeight)']) {
        await load(setup); await enter(); await dark();
        await value(exit); await page.wait('demoTimers.size === 0'); await value(frame);
        const frames = await sample(`document.querySelector('.story').scrollIntoView({block:'center'})`);
        assert.ok(frames.length > 0);
        for (const state of frames) light(state);
      }
    }
  });

  await t.test('partial, tab and motion resumes reset immediately while later cycles still fade', async () => {
    for (const kind of ['partial', 'tab', 'motion']) {
      await load(); await enter(); await dark();
      if (kind === 'partial') {
        await value(`const r = document.querySelector('.story').getBoundingClientRect(); scrollBy(0, r.bottom - r.height * .2)`);
      } else if (kind === 'tab') {
        await value(`Object.defineProperty(document, 'hidden', {configurable:true, value:true}); document.dispatchEvent(new Event('visibilitychange'))`);
      } else await motion(true);
      await page.wait('demoTimers.size === 0');
      await value(frame);
      if (kind === 'partial') await enter();
      else if (kind === 'tab') await value(`delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))`);
      else await motion(false);
      await page.wait('demoTimers.size === 1');
      light(await value(snapshot));
      await value('nextPhase()'); await value(frame);
      assert.ok(await value(`document.querySelector('.settings').getAnimations().some(a => a instanceof CSSTransition)`));
    }
  });

  await t.test('manual changes retain smooth transitions and pause immediately when hidden', async () => {
    await load(); await enter();
    for (const key of ['Enter', ' ']) {
      await value(`document.querySelector('.theme-switch').focus()`);
      await page.key(key, key === ' ' ? 'Space' : key); await value(frame);
      assert.equal(await value('demoTimers.size'), 0);
      assert.ok(await value(`document.querySelector('.settings').getAnimations().some(a => a instanceof CSSTransition)`));
      await settle();
    }
    light(await value(snapshot));
    await value(`document.querySelector('.theme-switch').click()`); await value(frame);
    await value(`Object.defineProperty(document, 'hidden', {configurable:true, value:true}); document.dispatchEvent(new Event('visibilitychange'))`);
    assert.equal(await value(`document.querySelector('.story').getAnimations({subtree:true}).length`), 0);
    await value(`delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))`);
    assert.equal((await value(snapshot)).checked, 'true');
    assert.equal(await value('demoTimers.size'), 0);
  });
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});
