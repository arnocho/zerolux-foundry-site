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
      merged: style(document.querySelector('.merge .done')).opacity === '1',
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
    // The review refuses the first version: the ticket goes through the build and the check twice.
    for (const [ms, stage, step] of [[1200, 'Code', 'Plan'], [2000, 'Code', 'Développement'],
      [3450, 'Contrôle', 'Tests'], [5200, 'Contrôle', 'Relecture'], [6900, 'Code', 'Développement'],
      [8600, 'Contrôle', 'Tests'], [9800, 'Contrôle', 'Relecture'], [10850, 'Fusion', 'Verdict final']]) {
      const state = await at(ms);
      assert.deepEqual([state.stages, state.steps, state.open], [[stage], [step], 1], `at ${ms} ms`);
      assert.equal(state.merged, false);
      assert.equal(state.setting, 0, 'The setting must not exist before the merge');
      heights.add(state.height);
    }
    assert.equal(heights.size, 1, 'Opening a stage must not move the page');
  });

  await t.test('the ticket rides each arrow, comes back once after the refusal, then the setting arrives', async () => {
    // In document order: to the build, to the check, back to the build, to the merge, to the product.
    for (const [ms, index] of [[710, 0], [2710, 1], [6110, 2], [7910, 1], [10410, 3], [11710, 4]]) {
      assert.deepEqual((await at(ms)).riding, [0, 1, 2, 3, 4].map(i => i === index), `at ${ms} ms`);
    }
    const end = await at(12590);
    assert.equal(end.merged, true);
    assert.equal(end.setting, 1);
    assert.deepEqual(end.stages, ['Fusion']);
  });

  await t.test('the review shows its refusal and reason first, then its approval', async () => {
    const verdict = () => value(`['.check .refused', '.check .done', '.check .second', '.build .second']
      .map(s => Number(getComputedStyle(document.querySelector(s)).opacity) > .9)`);
    await at(5200); assert.deepEqual((await verdict()).slice(0, 3), [true, false, true]);
    await at(6900); assert.equal((await verdict())[3], true, 'the build names the correction');
    await at(9800); assert.deepEqual((await verdict()).slice(0, 3), [false, true, false]);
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
