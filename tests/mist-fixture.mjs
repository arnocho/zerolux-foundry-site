import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';

// A virtual browser clock: no native timers, ports, listeners or processes escape.
export function fixture(app, art, { observer = 'working', hidden = false, reduced = false,
  bounds = { top: 0, bottom: 620, left: 0, right: 960 }, fault = '', missing = '' } = {}) {
  const document = Object.assign(new EventTarget(), { hidden });
  const window = new EventTarget(), motion = Object.assign(new EventTarget(), { matches: reduced });
  const narrow = Object.assign(new EventTarget(), { matches: true });
  const classes = new Set(), tasks = new Map(), writes = [], images = [], controls = [];
  const classList = { add: name => classes.add(name), remove: name => classes.delete(name),
    toggle(name, on) { on ? classes.add(name) : classes.delete(name); } };
  const element = () => Object.assign(new EventTarget(), {
    attrs: new Map(), hidden: false, contains(target) { return target === this; },
    setAttribute(name, value) { this.attrs.set(name, value); },
    getAttribute(name) { return this.attrs.get(name); },
    focus() { document.activeElement = this; },
  });
  const button = element(), nav = element(), link = element();
  nav.querySelector = () => link;
  const mist = { classList }, hero = { getBoundingClientRect: () => bounds };
  let draws = 0, slices = 0, next = 0, callback, disconnects = 0, grain;
  function fail(stage) { if (fault === stage) throw Error(`Unavailable: ${stage}`); }
  function canvas(id) {
    return { width: 0, height: 0,
      getContext() {
        fail(`${id}:context`);
        if (fault === `${id}:null`) return null;
        return {
          createImageData(width, height) {
            fail(`${id}:create`);
            const image = { data: new Uint8ClampedArray(width * height * 4), width, height };
            images.push([id, image]); return image;
          },
          putImageData(image) { fail(`${id}:put`); writes.push([id, image]); },
        };
      },
      toDataURL() { fail('grain:url'); return 'data:image/png;base64,fixture'; },
    };
  }
  const sky = canvas('sky'), veil = canvas('veil');
  if (fault === 'missing:getContext') sky.getContext = undefined;
  document.querySelector = selector => ({ '.menu': button, '#links': nav, '.mist': mist, '.hero': hero,
    '#sky': missing === 'sky' ? null : sky, '#veil': missing === 'veil' ? null : veil }[selector]);
  document.createElement = () => canvas('grain');
  document.documentElement = { style: { setProperty(name, value) { grain = [name, value]; } } };
  const math = Object.create(Math);
  math.imul = (...args) => { draws++; return Math.imul(...args); };
  const queue = (kind, fn) => { tasks.set(++next, { kind, fn }); return next; };
  const context = { document, Math: math, innerWidth: 1000, innerHeight: 900,
    recordSlice: () => slices++,
    matchMedia: query => query.includes('max-width') ? narrow : motion,
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
    requestAnimationFrame: fn => queue('frame', fn), cancelAnimationFrame: id => tasks.delete(id),
    setTimeout: fn => queue('timer', fn), clearTimeout: id => tasks.delete(id),
    setInterval: fn => queue('interval', fn), clearInterval: id => tasks.delete(id),
    demo: () => controls.push('demo'), features: () => controls.push('features'), making: () => controls.push('making'),
  };
  // Accessing any optional scheduler is a fixture failure, even if caught by the app.
  const optional = [];
  for (const name of ['MessageChannel', 'requestIdleCallback', 'scheduler']) {
    Object.defineProperty(context, name, { get() { optional.push(name); throw Error(name); } });
  }
  if (observer !== 'missing') context.IntersectionObserver = class {
    constructor(fn) { if (observer === 'constructor') throw Error('observer'); callback = fn; }
    observe() { if (['observe', 'disconnect'].includes(observer)) throw Error('observe'); }
    disconnect() { disconnects++; if (observer === 'disconnect') throw Error('disconnect'); }
  };
  runInNewContext(art.replace(/^export /m, '') + '\n' + app.replace(/^import .*;\n/gm, ''), context);
  const event = name => window.dispatchEvent(new Event(name));
  return { tasks, writes, images, controls, classes, optional, button, nav,
    get slices() { return slices; },
    get draws() { return draws; }, get grain() { return grain; }, get disconnects() { return disconnects; },
    step() {
      const task = tasks.entries().next().value;
      if (!task) return false;
      if (task[1].kind !== 'interval') tasks.delete(task[0]);
      task[1].fn(); return true;
    },
    finish() { let count = 0; while (this.step()) { if (++count > 300) throw Error('Unbounded render loop'); } return count; },
    move(value) { bounds = value; }, event,
    hidden(value) { document.hidden = value; document.dispatchEvent(new Event('visibilitychange')); },
    reduce(value) { motion.matches = value; motion.dispatchEvent(new Event('change')); },
    intersect(ratio, intersects = ratio > 0) { callback([{ target: hero, intersectionRatio: ratio, isIntersecting: intersects }]); },
    digest() { return writes.map(([id, image]) => [id, createHash('sha256').update(image.data).digest('hex')]).sort(); },
  };
}
