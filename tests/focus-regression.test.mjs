import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const $ = selector => `document.querySelector(${JSON.stringify(selector)})`;
const blue = 'rgb(17, 123, 212)';

test('local destination cues and unobstructed feature outlines in offline Chromium', { timeout: 120000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  const point = async selector => {
    await value(`${$(selector)}.scrollIntoView({block: 'center'})`);
    return value(`(() => { const r = ${$(selector)}.getBoundingClientRect();
      return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()`);
  };
  const pointer = async (selector, touch = false) => {
    const p = await point(selector);
    if (touch) {
      await page.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
      await page.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await page.command('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 });
      }
    }
  };
  const tabTo = async selector => {
    // Real Tab events establish keyboard modality, even after pointer navigation.
    // The bound only stops a search that would never end: it stays above the number of stops on the page.
    for (let i = 0; i < 80; i++) {
      await page.key('Tab');
      if (await value(`document.activeElement === ${$(selector)}`)) return;
    }
    assert.fail(`Cannot tab to ${selector}`);
  };
  const geometry = () => value(`(() => {
    const rect = r => [r.x + scrollX, r.y + scrollY, r.width, r.height];
    const elements = [...document.querySelectorAll('.destination, .destination h2, .choices h3, .choices p')]
      .filter(e => e.getClientRects().length);
    const boxes = elements.map(e => rect(e.getBoundingClientRect()));
    for (const button of document.querySelectorAll('.choices button')) {
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(walker.currentNode);
        boxes.push(...[...range.getClientRects()].map(rect));
      }
    }
    return boxes;
  })()`);
  const unchangedLayout = async () => {
    const before = await geometry();
    // The base layout is a control: moving padding to margin must preserve every text rectangle.
    await value(`window.layoutControl = document.createElement('style'); layoutControl.textContent =
      '.feature h3 {display:block} .feature .choices button {padding:23px 0; margin:0}' +
      '@media(max-width:760px) {.feature .choices button {padding-block:19px}}';
      document.head.append(layoutControl)`);
    try { assert.deepEqual(await geometry(), before, 'base content geometry is preserved'); }
    finally { await value('layoutControl.remove()'); }
  };
  const destination = async (id, keyboard) => {
    const state = await value(`(() => {
      const id = ${JSON.stringify(id)}, section = document.getElementById(id);
      const heading = section?.querySelector('h2');
      const style = heading && getComputedStyle(heading);
      return { exists: document.querySelectorAll('[id="' + id + '"]').length === 1,
        heading: section?.querySelectorAll('h2').length === 1,
        uniqueLabel: !!heading && document.querySelectorAll('[id="' + heading.id + '"]').length === 1,
        labelled: !!heading && section.getAttribute('aria-labelledby') === heading.id,
        focused: document.activeElement === section,
        outline: section && getComputedStyle(section).outlineStyle,
        visible: section?.matches(':focus-visible'),
        cue: style?.textDecorationLine, color: style?.textDecorationColor,
        thickness: style?.textDecorationThickness,
        otherCues: [...document.querySelectorAll('.destination h2')].filter(e => e !== heading &&
          getComputedStyle(e).textDecorationLine !== 'none').length };
    })()`);
    assert.equal(state.exists, true, `${id}: destination exists`);
    assert.equal(state.heading, true, `${id}: exactly one heading`);
    assert.equal(state.uniqueLabel, true, `${id}: unambiguous heading label`);
    assert.equal(state.labelled, true, `${id}: heading labels destination`);
    assert.equal(state.focused, true, `${id}: focus transfer`);
    assert.equal(state.outline, 'none', `${id}: no section rectangle`);
    assert.equal(state.visible, keyboard, `${id}: input modality`);
    assert.equal(state.cue, keyboard ? 'underline' : 'none', `${id}: local title cue`);
    assert.equal(state.otherCues, 0);
    if (keyboard) {
      assert.equal(state.color, blue);
      assert.ok(parseFloat(state.thickness) >= 3);
      // WCAG non-text contrast against the unchanged white title background.
      const linear = [17, 123, 212].map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
      assert.ok(1.05 / (.2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2] + .05) >= 3);
    }
  };
  const outline = async selector => {
    await point(selector);
    const result = await value(`(() => {
      const button = ${$(selector)}, r = button.getBoundingClientRect(), s = getComputedStyle(button);
      const width = parseFloat(s.outlineWidth), offset = parseFloat(s.outlineOffset);
      const outer = {left: r.left - offset - width, right: r.right + offset + width,
        top: r.top - offset - width, bottom: r.bottom + offset + width};
      const inner = {left: r.left - offset, right: r.right + offset,
        top: r.top - offset, bottom: r.bottom + offset};
      const strips = [
        {left: outer.left, right: outer.right, top: outer.top, bottom: inner.top},
        {left: outer.left, right: outer.right, top: inner.bottom, bottom: outer.bottom},
        {left: outer.left, right: inner.left, top: inner.top, bottom: inner.bottom},
        {left: inner.right, right: outer.right, top: inner.top, bottom: inner.bottom},
      ];
      const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const hits = [], walker = document.createTreeWalker(button.closest('.choices'), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent.trim() || !node.parentElement.getClientRects().length) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        if ([...range.getClientRects()].some(r => strips.some(s => overlap(s, r)))) hits.push(node.textContent);
      }
      for (const e of button.querySelectorAll('svg, .choice-sign')) {
        if (strips.some(s => overlap(s, e.getBoundingClientRect()))) hits.push(e.tagName);
      }
      const clips = [];
      for (let e = button; e; e = e.parentElement) {
        const style = getComputedStyle(e), box = e.getBoundingClientRect();
        if ((style.overflowX !== 'visible' && (outer.left < box.left || outer.right > box.right)) ||
            (style.overflowY !== 'visible' && (outer.top < box.top || outer.bottom > box.bottom))) clips.push(e.tagName);
      }
      const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
      return {focused: button === document.activeElement, visible: button.matches(':focus-visible'),
        style: s.outlineStyle, color: s.outlineColor, width, hits, clips,
        inside: outer.left >= 0 && outer.right <= innerWidth && outer.top >= 0 && outer.bottom <= innerHeight,
        points: [[x, outer.top + width / 2], [x, outer.bottom - width / 2],
          [outer.left + width / 2, y], [outer.right - width / 2, y],
          [outer.left + width / 2, outer.top + width / 2], [outer.right - width / 2, outer.top + width / 2],
          [outer.left + width / 2, outer.bottom - width / 2], [outer.right - width / 2, outer.bottom - width / 2]]};
    })()`);
    assert.equal(result.focused, true);
    assert.equal(result.visible, true);
    assert.equal(result.style, 'solid');
    assert.equal(result.color, blue);
    assert.equal(result.width, 3);
    assert.deepEqual(result.hits, [], `${selector}: outline intersects text`);
    assert.deepEqual(result.clips, [], `${selector}: clipped outline`);
    assert.equal(result.inside, true, `${selector}: entire outline is visible`);
    return result.points;
  };
  const painted = async points => {
    const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
    const pixels = await value(`new Promise(resolve => {
      const image = new Image(); image.onload = () => {
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
        resolve(${JSON.stringify(points)}.map(([x, y]) => {
          const bytes = context.getImageData(Math.floor(x) - 1, Math.floor(y) - 1, 3, 3).data;
          for (let i = 0; i < bytes.length; i += 4) {
            if (bytes[i] === 17 && bytes[i + 1] === 123 && bytes[i + 2] === 212 && bytes[i + 3] === 255) return true;
          }
          return false;
        }));
      }; image.src = 'data:image/png;base64,${data}';
    })`);
    assert.ok(pixels.every(Boolean), `Outline sides and corners painted: ${pixels}`);
  };
  const paintedTitle = async id => {
    await point(`#${id} h2`);
    const clip = await value(`(() => {
      const r = document.querySelector('#${id} h2').getBoundingClientRect();
      return {x:r.x, y:r.y, width:r.width, height:r.height + 8};
    })()`);
    const { data } = await page.command('Page.captureScreenshot', { format:'png' });
    const count = await value(`new Promise(resolve => {
      const image = new Image(); image.onload = () => {
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
        const bytes = context.getImageData(${clip.x}, ${clip.y}, ${clip.width}, ${clip.height}).data;
        let count = 0;
        for (let i = 0; i < bytes.length; i += 4) {
          if (bytes[i] === 17 && bytes[i + 1] === 123 && bytes[i + 2] === 212 && bytes[i + 3] === 255) count++;
        }
        resolve(count);
      }; image.src = 'data:image/png;base64,${data}';
    })`);
    assert.ok(count > 20, `${id}: title cue is painted`);
  };
  const selected = async index => {
    assert.deepEqual(await value(`[...document.querySelectorAll('.choices button')].map(b => [
      b.getAttribute('aria-expanded'), ...b.getAttribute('aria-controls').split(' ').map(id => document.getElementById(id).hidden)])`),
    [0, 1, 2].map(i => [String(i === index), i !== index, i !== index]));
  };
  const settle = () => page.wait(`document.querySelector('#fonctionnalites').getAnimations({subtree:true}).every(a => a.playState === 'finished')`);

  await page.command('Emulation.setTouchEmulationEnabled', { enabled: true });
  for (const motion of ['no-preference', 'reduce']) {
    for (const width of [320, 1440]) {
      await t.test(`${width}px, ${motion}: real mouse, touch and keyboard destinations and controls`, async () => {
        await page.viewport(width);
        await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
        await page.load({ setup: `
          for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
            Object.defineProperty(window, name, {get() {throw Error('Storage accessed');}});
          }
          Object.defineProperty(document, 'cookie', {get() {throw Error('Cookie read');}, set() {throw Error('Cookie write');}});
        ` });
        await settle();
        const links = ['.actions a[href="#demo"]',
          '#links a[href="#demo"]', '#links a[href="#fonctionnalites"]', '#links a[href="#integrations"]'];
        for (const selector of links) {
          const id = await value(`${$(selector)}.hash.slice(1)`);
          for (const [step, mode] of ['mouse', 'keyboard', 'touch', 'keyboard', 'mouse'].entries()) {
            if (selector.startsWith('#links') && width <= 760) {
              if (mode === 'keyboard') { await tabTo('.menu'); await page.key('Enter'); }
              else await pointer('.menu', mode === 'touch');
            }
            const before = await geometry();
            if (mode === 'keyboard') { await tabTo(selector); await page.key('Enter'); }
            else await pointer(selector, mode === 'touch');
            await page.wait(`location.hash === '#${id}' && document.activeElement.id === '${id}'`);
            await destination(id, mode === 'keyboard');
            if (step === 1) await paintedTitle(id);
            assert.deepEqual(await geometry(), before, 'destination focus does not change layout');
            assert.equal(await value(`${$('.menu')}.getAttribute('aria-expanded')`), 'false');
          }
        }
        for (const key of ['Enter', ' ']) {
          for (let i = 0; i < 3; i++) {
            await tabTo(`#f${i}`); await page.key(key);
            await selected(i); await settle();
            assert.equal(await value(`${$('#a' + i)} && getComputedStyle(${$('#a' + i)}).animationName`),
              motion === 'reduce' ? 'none' : 'feature-reveal');
            assert.equal(await value(`[...document.querySelectorAll('.destination h2')].every(e =>
              getComputedStyle(e).textDecorationLine === 'none')`), true);
            await painted(await outline(`#f${i}`));
            const before = await geometry();
            await pointer(`#f${(i + 1) % 3}`);
            await pointer(`#f${i}`); await settle();
            assert.deepEqual(await geometry(), before, 'modality changes preserve text and layout');
          }
        }
        for (let i = 0; i < 3; i++) {
          await pointer(`#f${i}`, true); await selected(i);
          assert.equal(await value('document.activeElement.matches(":focus-visible")'), false);
        }
        await tabTo('.theme-switch');
        const checked = await value(`${$('.theme-switch')}.getAttribute('aria-checked')`);
        await page.key(' ');
        assert.equal(await value(`${$('.theme-switch')}.getAttribute('aria-checked')`), String(checked !== 'true'));
        assert.equal(await value('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
        for (const id of ['t1', 't2', 't3', 't4']) {
          await tabTo(`#${id}`); await page.key('Enter');
          assert.equal(await value('document.activeElement.getAttribute("aria-current")'), 'step');
          assert.equal(await value('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
          // Each ticket is followed by the link to its own pull request.
          await page.key('Tab');
          assert.match(await value('document.activeElement.href'), /zerolux-foundry-site\/pull\/\d+$/);
          assert.equal(await value('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
        }
        if (width <= 760) {
          await tabTo('.menu'); await page.key('Enter'); await page.key('Tab'); await page.key('Escape');
          assert.equal(await value('document.activeElement.className'), 'menu');
          assert.equal(await value(`${$('#links')}.hidden`), true);
          assert.equal(await value('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
        }
      });
    }
  }

  await t.test('responsive boundaries and multiline labels keep all three outlines clear', async () => {
    await page.load();
    for (const motion of ['no-preference', 'reduce']) {
      await page.command('Emulation.setEmulatedMedia', { features: [{name: 'prefers-reduced-motion', value: motion}] });
      for (const width of [280, 319, 320, 321, 364, 365, 366, 389, 390, 391, 499, 500, 501, 759, 760, 761, 929, 930, 931, 1099, 1100, 1101, 1439, 1440, 1441]) {
        await page.viewport(width);
        for (let i = 0; i < 3; i++) {
          await tabTo(`#f${i}`); await page.key('Enter'); await settle();
          await outline(`#f${i}`);
          await unchangedLayout();
        }
        assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true);
      }
    }
    await page.viewport(320);
    await value(`[...document.querySelectorAll('.choices button')].forEach(b => {
      const text = [...b.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
      text.textContent += ' avec plusieurs lignes de texte';
    })`);
    for (let i = 0; i < 3; i++) {
      await tabTo(`#f${i}`); await page.key('Enter'); await settle();
      await painted(await outline(`#f${i}`));
    }
  });

  await t.test('control fixtures reject section rings, missing targets, absent titles and colliding or clipped outlines', async () => {
    await page.viewport(320); await page.load();
    await tabTo('.actions a[href="#demo"]'); await page.key('Enter');
    await destination('demo', true);
    for (const css of ['.destination:focus {outline:3px solid #117bd4}',
      '.destination:focus-visible h2 {text-decoration:none}',
      '.destination:focus-visible h2 {text-decoration-color:#eee}']) {
      await destination('demo', true);
      await value(`window.fixture = document.createElement('style'); fixture.textContent = ${JSON.stringify(css)}; document.head.append(fixture)`);
      await assert.rejects(() => destination('demo', true), {code: 'ERR_ASSERTION'});
      await value('fixture.remove()');
    }
    for (const selector of ['#demo h2', '#demo']) {
      await destination('demo', true);
      await value(`window.fixture = ${$(selector)}; window.fixtureParent = fixture.parentElement; window.fixtureNext = fixture.nextSibling; fixture.remove()`);
      await assert.rejects(() => destination('demo', true), {code: 'ERR_ASSERTION'});
      await value(`fixtureParent.insertBefore(fixture, fixtureNext); document.querySelector('#demo').focus()`);
    }
    for (const mutation of [
      "section.append(heading.cloneNode(true))",
      "section.before(section.cloneNode(true))",
      "section.before(heading.cloneNode(true))",
      "heading.removeAttribute('id')",
      "section.setAttribute('aria-labelledby', 'bridge-h')",
      "section.setAttribute('aria-labelledby', 'demo-h bridge-h')",
    ]) {
      await destination('demo', true);
      await value(`{ const section = document.getElementById('demo'), heading = section.querySelector('h2'); ${mutation} }`);
      await assert.rejects(() => destination('demo', true), {code: 'ERR_ASSERTION'}, mutation);
      // Reload restores event listeners, focus and the exact original DOM.
      await page.load(); await tabTo('.actions a[href="#demo"]'); await page.key('Enter');
    }
    await tabTo('#f0'); await page.key('Enter'); await settle();
    for (const css of [
      '.feature .choices button:focus-visible {outline-offset:6px; margin-bottom:0; padding-bottom:19px}',
      '.feature .choices button:focus-visible {outline-offset:-9px}',
      '.feature h3 {overflow:hidden}',
      '.feature .choices button:focus-visible {outline-color:transparent}',
    ]) {
      await outline('#f0');
      await value(`window.fixture = document.createElement('style'); fixture.textContent = ${JSON.stringify(css)}; document.head.append(fixture)`);
      await assert.rejects(() => outline('#f0'), {code: 'ERR_ASSERTION'}, css);
      await value('fixture.remove()');
    }
    await outline('#f0');
  });
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});
