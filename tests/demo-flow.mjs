import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

// Seek the real CSS animations instead of waiting for them.
const helpers = `
  window.demoTimers = 0;
  window.setTimeout = () => ++demoTimers;
  window.clearTimeout = () => {};
  window.seek = ms => {
    const story = document.querySelector('.story');
    story.classList.remove('is-running');
    story.getBoundingClientRect();
    story.classList.add('is-visible', 'is-running');
    story.getBoundingClientRect();
    for (const a of story.getAnimations({subtree: true})) {
      if (a instanceof CSSTransition) a.finish(); else { a.pause(); a.currentTime = ms; }
    }
  };
  window.flow = () => {
    const style = (e, pseudo) => getComputedStyle(e, pseudo);
    return {
      stages: [...document.querySelectorAll('.stage')].filter(e => style(e.querySelector('.count'), '::after').opacity > .9)
        .map(e => e.querySelector('b').textContent),
      steps: [...document.querySelectorAll('.step')].filter(e => style(e).backgroundColor === 'rgb(255, 242, 232)')
        .map(e => e.childNodes[1].textContent),
      open: [...document.querySelectorAll('.job')].filter(e => e.offsetHeight > 40).length,
      riding: [...document.querySelectorAll('.thread i')].map(e => style(e).opacity > .9),
      merged: style(document.querySelector('.done')).opacity === '1',
      setting: Number(style(document.querySelector('.theme-pref')).opacity),
      height: document.querySelector('.story').offsetHeight,
    };
  };
`;

test('the ticket crosses the console stages before the setting appears', { timeout: 60000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  const at = ms => value(`(seek(${ms}), flow())`);
  await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await page.viewport(1440);
  await page.load({ setup: helpers });

  await t.test('one stage and one step at a time, in order', async () => {
    const heights = new Set();
    for (const [ms, stage, step] of [[1200, 'Code', 'Plan'], [2000, 'Code', 'Développement'],
      [3450, 'Contrôle', 'Tests'], [4600, 'Contrôle', 'Relecture'], [5850, 'Fusion', 'Verdict final']]) {
      const state = await at(ms);
      assert.deepEqual([state.stages, state.steps, state.open], [[stage], [step], 1], `at ${ms} ms`);
      assert.equal(state.merged, false);
      assert.equal(state.setting, 0, 'The setting must not exist before the merge');
      heights.add(state.height);
    }
    assert.equal(heights.size, 1, 'Opening a stage must not move the page');
  });

  await t.test('the ticket rides each arrow once, then the setting arrives', async () => {
    for (const [index, ms] of [710, 2710, 5410, 6710].entries()) {
      assert.deepEqual((await at(ms)).riding, [0, 1, 2, 3].map(i => i === index), `at ${ms} ms`);
    }
    const end = await at(7590);
    assert.equal(end.merged, true);
    assert.equal(end.setting, 1);
    assert.deepEqual(end.stages, ['Fusion']);
  });

  await t.test('a focused switch is always visible', async () => {
    assert.equal((await at(3000)).setting, 0);
    await value(`document.querySelector('.theme-switch').focus({preventScroll: true})`);
    assert.equal(await value(`getComputedStyle(document.querySelector('.theme-pref')).opacity`), '1');
  });

  await t.test('trying the switch keeps the merged result, in both themes', async () => {
    for (const part of ['dark', 'light']) {
      await value(`document.querySelector('.theme-switch').click()`);
      await value(`document.querySelector('.story').getAnimations({subtree: true}).forEach(a => a.finish())`);
      const state = await value('flow()');
      assert.equal(await value(`document.querySelector('.story').dataset.part`), part);
      assert.deepEqual([state.stages, state.steps, state.merged, state.open, state.setting], [['Fusion'], [], true, 1, 1]);
    }
  });
  assert.deepEqual(page.errors, []);
});
