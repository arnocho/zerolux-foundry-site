import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../web/demo.mjs', import.meta.url), 'utf8');
const rect = (left = 100, top = 100) => ({ left, top, right: left + 100,
  bottom: top + 100, width: 100, height: 100 });

// Test public events against the delivered module, with a deterministic clock.
function example(failure, { reduced = false, bounds = rect(), absent = false } = {}) {
  const document = new EventTarget(), window = new EventTarget();
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  const control = new EventTarget(), classes = new Set(), attributes = new Map();
  const timers = new Map();
  let box = bounds, now = 0, id = 0;
  control.setAttribute = (name, value) => attributes.set(name, value);
  const story = {
    dataset: { part: 'dark' },
    querySelector: selector => selector === '.theme-switch' ? control : null,
    classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } },
    getBoundingClientRect: () => box,
  };
  document.hidden = false;
  document.querySelector = selector => !absent && selector === '#demo .story' ? story : null;
  const context = {
    document, innerWidth: 1000, innerHeight: 900,
    matchMedia: () => motion, addEventListener: window.addEventListener.bind(window),
    setTimeout(fn, delay) { timers.set(++id, { fn, at: now + delay }); return id; },
    clearTimeout: timer => timers.delete(timer),
  };
  if (failure !== 'missing') context.IntersectionObserver = class {
    constructor() { if (failure === 'constructor') throw new Error('Unavailable'); }
    observe() { throw new Error('Unavailable'); }
    disconnect() { if (failure === 'disconnect') throw new Error('Unavailable'); }
  };
  runInNewContext(source.replace(/^export /m, '') + '\ndemo();', context);
  return {
    move(next) { box = next; },
    click() { control.dispatchEvent(new Event('click')); },
    scroll() { window.dispatchEvent(new Event('scroll')); },
    hidden(value) { document.hidden = value; document.dispatchEvent(new Event('visibilitychange')); },
    reduce(value) { motion.matches = value; motion.dispatchEvent(new Event('change')); },
    tick(duration) {
      const end = now + duration;
      for (;;) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = next[1].at; timers.delete(next[0]); next[1].fn();
      }
      now = end;
    },
    mode(dark) {
      assert.equal(story.dataset.part, dark ? 'dark' : 'light');
      assert.equal(attributes.get('aria-checked'), String(dark));
    },
    running(count) {
      assert.equal(timers.size, count, 'Exactly one cycle when visible, none when paused');
      assert.equal(classes.has('is-running'), count === 1);
    },
  };
}

test('fallback fixture cycles at public boundaries and tolerates an absent demo', () => {
  const demo = example('missing');
  demo.running(1); demo.mode(false);
  demo.tick(12599); demo.mode(false);
  demo.tick(1); demo.mode(true);
  demo.tick(5599); demo.mode(true);
  demo.tick(1); demo.mode(false);
  example('missing', { absent: true }).running(0);
});

for (const failure of ['missing', 'constructor', 'observe', 'disconnect']) {
  for (const event of ['tab', 'motion']) {
    const suspend = demo => event === 'tab' ? demo.hidden(true) : demo.reduce(true);
    const resume = demo => event === 'tab' ? demo.hidden(false) : demo.reduce(false);

    test(`${failure} observer: ${event} resume measures both axes before restarting`, () => {
      // Include near misses: just below/at the playback threshold and one pixel visible.
      for (const [bounds, active] of [[rect(100, 901), 0], [rect(1001), 0],
        [rect(100, -99), 0], [rect(-99), 0], [rect(100, -63), 0], [rect(-63), 0],
        [rect(100, -62), 1], [rect(-62), 1], [rect(), 1]]) {
        const demo = example(failure);
        demo.tick(12600); demo.mode(true);
        suspend(demo); demo.running(0);
        demo.move(bounds); resume(demo);
        demo.running(active);
        resume(demo); resume(demo); demo.running(active);
        const intersects = bounds.right > 0 && bounds.left < 1000 && bounds.bottom > 0 && bounds.top < 900;
        demo.tick(12599); demo.mode(intersects && !active);
        demo.tick(1); demo.mode(intersects);
        demo.move(rect()); demo.scroll(); demo.running(1);
      }
      // An offscreen scene can become visible while lifecycle events are suspended.
      const demo = example(failure, { bounds: rect(100, 901) });
      demo.running(0); suspend(demo); demo.move(rect()); resume(demo);
      demo.running(1); demo.mode(false);
    });

    test(`${failure} observer: ${event} resume preserves manual choice until a complete exit`, () => {
      for (const [bounds, exited] of [[rect(100, -99), false], [rect(-99), false],
        [rect(100, -101), true], [rect(-101), true]]) {
        const demo = example(failure);
        demo.click(); demo.mode(true); demo.running(0);
        suspend(demo); demo.move(bounds); resume(demo); demo.running(0);
        demo.move(rect()); demo.scroll();
        demo.running(Number(exited)); demo.mode(!exited);
        if (!exited) { demo.tick(20000); demo.mode(true); }
      }
    });
  }
}
