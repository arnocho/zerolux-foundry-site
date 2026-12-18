import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

// Virtual time: the replay never races the machine running the checks.
const clock = `
  window.makingTimers = new Map();
  { let id = 0, now = 0;
    window.setTimeout = (fn, ms = 0) => { makingTimers.set(++id, { fn, at: now + ms }); return id; };
    window.clearTimeout = id => makingTimers.delete(id);
    window.advance = ms => {
      const end = now + ms;
      for (;;) {
        const next = [...makingTimers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        makingTimers.delete(next[0]); now = next[1].at; next[1].fn();
      }
      now = end;
    };
  }
  window.observers = [];
  window.IntersectionObserver = class {
    constructor(fn) { this.fn = fn; observers.push(this); }
    observe(target) { (this.targets ??= []).push(target); }
    disconnect() {}
  };
  window.show = ratio => { for (const o of observers) if (o.targets?.some(t => t.matches('.mini')))
    o.fn([{ target: document.querySelector('.mini'), intersectionRatio: ratio, isIntersecting: ratio > 0 }]); };
`;
const state = `(() => ({
  clock: document.querySelector('.window time').textContent,
  placed: document.querySelectorAll('.part:not(.todo)').length,
  english: document.querySelectorAll('.part.english').length,
  skip: !document.querySelector('.mini-skip').classList.contains('away'),
  bar: !document.querySelector('.mini-scroll').classList.contains('away'),
  current: [...document.querySelectorAll('.play')].findIndex(e => e.getAttribute('aria-current') === 'step') + 1,
  label: document.querySelector('.pace').textContent.trim(), silent: document.querySelector('.pace').hidden || getComputedStyle(document.querySelector('.pace')).visibility === 'hidden',
}))()`;
const finished = { clock: '16 déc. 22:39', placed: 6, english: 5, skip: false, bar: false, current: 0, label: 'Revoir', silent: false };

test('the home page rebuilds itself ticket by ticket, on demand and offline', { timeout: 90000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  const now = () => value(state);
  const motion = reduce => page.command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }],
  });
  const load = async options => { await motion(false); await page.viewport(1440); await page.load({ setup: clock, ...options }); };
  const click = async selector => {
    await value(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block: 'center'})`);
    const point = await value(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: r.x + r.width / 3, y: r.y + r.height / 2 }; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.command('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  };

  await t.test('it waits empty, starts once visible and ends on the finished page', async () => {
    await load();
    assert.deepEqual(await now(), { clock: '15 déc. 22:57', placed: 0, english: 0, skip: false, bar: true, current: 1, label: 'Mettre en pause', silent: false });
    await value('advance(60000)');
    assert.equal((await now()).placed, 0, 'nothing plays before the section is visible');
    await value('show(.4)'); assert.equal((await now()).placed, 0);
    await value('show(.8)');
    const seen = [];
    for (let i = 0; i < 60 && (await now()).current !== 0; i++) { await value('advance(500)'); seen.push(await now()); }
    const placed = seen.map(s => s.placed);
    assert.deepEqual(placed, [...placed].sort((a, b) => a - b), 'pieces only ever arrive');
    assert.ok([1, 2, 3, 4, 5, 6].every(n => placed.includes(n)), 'one piece at a time');
    assert.deepEqual([...new Set(seen.map(s => s.current))], [1, 2, 3, 4, 0]);
    assert.ok(seen.some(s => s.current === 2 && s.skip), 'ticket 13 shows the keyboard link');
    assert.ok(seen.some(s => s.current === 3 && s.bar) && seen.some(s => s.current === 3 && !s.bar), 'ticket 22 hides the scrollbar');
    assert.ok(seen.every(s => s.english === 0 || s.current === 4 || s.label === 'Revoir'), 'only ticket 28 brings English');
    assert.deepEqual(await now(), finished);
    assert.equal(await value('[...makingTimers.values()].length'), await value('makingTimers.size'));
    await value('advance(60000)');
    assert.deepEqual(await now(), finished, 'it never loops');
  });

  await t.test('pause, resume, replay, jump and leaving the screen', async () => {
    await load(); await value('show(1)'); await value('advance(2500)');
    await click('.pace');
    const held = await now();
    assert.equal(held.label, 'Reprendre');
    await value('advance(20000)'); assert.deepEqual(await now(), held);
    await value('show(0); show(1); advance(20000)'); assert.deepEqual(await now(), held, 'coming back does not cancel a pause');
    await click('.pace'); await value('advance(900)');
    assert.ok((await now()).placed > held.placed);
    await value('show(0)'); const away = await now();
    await value('advance(20000)'); assert.deepEqual(await now(), away, 'offscreen work stops');
    await value('show(1)');
    await click('#t4');
    assert.deepEqual(await now(), { clock: '16 déc. 22:04', placed: 6, english: 0, skip: false, bar: false, current: 4, label: 'Mettre en pause', silent: false });
    await value('advance(20000)'); assert.deepEqual(await now(), finished);
    await click('.pace'); assert.equal((await now()).placed, 0); assert.equal((await now()).current, 1);
  });

  await t.test('keyboard, reduced motion, no observer and no script keep the section complete', async () => {
    await load(); await value('show(1)');
    for (const [key, code, id] of [['Enter', 'Enter', 't2'], [' ', 'Space', 't3']]) {
      await value(`document.querySelector('#${id}').focus()`); await page.key(key, code);
      assert.equal((await now()).current, Number(id[1]));
      assert.equal(await value('document.activeElement.id'), id);
    }
    await motion(true); await page.load({ setup: clock });
    assert.deepEqual(await now(), { ...finished, silent: true });
    for (const [id, expected] of [['t1', { placed: 6, bar: true }], ['t2', { skip: true }], ['t3', { bar: false, english: 0 }], ['t4', { english: 5 }]]) {
      await click(`#${id}`);
      const result = await now();
      assert.equal(result.current, Number(id[1]));
      for (const [name, wanted] of Object.entries(expected)) assert.equal(result[name], wanted, `${id} ${name}`);
    }
    await load({ setup: clock + 'delete window.IntersectionObserver; window.IntersectionObserver = undefined;' });
    assert.deepEqual(await now(), finished);
    await click('#t1'); assert.equal((await now()).placed, 0);
    await value('advance(30000)'); assert.deepEqual(await now(), finished);
    await page.load({ js: false });
    assert.deepEqual(await now(), { ...finished, english: 0, label: 'Mettre en pause', silent: true });
    assert.equal(await value(`[...document.querySelectorAll('.play')].every(e => e.disabled)`), true);
  });

  await t.test('each ticket links to its own pull request and the small page stays out of the reading order', async () => {
    await load();
    assert.deepEqual(await value(`[...document.querySelectorAll('.tickets li')].map(li =>
      [li.querySelector('.delay').textContent, li.querySelector('.what').textContent, li.querySelector('.pr').getAttribute('href').split('/').pop(), li.querySelector('.pr').rel])`), [
      ['14 min', 'Créer l’accueil et la navigation', '5', 'noopener noreferrer'],
      ['42 min', 'Accéder au contenu avec le clavier', '19', 'noopener noreferrer'],
      ['3 h 48', 'Cacher la barre de défilement', '27', 'noopener noreferrer'],
      ['35 min', 'Afficher le site en anglais', '29', 'noopener noreferrer'],
    ]);
    assert.equal(await value(`document.querySelector('.mini').getAttribute('aria-hidden')`), 'true');
    assert.equal(await value(`document.querySelectorAll('.mini :is(a, button, input, [tabindex])').length`), 0);
    const { nodes } = await page.command('Accessibility.getFullAXTree');
    assert.ok(nodes.some(n => n.role?.value === 'button' && n.name?.value === '14 min Créer l’accueil et la navigation'));
  });

  await t.test('nothing leaves its frame at any width, at every step', async () => {
    await load(); await value('show(1)');
    for (const width of [280, 320, 390, 600, 760, 761, 1000, 1001, 1440, 1920]) {
      await page.viewport(width);
      for (const id of ['t1', 't4']) {
        await value(`document.querySelector('#${id}').click()`); await value('advance(30000)');
        assert.deepEqual(await value(`(() => {
          const bad = [], page = document.querySelector('.mini').getBoundingClientRect();
          if (document.documentElement.scrollWidth > innerWidth) bad.push('page');
          for (const e of document.querySelectorAll('.part:not(.mini-mist), .mini-logos span')) {
            const r = e.getBoundingClientRect();
            if (r.left < page.left || r.right > page.right || r.bottom > page.bottom) bad.push(e.className || e.textContent);
          }
          return bad;
        })()`), [], `${width}px, ${id}`);
      }
    }
  });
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
