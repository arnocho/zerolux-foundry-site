import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { browser } from './browser-helper.mjs';

const repository = 'https://github.com/arnocho/zerolux-foundry';
const labels = ['GitHub', 'Explorer Foundry sur GitHub'];
const contrast = (a, b) => {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3)
    .map(Number).map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
};

// Also used before the first rendered frame, without relying on app initialization.
function skipState() {
  const link = document.querySelector('.skip-link');
  if (!link) return null;
  const r = link.getBoundingClientRect(), s = getComputedStyle(link);
  const range = document.createRange(); range.selectNodeContents(link);
  const text = [...range.getClientRects()];
  const margin = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
  const ring = parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth) / 2;
  const points = [r.left + 5, (r.left + r.right) / 2, r.right - 5]
    .flatMap(x => [r.top + 5, (r.top + r.bottom) / 2, r.bottom - 5].map(y => [x, y]));
  return {
    focused: document.activeElement === link, color: s.color, background: s.backgroundColor,
    opacity: s.opacity, outline: s.outlineStyle, outlineWidth: parseFloat(s.outlineWidth),
    outlineColor: s.outlineColor, position: s.position,
    ringPoints: [[r.left - ring, (r.top + r.bottom) / 2], [r.right + ring, (r.top + r.bottom) / 2],
      [(r.left + r.right) / 2, r.top - ring], [(r.left + r.right) / 2, r.bottom + ring]],
    hidden: s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0' ||
      r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth,
    inside: r.left - margin >= 0 && r.top - margin >= 0 &&
      r.right + margin <= document.documentElement.clientWidth && r.bottom + margin <= innerHeight,
    textInside: text.length > 0 && text.every(t => t.left >= r.left && t.right <= r.right &&
      t.top >= r.top && t.bottom <= r.bottom),
    uncovered: points.every(([x, y]) => link.contains(document.elementFromPoint(x, y))),
    unclipped: [link, document.body, document.documentElement].every(e => {
      const style = getComputedStyle(e), box = e.getBoundingClientRect();
      return style.clipPath === 'none' &&
        (style.overflowX === 'visible' || r.left >= box.left && r.right <= box.right) &&
        (style.overflowY === 'visible' || r.top >= box.top && r.bottom <= box.bottom);
    }),
    overflow: document.documentElement.scrollWidth > innerWidth,
  };
}
function geometry() {
  return [...document.querySelectorAll('header, header a, .menu, h1, .intro p, .actions a, .tools, main h2, footer')]
    .map(e => { const r = e.getBoundingClientRect(); return [r.x + scrollX, r.y + scrollY, r.width, r.height]; });
}
function nativeTarget() {
  const links = [...document.querySelectorAll('a')].filter(e => e.textContent.trim() === 'Aller au contenu');
  const link = links[0], href = link?.getAttribute('href');
  const targets = href?.startsWith('#') && href.length > 1
    ? [...document.querySelectorAll('[id]')].filter(e => e.id === href.slice(1)) : [];
  const main = document.querySelector('main');
  return {
    count: links.length, anchor: link?.tagName, href, mainCount: document.querySelectorAll('main').length,
    targetCount: targets.length, mainTarget: !!main && targets[0] === main,
    tabIndex: main?.getAttribute('tabindex'),
    beforeHeader: !!(link?.compareDocumentPosition(document.querySelector('header')) & Node.DOCUMENT_POSITION_FOLLOWING),
  };
}

test('native skip navigation and accessible GitHub announcements', { timeout: 120000 }, async t => {
  // The existing driver resolves its profile and web root from cwd. Keep its artifacts outside the checkout.
  const cwd = process.cwd(), temporary = await mkdtemp(join(tmpdir(), 'foundry-access-'));
  let page;
  t.after(async () => {
    try { await page?.close(); }
    finally { process.chdir(cwd); await rm(temporary, { recursive: true, force: true }); }
  });
  await symlink(resolve('web'), join(temporary, 'web'), 'dir');
  process.chdir(temporary);
  page = await browser();
  const run = (fn, ...args) => page.evaluate(`(${fn.toString()})(...${JSON.stringify(args)})`);
  await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const screenshot = async () => {
    const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  };
  const target = async () => {
    const state = await run(nativeTarget);
    assert.equal(state.count, 1, 'one skip link');
    assert.equal(state.anchor, 'A');
    assert.equal(state.mainCount, 1);
    assert.equal(state.targetCount, 1, 'unique fragment destination');
    assert.equal(state.mainTarget, true, 'fragment resolves to main');
    assert.equal(state.tabIndex, '-1', 'main accepts focus without joining Tab order');
    assert.equal(state.beforeHeader, true);
  };
  const hidden = async () => assert.equal((await run(skipState))?.hidden, true, 'skip link hidden without focus');
  const visible = async () => {
    const state = await run(skipState);
    assert.equal(state?.focused, true, 'first Tab focuses skip link');
    for (const key of ['inside', 'textInside', 'uncovered', 'unclipped']) assert.equal(state[key], true, key);
    assert.equal(state.hidden, false);
    assert.equal(state.overflow, false);
    assert.equal(state.opacity, '1');
    assert.ok(['absolute', 'fixed'].includes(state.position), 'link is outside normal flow');
    assert.ok(contrast(state.color, state.background) >= 4.5, 'readable text');
    assert.equal(state.outline, 'solid');
    assert.ok(state.outlineWidth >= 2);
    assert.ok(contrast(state.outlineColor, 'rgb(255, 255, 255)') >= 3, 'visible outline');
    const png = await screenshot();
    const pixels = await run(async (data, points) => {
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); image.close();
      return points.map(([x, y]) => [...context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data]);
    }, png.toString('base64'), state.ringPoints);
    const expected = [...state.outlineColor.match(/[\d.]+/g).slice(0, 3).map(Number), 255];
    for (const pixel of pixels) assert.deepEqual(pixel, expected, 'outline actually painted and uncovered');
  };
  const controls = async () => {
    const state = await run(() => ({
      title: document.querySelector('h1').innerText.replace(/\s+/g, ' '),
      actions: [...document.querySelectorAll('.actions a')].map(e => [e.textContent.trim(), e.getAttribute('href')]),
      nav: [...document.querySelectorAll('#links a')].map(e => [e.textContent.trim(), e.getAttribute('href')]),
      github: [...document.querySelectorAll('header .repo, .outro a')].map(e =>
        [e.textContent.trim(), e.href, e.target, e.rel.split(/\s+/).sort()]),
    }));
    assert.equal(state.title, 'Vous écrivez le ticket. Foundry livre le code.');
    assert.deepEqual(state.actions, [['Essayer la console', './console/'], ['Voir la démo', '#demo']]);
    assert.deepEqual(state.nav, [['Démo', '#demo'], ['Fonctionnalités', '#fonctionnalites'], ['Intégrations', '#integrations'], ['Docs', '#docs']]);
    assert.deepEqual(state.github, labels.map(label => [label, repository, '_blank', ['noopener', 'noreferrer']]));
  };
  const announcements = async () => {
    const { nodes } = await page.command('Accessibility.getFullAXTree');
    const { root } = await page.command('DOM.getDocument');
    for (const [index, selector] of ['header .repo', '.outro a'].entries()) {
      const { nodeId } = await page.command('DOM.querySelector', { nodeId: root.nodeId, selector });
      const { node } = await page.command('DOM.describeNode', { nodeId });
      const ax = nodes.find(n => n.backendDOMNodeId === node.backendNodeId && !n.ignored);
      assert.equal(ax?.role?.value, 'link', `${selector}: exposed link`);
      assert.ok(ax.name.value.startsWith(labels[index]), 'visible label retained in accessible name');
      assert.match(`${ax.name.value} ${ax.description?.value ?? ''}`, /ouvre un nouvel onglet/i,
        `${selector}: warning belongs to this accessible link`);
    }
  };
  const enterMain = async () => {
    await page.key('Enter');
    assert.equal(await run(() => document.activeElement === document.querySelector('main')), true, 'real main focus');
    assert.equal(await run(() => location.hash === document.querySelector('.skip-link').getAttribute('href')), true);
    await hidden();
    await page.key('Tab');
    assert.equal(await run(() => document.activeElement === document.querySelector('.actions a')), true, 'next Tab reaches hero action');
  };

  for (const width of [320, 1440]) for (const js of [true, false]) for (const prefix of ['/', '/nested/']) {
    await t.test(`${width}px, scripts ${js}, path ${prefix}: first paint, focus, layout and announcements`, async () => {
      await page.viewport(width);
      const setup = `document.addEventListener('DOMContentLoaded', () => {
        requestAnimationFrame(() => { window.firstSkipFrame = (${skipState.toString()})(); });
      }, {once: true});`;
      await page.load({ js, prefix, setup });
      await controls(); await target(); await announcements(); await hidden();
      if (js) {
        await page.wait('!!window.firstSkipFrame');
        assert.equal(await run(() => firstSkipFrame.hidden), true, 'hidden on the first frame');
      }
      const firstPaint = await screenshot(), before = await run(geometry);
      assert.equal(firstPaint.readUInt32BE(16), width);
      // A control with the accessibility additions removed must render identically.
      await run(() => {
        window.savedSkip = document.querySelector('.skip-link'); savedSkip.remove();
        window.savedLabels = [...document.querySelectorAll('header .repo, .outro a')].map(e => e.getAttribute('aria-label'));
        document.querySelectorAll('header .repo, .outro a').forEach(e => e.removeAttribute('aria-label'));
      });
      await controls();
      assert.deepEqual(await screenshot(), firstPaint, 'unchanged initial appearance');
      assert.deepEqual(await run(geometry), before);
      await run(() => {
        document.body.prepend(savedSkip);
        document.querySelectorAll('header .repo, .outro a').forEach((e, i) => e.setAttribute('aria-label', savedLabels[i]));
      });
      await page.key('Tab'); await visible();
      assert.deepEqual(await run(geometry), before, 'focus does not shift content');
      assert.notDeepEqual(await screenshot(), firstPaint, 'focused link is painted');
      await page.key('Tab'); await hidden();
      assert.equal(await run(() => document.activeElement === document.querySelector('header .brand')), true);
      assert.deepEqual(await run(geometry), before, 'leaving the link does not shift content');
      await page.key('Tab', 'Tab', 8); await visible();
      await enterMain();
      assert.deepEqual(await run(geometry), before, 'activation does not shift content');
      await controls();
    });
  }

  await t.test('independent controls accept original content and reject missing or ambiguous skip destinations', async () => {
    await page.load(); await controls(); await target();
    // Additive content is allowed. Only the requested target and stable controls are constrained.
    await run(() => document.querySelector('main').insertAdjacentHTML('beforeend', '<section><h2>Autre contenu</h2><p>Texte local.</p></section>'));
    await controls(); await target();
    const baseline = await run(() => document.body.innerHTML);
    for (const mutate of [
      () => document.querySelector('.skip-link').remove(),
      () => document.querySelector('.skip-link').after(document.querySelector('.skip-link').cloneNode(true)),
      () => document.querySelector('.skip-link').removeAttribute('href'),
      () => document.querySelector('.skip-link').setAttribute('href', '#missing'),
      () => document.querySelector('.skip-link').setAttribute('href', '#titre'),
      () => document.querySelector('main').removeAttribute('id'),
      () => { const e = document.createElement('div'); e.id = document.querySelector('main').id; document.body.prepend(e); },
      () => { const e = document.createElement('div'); e.id = document.querySelector('main').id; document.body.append(e); },
      () => document.querySelector('main').removeAttribute('tabindex'),
      () => document.querySelector('main').setAttribute('tabindex', '0'),
      () => document.querySelector('header').after(document.querySelector('.skip-link')),
    ]) {
      await target(); await run(mutate);
      await controls(); // The failure cannot come from an unrelated control.
      await assert.rejects(target, { code: 'ERR_ASSERTION' });
      await run(html => { document.body.innerHTML = html; }, baseline);
    }
    await target();
  });

  await t.test('reject scrolling without focus and focus on a nearby action', async () => {
    for (const mutate of [
      () => document.querySelector('main').removeAttribute('tabindex'),
      () => document.querySelector('.skip-link').addEventListener('click', e => {
        e.preventDefault(); location.hash = '#contenu'; document.querySelector('.skip-link').focus();
      }),
      () => document.querySelector('main').addEventListener('focus', () => document.querySelector('.actions a').focus()),
    ]) {
      await page.load(); await page.key('Tab'); await visible(); await enterMain();
      await page.load(); await run(mutate); await page.key('Tab');
      await assert.rejects(enterMain, { code: 'ERR_ASSERTION' });
    }
  });

  await t.test('reject clipped, covered, low-contrast or persistently visible skip links', async () => {
    for (const width of [320, 1440]) {
      await page.viewport(width); await page.load(); await page.key('Tab');
      for (const css of [
        '.skip-link:focus {left:-4px}',
        '.skip-link:focus {top:-4px}',
        '.skip-link:focus {left:calc(100% - 60px)}',
        '.skip-link:focus {width:50px; white-space:nowrap; overflow:hidden}',
        '.skip-link:focus {clip-path:inset(20%)}',
        '.skip-link:focus {z-index:-1}',
        '.skip-link:focus {color:#222; background:#333}',
        '.skip-link:focus {opacity:0.1}',
        '.skip-link:focus {outline:none}',
        '.skip-link:focus {outline-color:#eee}',
        'body::after {content:""; position:absolute; inset:0; z-index:20; background:white; pointer-events:none}',
      ]) {
        await visible();
        await run(css => { window.fixture = document.createElement('style'); fixture.textContent = css; document.head.append(fixture); }, css);
        await assert.rejects(visible, { code: 'ERR_ASSERTION' }, css);
        await run(() => fixture.remove());
      }
      await visible(); await page.key('Tab'); await hidden();
      await run(() => { window.fixture = document.createElement('style'); fixture.textContent = '.skip-link {transform:none}'; document.head.append(fixture); });
      await assert.rejects(hidden, { code: 'ERR_ASSERTION' });
      await run(() => fixture.remove()); await hidden();
    }
  });

  await t.test('each warning must be exposed on its own GitHub link', async () => {
    for (const selector of ['header .repo', '.outro a']) for (const mutation of ['missing', 'near miss', 'hidden', 'wrong name']) {
      await page.load(); await announcements();
      await run((selector, mutation) => {
        const link = document.querySelector(selector);
        document.querySelector('.intro p').append(' ouvre un nouvel onglet');
        if (mutation === 'missing') link.removeAttribute('aria-label');
        if (mutation === 'near miss') link.setAttribute('aria-label', link.textContent + ' (lien externe)');
        if (mutation === 'hidden') link.setAttribute('aria-hidden', 'true');
        if (mutation === 'wrong name') link.setAttribute('aria-label', 'Autre lien (ouvre un nouvel onglet)');
      }, selector, mutation);
      await assert.rejects(announcements, { code: 'ERR_ASSERTION' }, `${selector}: ${mutation}`);
    }
  });

  await t.test('skip focus coexists with mobile disclosure, Escape and anchor navigation', async () => {
    await page.viewport(320); await page.load();
    await run(() => document.querySelector('.menu').focus()); await page.key('Enter'); await page.key('Tab');
    assert.equal(await run(() => document.activeElement === document.querySelector('#links a')), true);
    await page.key('Escape');
    assert.equal(await run(() => document.activeElement === document.querySelector('.menu')), true);
    await page.key('Enter');
    await page.key('Tab', 'Tab', 8); await page.key('Tab', 'Tab', 8);
    await visible();
    assert.equal(await run(() => document.querySelector('.menu').getAttribute('aria-expanded')), 'false');
    await enterMain();
    await run(() => document.querySelector('.menu').focus()); await page.key('Enter');
    await page.key('Tab'); await page.key('Enter');
    assert.equal(await run(() => document.activeElement.id), 'demo');
    assert.equal(await run(() => document.querySelector('.menu').getAttribute('aria-expanded')), 'false');
  });
  assert.deepEqual(page.external, [], 'no external requests');
  assert.deepEqual(page.errors, [], 'no script errors');
});
