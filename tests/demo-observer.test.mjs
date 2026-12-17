import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../web/demo.mjs', import.meta.url), 'utf8');

// Observer delivery can lag lifecycle events. Model its public pending-record API.
function fixture() {
  const document = Object.assign(new EventTarget(), { hidden: false });
  const motion = Object.assign(new EventTarget(), { matches: false });
  const control = new EventTarget(), timers = new Map(), classes = new Set();
  let callback, queue = [], checked = 'true', next = 0, now = 0;
  control.setAttribute = (name, value) => { if (name === 'aria-checked') checked = value; };
  const story = {
    dataset: { part: 'dark' },
    querySelector: () => control,
    getBoundingClientRect: () => ({left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100}),
    classList: { toggle(name, on) { on ? classes.add(name) : classes.delete(name); } },
  };
  document.querySelector = () => story;
  runInNewContext(source.replace(/^export /m, '') + '\ndemo();', {
    document, matchMedia: () => motion,
    IntersectionObserver: class {
      constructor(fn) { callback = fn; }
      observe() {}
      takeRecords() { const records = queue; queue = []; return records; }
    },
    setTimeout(fn, delay) { timers.set(++next, { fn, at: now + delay }); return next; },
    clearTimeout(id) { timers.delete(id); },
  });
  return {
    entry(ratio, intersects = ratio > 0) {
      queue.push({ target: story, isIntersecting: intersects, intersectionRatio: ratio });
    },
    deliver() { const records = queue; queue = []; callback(records); },
    lifecycle(kind, suspended) {
      if (kind === 'tab') {
        document.hidden = suspended; document.dispatchEvent(new Event('visibilitychange'));
      } else {
        motion.matches = suspended; motion.dispatchEvent(new Event('change'));
      }
    },
    click() { control.dispatchEvent(new Event('click')); },
    tick(duration) {
      const end = now + duration;
      for (;;) {
        const timer = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!timer || timer[1].at > end) break;
        now = timer[1].at; timers.delete(timer[0]); timer[1].fn();
      }
      now = end;
    },
    check(dark, running) {
      assert.equal(story.dataset.part, dark ? 'dark' : 'light');
      assert.equal(checked, String(dark));
      assert.equal(timers.size, Number(running));
      assert.equal(classes.has('is-running'), running);
    },
  };
}

test('observer fixture validates normal delivery and exact cycle boundaries', () => {
  const demo = fixture();
  demo.check(false, false);
  demo.entry(1); demo.deliver(); demo.check(false, true);
  demo.tick(12599); demo.check(false, true);
  demo.tick(1); demo.check(true, true);
  demo.tick(5600); demo.check(false, true);
});

for (const kind of ['tab', 'motion']) {
  test(`${kind} resume consumes queued visibility before restarting`, () => {
    for (const [ratio, intersects, running] of [[0, false, false], [0, true, false],
      [.001, true, false], [.379, true, false], [.38, true, true], [1, true, true]]) {
      const demo = fixture();
      demo.entry(1); demo.deliver(); demo.tick(12600); demo.check(true, true);
      demo.lifecycle(kind, true); demo.check(true, false);
      demo.entry(ratio, intersects);
      demo.lifecycle(kind, false); demo.check(intersects && !running, running);
      demo.lifecycle(kind, false); demo.lifecycle(kind, false);
      demo.tick(12599); demo.check(intersects && !running, running);
      demo.tick(1); demo.check(intersects, running);
      demo.deliver(); demo.check(intersects, running);
    }
    const demo = fixture();
    demo.lifecycle(kind, true); demo.entry(1);
    demo.lifecycle(kind, false); demo.check(false, true);
  });

  test(`${kind} resume preserves manual choice except after a queued complete exit`, () => {
    for (const [ratio, intersects] of [[0, false], [0, true], [.001, true], [.37, true]]) {
      const demo = fixture();
      demo.entry(1); demo.deliver(); demo.click(); demo.check(true, false);
      demo.lifecycle(kind, true);
      demo.entry(ratio, intersects); demo.entry(1);
      demo.lifecycle(kind, false); demo.check(intersects, !intersects);
      demo.tick(20000);
      if (intersects) demo.check(true, false);
    }
  });
}
