import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

// A deterministic clock tests exact boundaries without slowing the browser suite.
const clock = `
  window.demoNow = 0; window.demoTimers = new Map(); let timerId = 0;
  window.setTimeout = (fn, delay) => {
    demoTimers.set(++timerId, { fn, at: demoNow + delay }); return timerId;
  };
  window.clearTimeout = id => demoTimers.delete(id);
  window.advanceDemo = duration => {
    const end = demoNow + duration;
    for (;;) {
      const next = [...demoTimers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      demoNow = next[1].at; demoTimers.delete(next[0]); next[1].fn();
    }
    demoNow = end;
  };
`;
const observers = `
  window.demoObservers = [];
  window.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; demoObservers.push(this); }
    observe(target) { this.target = target; }
    disconnect() {}
  };
  window.intersectDemo = (ratio, intersects = ratio > 0) => {
    const observer = demoObservers.find(o => o.target?.matches('.story'));
    if (!observer) throw new Error('Demo observer missing');
    observer.callback([{ target: observer.target, isIntersecting: intersects, intersectionRatio: ratio }]);
  };
`;

test('demo scene, lifecycle and offline integration', { timeout: 110000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  const tick = ms => value(`advanceDemo(${ms})`);
  const intersect = (ratio, intersects = ratio > 0) => value(`intersectDemo(${ratio}, ${intersects})`);
  const toggle = () => value(`document.querySelector('.theme-switch').click()`);
  const timers = () => value('demoTimers.size');
  const mode = async dark => {
    assert.deepEqual(await value(`(() => {
      const story = document.querySelector('#demo .story');
      const control = story?.querySelector('[role=switch]');
      return [story?.dataset.part, control?.getAttribute('aria-checked')];
    })()`), [dark ? 'dark' : 'light', String(dark)]);
  };
  const motion = reduce => page.command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }],
  });
  const hidden = flag => value(`Object.defineProperty(document, 'hidden', { configurable: true, value: ${flag} }); document.dispatchEvent(new Event('visibilitychange'))`);
  const load = async (setup = observers) => {
    await motion(false);
    await page.viewport(1440);
    await page.load({ setup: clock + setup });
    assert.equal(await value(`!!document.querySelector('#demo .theme-switch')`), true, 'Demo control must exist');
  };

  await t.test('complete scene, local SVGs, orange signal, responsive arrows and no overflow', async () => {
    await load();
    assert.deepEqual(await value(`['#demo-h', '.demoHeading p', '.issue strong', '.settings-head'].map(s => document.querySelector(s)?.textContent)`), [
      'Du ticket à l’écran.',
      'Un agent développe et un autre relit. Ici la première version est refusée, alors le ticket repart en correction avant la fusion.',
      'Ajouter un mode sombre', 'Réglages',
    ]);
    assert.equal(await value(`!!document.querySelector('#demo #replay')`), true);
    assert.equal(await value(`document.querySelector('#demo').tabIndex`), -1);
    assert.equal(await value(`document.querySelector('.theme-switch').getAttribute('aria-label')`), 'Mode sombre de l’exemple');
    assert.equal(await value(`document.querySelectorAll('#demo button').length`), 1);
    assert.deepEqual(await value(`[...document.querySelectorAll('.settings use')].map(e => e.getAttribute('href'))`),
      ['#person', '#chevron', '#globe', '#chevron', '#moon']);
    assert.equal(await value(`[...document.querySelectorAll('#demo use')].every(e => {
      const symbol = document.querySelector(e.getAttribute('href')); return symbol?.children.length > 0;
    })`), true);
    assert.equal(await value(`document.querySelector('.forge use').getAttribute('href')`), '#z');
    assert.equal(await value(`document.querySelector('#z path[fill="#ff570a"]') !== null`), true);
    assert.equal(await value(`getComputedStyle(document.querySelector('.thread i')).backgroundColor`), 'rgb(255, 87, 10)');
    for (const width of [280, 320, 390, 569, 570, 760, 761, 970, 1023, 1024, 1199, 1200, 1440]) {
      await page.viewport(width);
      assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true, `overflow at ${width}`);
      assert.equal(await value(`(() => {
        const elements = ['.issue', '.forge', '.settings'].map(s => document.querySelector(s));
        return elements.every(e => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility === 'visible' && getComputedStyle(e).opacity === '1');
      })()`), true);
      assert.equal(await value(`(() => {
        const section = document.querySelector('#demo').getBoundingClientRect();
        return [...document.querySelectorAll('.issue, .forge, .settings, .pref > *')].every(e => {
          const r = e.getBoundingClientRect(); return r.left >= section.left && r.right <= section.right;
        });
      })()`), true, `scene content must not be clipped at ${width}`);
      const boxes = await value(`['.issue', '.forge', '.settings'].map(s => document.querySelector(s).getBoundingClientRect().toJSON())`);
      if (width <= 1023) assert.ok(boxes[0].bottom <= boxes[1].top && boxes[1].bottom <= boxes[2].top);
      else assert.ok(boxes[0].right <= boxes[1].left && boxes[1].right <= boxes[2].left);
      const arrow = await value(`getComputedStyle(document.querySelector('.thread'), '::before').transform`);
      assert.match(arrow, width <= 1023 ? /^matrix\(0\.707107, 0\.707107, -0\.707107/ : /^matrix\(0\.707107, -0\.707107, 0\.707107/);
    }
  });

  await t.test('12.6 seconds light, 5.6 dark, repeat; duplicate visibility never resets the clock', async () => {
    await load();
    assert.equal(await timers(), 0);
    await intersect(1);
    await mode(false);
    assert.equal(await timers(), 1);
    await tick(12599); await mode(false);
    await intersect(.8); await tick(1); await mode(true);
    await tick(5599); await mode(true);
    await intersect(1); await tick(1); await mode(false);
    for (let i = 0; i < 3; i++) {
      await tick(12600); await mode(true);
      await tick(5600); await mode(false);
      assert.equal(await timers(), 1);
    }
  });

  await t.test('manual click, Space and Enter preserve focus and override until complete exit', async () => {
    await load(); await intersect(1);
    const global = await value(`[document.body.className, document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor]`);
    await value(`document.querySelector('.theme-switch').focus()`);
    await page.key(' ', 'Space'); await mode(true);
    await tick(20000); await mode(true);
    await page.key('Enter'); await mode(false);
    await page.wait(`getComputedStyle(document.querySelector('.settings')).backgroundColor === 'rgb(255, 255, 255)'`);
    await toggle(); await mode(true);
    await page.wait(`getComputedStyle(document.querySelector('.settings')).backgroundColor === 'rgb(34, 33, 36)'`);
    assert.equal(await value(`getComputedStyle(document.querySelector('.theme-switch'), '::before').backgroundColor`), 'rgb(255, 101, 28)');
    assert.equal(await timers(), 0);
    for (const ratio of [.37, .001, 0, .38, 1]) {
      // An intersecting boundary with zero area is not a complete exit.
      await intersect(ratio, true); await tick(10000); await mode(true);
    }
    await hidden(true); await hidden(false); await mode(true);
    await motion(true); await page.wait(`!document.querySelector('.story').classList.contains('is-running')`);
    await motion(false); await tick(20000); await mode(true);
    assert.equal(await timers(), 0);
    assert.equal(await value('document.activeElement.className'), 'theme-switch');
    assert.deepEqual(await value(`[document.body.className, document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor]`), global);
    await intersect(0); await intersect(1); await mode(false);
    assert.equal(await timers(), 1);
  });

  await t.test('partial visibility and hidden tabs stop motion; repeated resumes leave one timer', async () => {
    await load(); await intersect(1); await tick(12600); await mode(true);
    for (let i = 0; i < 3; i++) {
      await intersect(.37);
      assert.equal(await timers(), 0);
      assert.equal(await value(`document.querySelector('.story').getAnimations({subtree:true}).filter(a => a.playState === 'running').length`), 0);
      await tick(20000); await mode(true);
      await intersect(.38); await mode(false);
      assert.equal(await timers(), 1);
      await hidden(true);
      assert.equal(await timers(), 0);
      await tick(20000); await mode(false);
      await hidden(false); await hidden(false);
      assert.equal(await timers(), 1);
      await tick(12600); await mode(true);
    }
    await intersect(0); assert.equal(await timers(), 0);
  });

  await t.test('initial and dynamic reduced motion stay stable and allow manual changes', async () => {
    await motion(true); await page.load({ setup: clock + observers });
    await intersect(1); await mode(true);
    await tick(20000); await mode(true); assert.equal(await timers(), 0);
    assert.equal(await value(`document.querySelector('.story').getAnimations({subtree:true}).length`), 0);
    await toggle(); await mode(false);
    await motion(false); await tick(20000); await mode(false);
    await intersect(0); await intersect(1); await tick(12600); await mode(true);
    await motion(true); await page.wait('demoTimers.size === 0');
    await tick(20000); await mode(true);
    await motion(false); await page.wait('demoTimers.size === 1'); await mode(false);
  });

  await t.test('missing and throwing observers use real viewport bounds, including horizontal exit', async () => {
    for (const setup of [
      'delete window.IntersectionObserver;',
      'window.IntersectionObserver = class { constructor() { throw new Error("Unavailable") } };',
      'window.IntersectionObserver = class { observe() { throw new Error("Unavailable") } };',
      'window.IntersectionObserver = class { observe() { throw new Error("Unavailable") } disconnect() { throw new Error("Unavailable") } };',
    ]) {
      await load(setup);
      assert.equal(await timers(), 0);
      await value(`document.querySelector('.story').scrollIntoView({block:'center'})`);
      await page.wait('demoTimers.size === 1'); await mode(false);
      await toggle(); await mode(true);
      await value(`window.demoRect = document.querySelector('.story').getBoundingClientRect(); scrollBy(0, demoRect.bottom - 1)`);
      await value('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      const visiblePixels = await value(`document.querySelector('.story').getBoundingClientRect().bottom`);
      assert.ok(visiblePixels > 0 && visiblePixels <= 1.5, 'One visible pixel, allowing subpixel rounding');
      await page.wait(`!document.querySelector('.story').classList.contains('is-running')`);
      await value(`document.querySelector('.story').scrollIntoView({block:'center'})`);
      await value('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      await tick(20000); await mode(true); assert.equal(await timers(), 0);
      await value('scrollTo(0, 0)');
      await page.wait(`document.querySelector('.story').getBoundingClientRect().top >= innerHeight`);
      await value('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      await value(`document.querySelector('.story').scrollIntoView({block:'center'})`);
      await page.wait('demoTimers.size === 1'); await mode(false);
      await value(`document.querySelector('.story').style.transform = 'translateX(300vw)'; dispatchEvent(new Event('resize'))`);
      assert.equal(await timers(), 0);
      await value(`document.querySelector('.story').style.transform = ''; dispatchEvent(new Event('resize'))`);
      assert.equal(await timers(), 1);
    }
  });

  await t.test('real observers, keyboard anchor, canvas failure, local nested loads and no JavaScript', async () => {
    for (const prefix of ['/', '/nested/']) {
      await motion(false); await page.viewport(390, 900);
      await page.load({ prefix, setup: clock + 'HTMLCanvasElement.prototype.getContext = () => null;' });
      assert.equal(await timers(), 0);
      await value(`document.querySelector('.menu').focus()`); await page.key('Enter');
      await page.key('Tab'); await page.key('Enter');
      await page.wait('demoTimers.size === 1');
      assert.equal(await value('document.activeElement.id'), 'demo');
      await mode(false); await tick(12700); await mode(true); await tick(5900); await mode(false);
      assert.ok(page.resources.includes(prefix + 'demo.mjs'));
      assert.ok(page.resources.includes(prefix + 'scene.css'));
      await value(`location.hash = '#replay'`);
      await page.wait(`Math.abs(document.querySelector('#replay').getBoundingClientRect().top) < 200`);
    }
    await page.load({ js: false });
    assert.equal(await value(`document.querySelectorAll('#demo .issue, #demo .forge, #demo .settings').length`), 3);
    await mode(false);
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  });

  await t.test('absent optional scene parts leave keyboard navigation usable', async () => {
    for (const selector of ['#demo', '#demo .story', '#demo .theme-switch']) {
      await page.viewport(390);
      await page.load({ setup: clock + `
        document.addEventListener('readystatechange', () => {
          if (document.readyState === 'interactive') document.querySelector('${selector}').remove();
        });
      ` });
      assert.equal(await timers(), 0);
      await value(`document.querySelector('.menu').focus()`);
      await page.key('Enter');
      assert.equal(await value(`document.querySelector('.menu').getAttribute('aria-expanded')`), 'true');
      await page.key('Tab'); await page.key('Enter');
      assert.equal(await value(`document.querySelector('.menu').getAttribute('aria-expanded')`), 'false');
      await value(`document.querySelector('.menu').focus()`);
      await page.key('Enter'); await page.key('Tab'); await page.key('Tab'); await page.key('Enter');
      assert.equal(await value('document.activeElement.id'), 'fonctionnalites');
      assert.deepEqual(page.errors, []);
    }
  });

  await t.test('a hidden initial document stays idle and the example never uses storage', async () => {
    await load(observers + `
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
        Object.defineProperty(window, name, { get() { throw new Error('Storage accessed: ' + name); } });
      }
      Object.defineProperty(document, 'cookie', {
        get() { throw new Error('Cookie read'); }, set() { throw new Error('Cookie write'); }
      });
    `);
    await intersect(1); await tick(20000); await mode(false);
    assert.equal(await timers(), 0);
    await hidden(false); await mode(false);
    await tick(12600); await mode(true);
    await toggle(); await mode(false); await tick(20000); await mode(false);
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  });

  await t.test('manual light remains light across partial visibility and motion changes', async () => {
    await load(); await intersect(1);
    await toggle(); await toggle(); await mode(false);
    for (const ratio of [.37, .001, 0, .38, 1]) {
      await intersect(ratio, true);
      await hidden(true); await hidden(false);
      for (const reduced of [true, false]) {
        await motion(reduced);
        await page.wait(`matchMedia('(prefers-reduced-motion: reduce)').matches === ${reduced}`);
        await value('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        await tick(20000); await mode(false);
        assert.equal(await timers(), 0);
        assert.equal(await value(`getComputedStyle(document.querySelector('.settings')).backgroundColor`), 'rgb(255, 255, 255)');
      }
    }
    await intersect(0); await intersect(1);
    assert.equal(await timers(), 1);
    await tick(12600); await mode(true);
  });
});
