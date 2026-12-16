import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { browser } from './browser-helper.mjs';

const actions = ['header .repo', '.actions a[href="#demo"]', '.actions a.pale', '.outro a'];
const choices = ['#f0', '#f1', '#f2'];
const tabs = ['#shots-tab', '#checks-tab', '#review-tab'];
const headings = ['.hero h1', '#demo h2', '#fonctionnalites h2', '#console h2', '.outro h2'];
const stable = [...headings, ...actions, ...choices, ...tabs, '.theme-switch'];
const call = (fn, ...args) => `(${fn.toString()})(...${JSON.stringify(args)})`;

function rendered(selectors) {
  return selectors.map(selector => {
    const e = document.querySelector(selector), s = e && getComputedStyle(e);
    if (!e?.getClientRects().length || s.visibility !== 'visible' || s.opacity === '0') return [selector, null];
    const r = e.getBoundingClientRect();
    return [selector, e.innerText.replace(/\s+/gu, ' ').trim(),
      [r.x + scrollX, r.y + scrollY, r.width, r.height],
      [s.fontSize, s.color, s.backgroundColor, s.border, s.outline, s.boxShadow, s.textDecoration]];
  });
}
function inspect(selector, pseudo = null) {
  const e = document.querySelector(selector);
  if (!e) return null;
  const s = getComputedStyle(e, pseudo), r = e.getBoundingClientRect();
  let visible = !!e.getClientRects().length && r.width > 0 && r.height > 0;
  let background = s.backgroundColor;
  const transparent = color => color === 'rgba(0, 0, 0, 0)' || color === 'transparent';
  for (let p = e; p; p = p.parentElement) {
    const style = getComputedStyle(p);
    visible &&= style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity) > 0;
    if (transparent(background)) background = style.backgroundColor;
  }
  if (pseudo) visible &&= s.content !== 'none' && s.display !== 'none' && Number(s.opacity) > 0;
  let box = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  if (pseudo) {
    const extra = axis => s.boxSizing === 'border-box' ? 0 : axis.reduce((n, side) =>
      n + parseFloat(s[`border${side}Width`]) + parseFloat(s[`padding${side}`]), 0);
    const width = parseFloat(s.width) + extra(['Left', 'Right']);
    const height = parseFloat(s.height) + extra(['Top', 'Bottom']);
    const left = r.left + parseFloat(s.left) + parseFloat(getComputedStyle(e).borderLeftWidth);
    const top = s.top !== 'auto' ? r.top + parseFloat(s.top) + parseFloat(s.marginTop)
      : r.bottom - parseFloat(getComputedStyle(e).borderBottomWidth) - parseFloat(s.bottom) - height;
    box = { left, right: left + width, top, bottom: top + height };
  }
  return { visible, box, background, color: s.color, focused: e.matches(':focus-visible'),
    borders: ['Top', 'Right', 'Bottom', 'Left'].map(side =>
      [s[`border${side}Style`], parseFloat(s[`border${side}Width`]), s[`border${side}Color`]]),
    outline: [s.outlineStyle, parseFloat(s.outlineWidth), s.outlineColor, parseFloat(s.outlineOffset)],
    decoration: s.textDecorationLine, content: s.content, transform: s.transform,
    checked: e.getAttribute('aria-checked'), expanded: e.getAttribute('aria-expanded'),
    selected: e.getAttribute('aria-selected'), forced: s.forcedColorAdjust };
}
const rgb = color => color.match(/[\d.]+/g).slice(0, 3).map(Number);
function contrast(a, b) {
  const luminance = channels => channels.map(v => v / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
  const alpha = Number(a.match(/[\d.]+/g)[3] ?? 1), backdrop = rgb(b);
  const foreground = rgb(a).map((v, i) => v * alpha + backdrop[i] * (1 - alpha));
  const [lo, hi] = [luminance(foreground), luminance(backdrop)].sort((a, b) => a - b);
  return (hi + .05) / (lo + .05);
}
function boundary(info, label, sides = [0, 1, 2, 3]) {
  assert.ok(info?.visible, `${label}: present and painted`);
  assert.equal(info.forced, 'auto', `${label}: uses the user's palette`);
  for (const side of sides) {
    const [style, width, color] = info.borders[side];
    assert.ok(!['none', 'hidden'].includes(style) && width >= 1, `${label}: persistent border ${side}`);
    assert.ok(contrast(color, info.background) >= 3, `${label}: contrasting border ${side}`);
  }
}
function focus(info, label) {
  assert.ok(info?.visible && info.focused, `${label}: keyboard focus is visible`);
  const [style, width, color, offset] = info.outline;
  assert.equal(style, 'dashed', `${label}: focus is distinct from solid state markers`);
  assert.ok(width >= 3 && offset >= 0, `${label}: external focus outline`);
  assert.ok(contrast(color, info.background) >= 3, `${label}: contrasting focus`);
}
// Disable only the new media rules to obtain the unchanged normal-render control.
function forcedRules(disable) {
  if (disable) {
    window.savedForcedRules = [];
    for (const sheet of document.styleSheets) {
      for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
        const rule = sheet.cssRules[i];
        if (rule.conditionText === '(forced-colors: active)') {
          savedForcedRules.push([sheet, i, rule.cssText]); sheet.deleteRule(i);
        }
      }
    }
  } else {
    for (const [sheet, i, text] of savedForcedRules.reverse()) sheet.insertRule(text, i);
  }
}
function setup(failDrawing = false) {
  window.originalContext = HTMLCanvasElement.prototype.getContext;
  if (failDrawing) HTMLCanvasElement.prototype.getContext = () => null;
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(window, name, { get() { throw Error(`Unexpected storage: ${name}`); } });
  }
  Object.defineProperty(document, 'cookie', {
    get() { throw Error('Unexpected cookie read'); }, set() { throw Error('Unexpected cookie write'); },
  });
}

test('forced colors preserve boundaries, state, keyboard focus and the normal offline rendering', { timeout: 180000 }, async t => {
  const cwd = process.cwd(), temporary = await mkdtemp(join(tmpdir(), 'foundry-forced-colors-'));
  let page;
  try {
    await symlink(resolve('web'), join(temporary, 'web'), 'dir');
    process.chdir(temporary);
    page = await browser();
    let scripting = true;
    const load = async options => { scripting = options?.js !== false; await page.load(options); };
    const abort = () => { void page.close().catch(() => {}); };
    t.signal.addEventListener('abort', abort, { once: true });
    t.after(() => t.signal.removeEventListener('abort', abort));
    const run = (fn, ...args) => page.evaluate(call(fn, ...args));
    const read = (selector, pseudo) => run(inspect, selector, pseudo);
    const media = (active, palette = 'light', motion = 'reduce') => page.command('Emulation.setEmulatedMedia', {
      features: [{ name: 'forced-colors', value: active ? 'active' : 'none' },
        { name: 'prefers-color-scheme', value: palette }, { name: 'prefers-reduced-motion', value: motion }],
    });
    const settle = () => scripting
      ? run(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      : run(() => document.body.getBoundingClientRect().height);
    const tabTo = async selector => {
      for (let i = 0; i < 45; i++) {
        await page.key('Tab');
        if (await run(selector => document.activeElement.matches(selector), selector)) return;
      }
      assert.fail(`Keyboard cannot reach ${selector}`);
    };
    const center = async selector => {
      await run(selector => document.querySelector(selector)?.scrollIntoView({ block: 'center' }), selector);
      await settle();
    };
    const fits = async selector => {
      const result = await run(selector => {
        const e = document.querySelector(selector), r = e.getBoundingClientRect(), s = getComputedStyle(e);
        const gap = e.matches(':focus-visible') ? parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset) : 0;
        const box = { left: r.left - gap, right: r.right + gap, top: r.top - gap, bottom: r.bottom + gap };
        const clipped = [], overlaps = [];
        for (let p = e.parentElement; p; p = p.parentElement) {
          const style = getComputedStyle(p), b = p.getBoundingClientRect();
          const margin = parseFloat(style.overflowClipMargin) || 0;
          if ((style.overflowX !== 'visible' && (box.left < b.left - margin || box.right > b.right + margin)) ||
            (style.overflowY !== 'visible' && (box.top < b.top - margin || box.bottom > b.bottom + margin))) clipped.push(p.tagName);
        }
        if (gap && e.closest('.choices')) {
          const offset = parseFloat(s.outlineOffset);
          const strips = [
            { left: box.left, right: box.right, top: box.top, bottom: r.top - offset },
            { left: box.left, right: box.right, top: r.bottom + offset, bottom: box.bottom },
            { left: box.left, right: r.left - offset, top: box.top, bottom: box.bottom },
            { left: r.right + offset, right: box.right, top: box.top, bottom: box.bottom },
          ];
          const walker = document.createTreeWalker(e.closest('.choices'), NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const node = walker.currentNode;
            if (!node.textContent.trim() || !node.parentElement.getClientRects().length) continue;
            const range = document.createRange(); range.selectNodeContents(node);
            if ([...range.getClientRects()].some(a => strips.some(b =>
              a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top))) overlaps.push(node.textContent);
          }
        }
        return { clipped, overlaps, inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
          overflow: document.documentElement.scrollWidth > innerWidth,
          hit: e.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)) };
      }, selector);
      assert.deepEqual(result, { clipped: [], overlaps: [], inside: true, overflow: false, hit: true }, selector);
    };
    // Inspect actual screenshot pixels along straight border/outline segments. A computed
    // border alone can pass while clipped, covered, transparent or identical to its backdrop.
    const painted = async (info, outline = false, sides = [0, 1, 2, 3]) => {
      const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
      const counts = await run(async (data, info, outline, sides) => {
        const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const context = (window.originalContext || HTMLCanvasElement.prototype.getContext).call(canvas, '2d');
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const luminance = channels => channels.map(v => v / 255)
          .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
          .reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
        const backdrop = luminance(info.background.match(/[\d.]+/g).slice(0, 3).map(Number));
        const b = { ...info.box }, offset = outline ? info.outline[3] + info.outline[1] / 2 : -.5;
        b.left -= offset; b.right += offset; b.top -= offset; b.bottom += offset;
        return sides.map(side => {
          const color = (outline ? info.outline[2] : info.borders[side][2]).match(/[\d.]+/g).slice(0, 3).map(Number);
          let matched = 0, samples = 0;
          for (let fraction = outline ? .25 : .45; fraction < (outline ? .75 : .55); fraction += .005) {
            const x = side % 2 ? (side === 1 ? b.right : b.left) : b.left + (b.right - b.left) * fraction;
            const y = side % 2 ? b.top + (b.bottom - b.top) * fraction : (side === 0 ? b.top : b.bottom);
            for (let d = -1; d <= 1; d++) {
              const px = Math.floor(x + (side % 2 ? d : 0)), py = Math.floor(y + (side % 2 ? 0 : d));
              if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) continue;
              const i = (py * canvas.width + px) * 4;
              samples++;
              const ink = luminance([...pixels.slice(i, i + 3)]);
              const ratio = (Math.max(ink, backdrop) + .05) / (Math.min(ink, backdrop) + .05);
              // Fractional one-pixel curves can split their ink between adjacent pixels.
              if (ratio >= 3 && color.every((v, channel) => Math.abs(v - pixels[i + channel]) <= 130)) matched++;
            }
          }
          return matched / samples;
        });
      }, data, info, outline, sides);
      for (const count of counts) assert.ok(count > .12, `Visible ${outline ? 'focus' : 'border'} pixels: ${counts}; ${JSON.stringify(info)}`);
    };
    const control = async (selector, pixels = false) => {
      await center(selector);
      const info = await read(selector); boundary(info, selector); await fits(selector);
      if (pixels) await painted(info);
      return info;
    };
    const focused = async (selector, pixels = false) => {
      await tabTo(selector); await center(selector);
      const info = await read(selector); focus(info, selector); await fits(selector);
      if (pixels) await painted(info, true);
    };
    const selectedTab = async (selector, pixels = false) => {
      const info = await read(selector, '::after');
      assert.equal(info?.selected, 'true'); boundary(info, `${selector} state`, [2]);
      const { box } = await read(selector);
      assert.ok(info.box.left >= box.left && info.box.right <= box.right &&
        info.box.top >= box.top && info.box.bottom <= box.bottom, 'selection marker stays inside its tab');
      if (pixels) await painted(info, false, [2]);
    };
    const expandedChoice = async selector => {
      const info = await read(selector), sign = await read(`${selector} .choice-sign`, '::after');
      assert.equal(info?.expanded, 'true'); assert.equal(info.decoration, 'underline');
      assert.equal(sign?.visible, true); assert.equal(sign.content, '"−"');
      for (const other of choices.filter(s => s !== selector)) {
        const sign = await read(`${other} .choice-sign`, '::after');
        assert.equal(sign?.visible, true); assert.equal(sign.content, '"+"');
        assert.equal((await read(other)).decoration, 'none');
      }
    };
    const switchStates = async (pixels = false) => {
      const positions = [];
      for (let state = 0; state < 2; state++) {
        const info = await read('.theme-switch');
        const track = await read('.theme-switch', '::before'), thumb = await read('.theme-switch i');
        boundary(track, 'switch track'); boundary(thumb, 'switch thumb');
        if (pixels) { await painted(track); await painted(thumb); }
        positions.push([info.checked, thumb.box.left]);
        await page.key(' ');
      }
      assert.notEqual(positions[0][0], positions[1][0]);
      assert.ok(Math.abs(positions[0][1] - positions[1][1]) >= 10, 'state is visible through thumb position');
    };
    const text = async () => (await run(rendered, stable)).map(([selector, label]) => [selector, label]);

    await t.test('normal rendering matches the unchanged rules before and after palette changes', async () => {
      for (const width of [320, 1440]) {
        await page.viewport(width); await media(false);
        await load({ prefix: '/nested/', setup: call(setup, true) });
        await run(forcedRules, true);
        const baseline = await run(rendered, stable);
        assert.ok(baseline.every(([selector, label]) => label || selector === '.theme-switch'));
        assert.ok(baseline.every(([, label]) => label !== null));
        const first = await page.command('Page.captureScreenshot', { format: 'png' });
        await run(forcedRules, false); await settle();
        assert.deepEqual(await run(rendered, stable), baseline);
        assert.equal((await page.command('Page.captureScreenshot', { format: 'png' })).data, first.data);
        await media(true); await settle();
        await media(false); await settle();
        assert.deepEqual(await run(rendered, stable), baseline);
        assert.equal((await page.command('Page.captureScreenshot', { format: 'png' })).data, first.data);
        await tabTo('.actions a[href="#demo"]');
        assert.equal((await read('.actions a[href="#demo"]')).outline[0], 'solid');
      }
    });

    await t.test('first frame, palettes, keyboard states and responsive near misses', async () => {
      for (const palette of ['light', 'dark']) {
        for (const width of [320, 569, 570, 759, 760, 761, 1440]) {
          const pixels = width === 320 || width === 1440;
          await page.viewport(width); await media(false);
          await load({ prefix: '/nested/', js: false });
          const baseline = await text();
          await media(true, palette);
          const source = call(setup, pixels) + `;document.addEventListener('DOMContentLoaded', () => {
            requestAnimationFrame(() => { window.firstControls = ${JSON.stringify([...actions, ...choices, ...tabs])}
              .map(selector => [selector, (${inspect.toString()})(selector)]);
              window.firstSwitch = [(${inspect.toString()})('.theme-switch', '::before'),
                (${inspect.toString()})('.theme-switch i')];
              window.firstMenu = (${inspect.toString()})('.menu');
            });
          }, {once:true});`;
          await load({ prefix: '/nested/', setup: source });
          await page.wait('!!window.firstControls');
          for (const [selector, info] of await run(() => firstControls)) boundary(info, `first frame ${selector}`);
          for (const info of await run(() => firstSwitch)) boundary(info, 'first frame switch');
          if (width <= 760) boundary(await run(() => firstMenu), 'first frame menu');
          assert.deepEqual(await text(), baseline, 'rendered labels survive palette substitution');
          const paletteBackground = (await read('#f0')).background;
          assert.equal(paletteBackground, palette === 'light' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
          if (pixels) assert.equal(await run(() => document.querySelector('.mist').classList.contains('fallback')), true);
          for (const selector of actions) { await control(selector, pixels); await focused(selector, pixels); }
          if (width <= 760) {
            await control('.menu', pixels); await focused('.menu', pixels);
            await page.key('Enter');
            const open = await read('.menu');
            assert.equal(open.expanded, 'true'); assert.equal(open.borders[0][0], 'double');
            assert.equal(await run(() => document.querySelector('#links').hidden), false);
            await page.key('Tab'); focus(await read('#links a'), 'menu link');
            await page.key('Escape'); focus(await read('.menu'), 'returned menu focus');
            assert.equal(await run(() => document.querySelector('#links').hidden), true);
          } else assert.equal((await read('.menu')).visible, false);
          await focused('.theme-switch', pixels);
          await switchStates(pixels);
          for (const selector of choices) {
            await control(selector, pixels); await focused(selector, pixels); await page.key('Enter');
            await expandedChoice(selector);
            assert.equal((await read(`${selector} .icon`)).color, (await read(selector)).color);
          }
          await control('#hold', pixels); await focused('#hold', pixels);
          await page.key('Enter');
          assert.equal(await run(() => document.querySelector('#qstate').innerText), 'Prêt');
          await page.key(' ');
          assert.equal(await run(() => document.querySelector('#qstate').innerText), 'En attente');
          await focused('#shots-tab', pixels);
          for (const selector of tabs) await control(selector, pixels);
          await selectedTab('#shots-tab', pixels);
          for (const [key, selector] of [['ArrowRight', '#checks-tab'], ['End', '#review-tab'],
            ['ArrowRight', '#shots-tab'], ['ArrowLeft', '#review-tab'], ['Home', '#shots-tab']]) {
            await page.key(key); await center(selector);
            focus(await read(selector), selector); await selectedTab(selector, pixels);
            await page.key('Tab');
            const panel = await run(() => '#' + document.activeElement.id);
            focus(await read(panel), panel); await fits(panel);
            await page.key('Tab', 'Tab', 8);
          }
          // Moving focus alone does not move selection or erase the state indicator.
          await run(() => document.querySelector('#checks-tab').focus());
          focus(await read('#checks-tab'), 'unselected focused tab'); await selectedTab('#shots-tab');
          assert.equal((await read('#checks-tab', '::after')).visible, false);
          await run(() => document.activeElement.blur()); await selectedTab('#shots-tab');
        }
      }
    });

    await t.test('without JavaScript and with ordinary motion, controls retain boundaries', async () => {
      for (const width of [320, 1440]) {
        await page.viewport(width); await media(true, 'light', 'no-preference');
        for (const js of [false, true]) {
          await load({ prefix: '/nested/', js, setup: call(setup, true) });
          for (const selector of [...actions, ...choices, ...tabs]) await control(selector);
          await focused('.theme-switch');
          boundary(await read('.theme-switch', '::before'), 'switch without drawing');
          boundary(await read('.theme-switch i'), 'thumb without drawing');
          if (!js) {
            assert.equal((await read('.menu')).visible, false);
            assert.equal((await read('#links a')).visible, true);
          }
        }
      }
    });

    await t.test('independent fixtures reject missing, hidden, invisible and color-only cues', async () => {
      await page.viewport(320); await media(true);
      await load({ setup: call(setup, true) });
      const fixture = async (css, verify, rejected = true) => {
        await verify();
        await run(css => {
          window.fixtureStyle = document.createElement('style'); fixtureStyle.textContent = css;
          document.head.append(fixtureStyle);
        }, css);
        try {
          if (rejected) await assert.rejects(verify, { code: 'ERR_ASSERTION' }, css);
          else await verify();
        }
        finally { await run(() => fixtureStyle.remove()); }
        await verify();
      };
      for (const selector of [...actions, '.menu', ...choices, ...tabs]) {
        const verify = async () => boundary(await read(selector), selector);
        for (const rule of ['display:none', 'visibility:hidden', 'opacity:0', 'border:0', 'border-color:Canvas']) {
          await fixture(`${selector} {${rule} !important}`, verify);
        }
        // Chromium restores transparent borders in forced colors, a valid near miss.
        await fixture(`${selector} {border-color:transparent !important}`, verify, false);
        await verify();
        await run(selector => { window.removedControl = document.querySelector(selector); removedControl.replaceWith(window.controlPlaceholder = document.createComment('fixture')); }, selector);
        try { await assert.rejects(verify, { code: 'ERR_ASSERTION' }); }
        finally { await run(() => controlPlaceholder.replaceWith(removedControl)); }
      }
      await focused('#f0');
      for (const rule of ['outline:none', 'outline-color:Canvas', 'outline-style:solid', 'outline-offset:-10px']) {
        await fixture(`#f0:focus-visible {${rule} !important}`, async () => focus(await read('#f0'), 'feature focus'));
      }
      await fixture('.feature h3 {overflow:hidden}', () => fits('#f0'));
      await fixture('#f0 {width:200vw}', () => fits('#f0'));
      await fixture('#f0:focus-visible {outline-offset:6px !important}', () => fits('#f0'));
      for (const rule of ['.choice-sign {display:none}', '.choice-sign:after {content:"+" !important}',
        '#f0 {text-decoration:none !important; color:Highlight}']) {
        await fixture(rule, () => expandedChoice('#f0'));
      }
      await focused('.theme-switch');
      for (const rule of ['.theme-switch:before {display:none}', '.theme-switch i {visibility:hidden}',
        '.theme-switch i {border-color:Canvas !important}', '.theme-switch i {transform:none !important}']) {
        await fixture(rule, () => switchStates());
      }
      await center('#shots-tab');
      for (const rule of ['display:none', 'border:0', 'border-color:Canvas', 'background:Highlight; border:0']) {
        await fixture(`#shots-tab:after {${rule} !important}`, () => selectedTab('#shots-tab'));
      }
      // Same-color screenshot control: restoring the border must restore painted pixels.
      await center('.actions a.pale');
      const good = await read('.actions a.pale');
      await fixture('.actions a.pale {border-color:Canvas !important}', () => painted(good));
      await media(false); await settle();
      const normal = await run(rendered, stable);
      await fixture('.actions a.pale {transform:translateX(1px)}', async () =>
        assert.deepEqual(await run(rendered, stable), normal));
      assert.deepEqual(page.external, []);
      assert.deepEqual(page.errors, []);
      assert.ok(page.resources.includes('/nested/page.css'));
      assert.ok(page.resources.includes('/nested/fonts/geist.woff2'));
    });
  } finally {
    try { await page?.close(); }
    finally { process.chdir(cwd); await rm(temporary, { recursive: true, force: true }); }
  }
});
