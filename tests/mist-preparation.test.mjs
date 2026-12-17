import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixture } from './mist-fixture.mjs';

const app = await readFile(new URL('../web/app.mjs', import.meta.url), 'utf8');
const art = await readFile(new URL('../web/art.mjs', import.meta.url), 'utf8');
const shortArt = `function* clouds() { for (let i = 0; i < 4; i++) { recordSlice(); yield; } }`;
const example = options => fixture(app, shortArt, options);
const box = (left = 0, top = 0) => ({ top, bottom: top + 620, left, right: left + 960 });
const visible = box();

function early(f) {
  assert.deepEqual(f.controls, ['demo', 'features', 'making']);
  assert.equal(f.draws, 0, 'No pixel or seed computation before the first paint opportunity');
  assert.equal(f.classes.has('painted'), false);
  f.button.dispatchEvent(new Event('click'));
  assert.equal(f.button.getAttribute('aria-expanded'), 'true');
  assert.equal(f.nav.hidden, false);
}

test('controls precede preparation; each slice is bounded and both completed layers retain their original bytes', () => {
  const f = fixture(app, art);
  early(f);
  assert.equal(f.tasks.size, 1);
  assert.equal([...f.tasks.values()][0].kind, 'frame');
  f.step();
  assert.equal(f.draws, 0, 'The first animation frame only schedules work after paint');
  let slices = 0, previous = 0;
  while (f.tasks.size) {
    assert.equal(f.tasks.size, 1, 'Only one outstanding task');
    f.step(); slices++;
    const bound = previous < 65536 ? 4096 : previous < 65536 + 960 * 620 * 2 ? 15360 : 8192;
    assert.ok(f.draws - previous <= bound, 'At most eight pixel rows or 4096 seed/grain samples');
    previous = f.draws;
    if (!f.classes.has('painted')) assert.equal(f.writes.length, 0, 'No partial layer upload');
    assert.ok(slices < 200, 'Preparation terminates without a rendering loop');
  }
  assert.ok(slices > 80, 'Work is spread over browser tasks');
  assert.equal(f.classes.has('painted'), true);
  assert.equal(f.classes.has('running'), true);
  assert.deepEqual(f.optional, []);
  assert.deepEqual(f.digest(), golden);
  assert.equal(f.grain[0], '--grain');
  for (let i = 0; i < 3; i++) { f.hidden(true); f.hidden(false); f.event('pageshow'); }
  assert.equal(f.tasks.size, 0, 'No preparation restarts after completion');
});

// SHA-256 of the unchanged synchronous renderer, including its fixed grain tile.
const golden = [
  [
    "grain",
    "3097c0e9cfd037efb123f9d10f5aa82a30bebe47a55b89eb08ad0f946d1c104b"
  ],
  [
    "sky",
    "bae7b567ef3e6bd535b7a080ad4dc444ba0e5ed1f9d3bf40d97bc6d6d5770da7"
  ],
  [
    "veil",
    "800be9eea02a386b83878642afd081967c08bf696360dc435b6ac5154629cfb4"
  ]
];

test('pauses and repeated resumes preserve the random stream and final composition', () => {
  const f = fixture(app, art, { reduced: true });
  early(f);
  let slices = 0;
  while (f.tasks.size) {
    f.step();
    if (++slices % 11 === 0) {
      const stale = [...f.tasks.values()][0]?.fn, before = f.draws;
      f.hidden(true); assert.equal(f.tasks.size, 0);
      stale?.(); assert.equal(f.draws, before, 'Cancelled callbacks cannot continue work');
      f.hidden(false); f.hidden(false); f.reduce(true);
      stale?.(); assert.equal(f.draws, before, 'Old work cannot replace a resumed task');
      assert.equal(f.tasks.size, 1);
    }
    assert.ok(slices < 250);
  }
  assert.deepEqual(f.digest(), golden);
  assert.equal(f.classes.has('running'), false);
  f.reduce(false); assert.equal(f.classes.has('running'), true);
  assert.equal(f.tasks.size, 0);
});

for (const observer of ['working', 'missing', 'constructor', 'observe', 'disconnect']) {
  test(`${observer} observer: all viewport edges, initial suspension and repeated resume`, () => {
    const cases = [
      [box(0, -621), false], [box(0, -620), false], [box(0, -619), true],
      [box(0, 899), true], [box(0, 900), false], [box(0, 901), false],
      [box(-961), false], [box(-960), false], [box(-959), true],
      [box(999), true], [box(1000), false], [box(1001), false],
      [{ ...visible, bottom: 0 }, false], [{ ...visible, right: 0 }, false],
      [{ ...visible, top: 50, bottom: 50 }, false], [{ ...visible, left: 50, right: 50 }, false],
      [{ ...visible, top: 51, bottom: 50 }, false], [{ ...visible, left: 51, right: 50 }, false],
    ];
    for (const [bounds, active] of cases) {
      const f = example({ observer, bounds });
      assert.equal(f.tasks.size, Number(active));
      f.hidden(true); assert.equal(f.tasks.size, 0);
      f.hidden(false); f.hidden(false);
      assert.equal(f.tasks.size, Number(active));
      f.move(visible);
      if (observer === 'working') f.intersect(1); else f.event('scroll');
      assert.equal(f.tasks.size, 1);
      f.finish(); assert.equal(f.classes.has('painted'), true);
      f.move(bounds); f.reduce(false);
      assert.equal(f.classes.has('running'), active);
      assert.equal(f.tasks.size, 0);
    }
    const f = example({ observer, hidden: true });
    assert.equal(f.tasks.size, 0);
    f.hidden(false); f.finish(); assert.equal(f.classes.has('painted'), true);
    if (['observe', 'disconnect'].includes(observer)) assert.equal(f.disconnects, 1);
  });
}

test('observer zero-area entries stop preparation; positive slivers resume without duplicate tasks', () => {
  for (const [ratio, intersects, active] of [[0, false, false], [0, true, false], [1, false, false],
    [Number.EPSILON, true, true], [.001, true, true], [1, true, true]]) {
    const f = example(); f.step(); f.step();
    const before = f.slices, stale = [...f.tasks.values()][0].fn;
    f.intersect(ratio, intersects);
    assert.equal(f.tasks.size, Number(active));
    if (!active) { stale(); assert.equal(f.slices, before); }
    f.intersect(1); f.intersect(1); assert.equal(f.tasks.size, 1);
    f.finish(); assert.equal(f.tasks.size, 0);
  }
});

test('each scheduling boundary cancels stale callbacks and remeasures before work or resumption', () => {
  for (const boundary of [0, 1, 2, 4]) {
    for (const event of ['visibility', 'pagehide', 'scroll', 'resize', 'unannounced']) {
      const f = example({ observer: 'missing' });
      for (let i = 0; i < boundary; i++) f.step();
      const stale = [...f.tasks.values()][0]?.fn;
      const before = f.slices;
      if (event === 'visibility') f.hidden(true);
      else if (event === 'pagehide') f.event('pagehide');
      else { f.move({ ...visible, bottom: 0 }); if (event !== 'unannounced') f.event(event); }
      if (event === 'unannounced') f.finish();
      assert.equal(f.tasks.size, 0);
      stale?.(); assert.equal(f.tasks.size, 0);
      assert.equal(f.slices, before, 'No work at all while suspended');
      assert.equal(f.classes.has('painted'), false);
      f.move(visible); f.hidden(false); f.event('pageshow'); f.event('pageshow');
      assert.equal(f.tasks.size, 1);
      f.finish(); assert.equal(f.classes.has('painted'), true);
      assert.equal(f.slices, 4, 'Resumption neither restarts nor skips work');
      assert.equal(f.tasks.size, 0);
    }
  }
});

for (const fault of ['missing:getContext', ...['sky', 'veil', 'grain'].flatMap(id =>
  ['null', 'context', 'create', 'put'].map(stage => `${id}:${stage}`)), 'grain:url']) {
  test(`${fault}: deferred graphics failures retain the gradient and stop all tasks`, () => {
    const f = fixture(app, art, { fault });
    early(f); f.finish();
    assert.equal(f.classes.has('fallback'), true);
    assert.equal(f.classes.has('painted'), false);
    assert.equal(f.classes.has('running'), false);
    assert.equal(f.tasks.size, 0);
    for (let i = 0; i < 3; i++) { f.hidden(true); f.hidden(false); f.reduce(false); f.event('pageshow'); }
    assert.equal(f.tasks.size, 0, 'Failure is terminal, no retry loop');
    assert.deepEqual(f.optional, []);
  });
}
for (const missing of ['sky', 'veil']) {
  test(`missing ${missing} canvas fails safely after controls initialize`, () => {
    const f = fixture(app, art, { missing }); early(f); f.finish();
    assert.equal(f.classes.has('fallback'), true); assert.equal(f.tasks.size, 0);
  });
}
