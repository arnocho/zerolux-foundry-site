import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { browser } from './browser-helper.mjs';

const headings = [
  ['.hero h1', 'Vous écrivez le ticket. Foundry livre le code.'],
  ['#demo h2', 'Du ticket à l’écran.'],
  ['#fonctionnalites h2', 'Gardez la main sur votre backlog.'],
  ['#integrations h2', 'Bientôt dans vos outils.'],
  ['.outro h2', 'Un ticket en tête ?'],
];
const controls = [
  ['header .brand', 'zerolux-foundry', '#top'],
  ['#links a:nth-of-type(1)', 'Démo', '#demo'],
  ['#links a:nth-of-type(2)', 'Fonctionnalités', '#fonctionnalites'],
  ['#links a:nth-of-type(3)', 'Intégrations', '#integrations'],
  ['.actions a:nth-of-type(1)', 'Essayer la console', './console/'],
  ['.actions a:nth-of-type(2)', 'Voir la démo', '#demo'],
  ['header .repo', 'GitHub', 'https://github.com/arnocho/zerolux-foundry'],
  ['.outro a', 'Explorer Foundry sur GitHub', 'https://github.com/arnocho/zerolux-foundry'],
];
const selectors = ['header', '.menu', ...headings.map(([s]) => s), ...controls.map(([s]) => s), 'footer'];

// Measure stable public headings and controls, not scaffolding or total child counts.
function layout(selectors) {
  return selectors.map(selector => {
    const nodes = document.querySelectorAll(selector);
    if (nodes.length !== 1) return [selector, null];
    const e = nodes[0], r = e.getBoundingClientRect(), s = getComputedStyle(e);
    // Hidden mobile controls have no document coordinates; scrolling is not a layout shift.
    if (!e.getClientRects().length) return [selector, 'hidden', s.fontSize];
    return [selector, r.x + scrollX, r.y + scrollY, r.width, r.height, s.fontSize];
  });
}
function content(headings, controls) {
  const text = e => {
    if (!e) return null;
    const copy = e.cloneNode(true);
    copy.querySelectorAll('br').forEach(br => br.replaceWith(' '));
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };
  return {
    headings: headings.map(([selector]) => [selector, text(document.querySelector(selector))]),
    controls: controls.map(([selector]) => {
      const e = document.querySelector(selector);
      return [selector, text(e), e?.getAttribute('href')];
    }),
  };
}
function skipBox() {
  const e = document.querySelector('.skip-link');
  if (!e) return null;
  const r = e.getBoundingClientRect(), s = getComputedStyle(e);
  const margin = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
  return {
    active: document.activeElement === e,
    hidden: s.visibility === 'hidden' || s.display === 'none' || s.opacity === '0' || r.bottom <= 0,
    inside: r.left - margin >= 0 && r.top - margin >= 0 &&
      r.right + margin <= document.documentElement.clientWidth && r.bottom + margin <= innerHeight,
    hit: e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)),
  };
}

test('skip navigation boundaries and independent regression controls', { timeout: 120000 }, async t => {
  const cwd = process.cwd(), temporary = await mkdtemp(join(tmpdir(), 'foundry-skip-regression-'));
  let page;
  t.after(async () => {
    try { await page?.close(); }
    finally { process.chdir(cwd); await rm(temporary, { recursive: true, force: true }); }
  });
  await symlink(resolve('web'), join(temporary, 'web'), 'dir');
  process.chdir(temporary);
  page = await browser();
  const run = (fn, ...args) => page.evaluate(`(${fn.toString()})(...${JSON.stringify(args)})`);
  const stable = async () => assert.deepEqual(await run(content, headings, controls), { headings, controls });
  const measure = async () => {
    // Measure the placed controls. Their entrance uses deliberate translations.
    await page.wait('!document.documentElement.classList.contains("priming")');
    await run(() => document.querySelector('.construction')?.getAnimations({subtree:true}).forEach(a => a.finish()));
    await page.wait('!document.querySelector(".construction")');
    return run(layout, selectors);
  };
  const css = value => run(value => {
    window.regressionStyle = document.createElement('style');
    regressionStyle.textContent = value; document.head.append(regressionStyle);
  }, value);

  await t.test('stable controls accept original semantics and added content, but reject nearby wrong labels', async () => {
    await page.viewport(320); await page.load(); await stable();
    await run(() => {
      const section = document.createElement('section');
      section.innerHTML = '<h2>Contenu futur</h2><a href="#top">Autre action</a>';
      document.querySelector('main').append(section);
      document.querySelector('.hero h1').innerHTML = '<span> Vous écrivez le ticket. </span> Foundry livre le code. ';
    });
    await stable();
    for (const [selector] of [...headings, ...controls]) {
      for (const mutation of ['missing', 'near miss']) {
        await page.load(); await stable();
        await run((selector, mutation) => {
          const e = document.querySelector(selector);
          if (mutation === 'missing') e.remove();
          else e.textContent = e.textContent.trim().slice(0, -1);
        }, selector, mutation);
        await assert.rejects(stable, { code: 'ERR_ASSERTION' }, `${selector}: ${mutation}`);
      }
    }
    await page.load(); await stable();
  });

  await t.test('first frames and repeated native activation at viewport and mobile-menu boundaries', async () => {
    for (const width of [319, 320, 321, 759, 760, 761, 1439, 1440, 1441]) {
      for (const js of [true, false]) {
        await page.viewport(width, width <= 321 ? 225 : 900);
        const setup = `document.addEventListener('DOMContentLoaded', () => {
          requestAnimationFrame(() => { window.skipFirstFrame = (${skipBox.toString()})(); });
        }, {once: true});`;
        await page.load({ js, prefix: '/nested/', setup });
        await stable();
        if (js) {
          await page.wait('!!window.skipFirstFrame');
          assert.equal(await run(() => skipFirstFrame.hidden), true);
        }
        assert.equal((await run(skipBox))?.hidden, true);
        const before = await measure();
        const location = await run(() => [window.location.pathname, window.location.search]);
        for (let activation = 0; activation < 2; activation++) {
          if (activation === 0) await page.key('Tab');
          else {
            // Return from farther down the page with the same fragment already set.
            await run(() => { document.querySelector('footer a').focus(); document.querySelector('header .brand').focus(); });
            await page.key('Tab', 'Tab', 8);
          }
          assert.deepEqual(await run(skipBox), { active: true, hidden: false, inside: true, hit: true });
          assert.deepEqual(await measure(), before, 'focus preserves positions, dimensions and type sizes');
          await page.key('Enter');
          assert.equal(await run(() => document.activeElement === document.querySelector('main')), true);
          assert.deepEqual(await run(() => [window.location.pathname, window.location.search]), location);
          assert.equal(await run(() => window.location.hash), '#contenu');
          assert.equal((await run(skipBox)).hidden, true);
          assert.equal(await run(() => getComputedStyle(document.querySelector('.hero h1')).textDecorationLine), 'underline');
          await page.key('Tab');
          assert.equal(await run(() => document.activeElement === document.querySelector('.actions a')), true);
          assert.equal(await run(() => getComputedStyle(document.querySelector('.hero h1')).textDecorationLine), 'none');
          assert.deepEqual(await measure(), before, 'activation preserves document geometry');
        }
      }
    }
  });

  await t.test('layout checks reject displacement, resizing and typography changes independently', async () => {
    for (const width of [320, 1440]) {
      await page.viewport(width); await page.load(); await stable();
      const before = await measure();
      const unchanged = async () => assert.deepEqual(await measure(), before);
      await page.key('Tab'); await unchanged();
      // Each fixture changes only layout; semantics and the active skip link remain valid.
      for (const rule of [
        '.skip-link:focus {position:relative; display:block}',
        'header {transform:translateX(1px)}',
        '.hero h1 {transform:translateY(1px)}',
        '.actions a:first-child {padding-inline:25px}',
        '.hero h1 {font-size:51px}',
        '.outro {padding-top:101px}',
      ]) {
        await unchanged(); await css(rule); await stable();
        assert.equal((await run(skipBox)).active, true);
        await assert.rejects(unchanged, { code: 'ERR_ASSERTION' }, rule);
        await run(() => regressionStyle.remove()); await unchanged();
      }
    }
  });

  await t.test('warnings follow each accessible link through naming and description precedence', async () => {
    const warning = /ouvre un nouvel onglet/i;
    const links = controls.filter(([s]) => ['header .repo', '.outro a'].includes(s));
    async function announcement(selector, label) {
      const { root } = await page.command('DOM.getDocument');
      const { nodeId } = await page.command('DOM.querySelector', { nodeId: root.nodeId, selector });
      const { node } = await page.command('DOM.describeNode', { nodeId });
      const { nodes } = await page.command('Accessibility.getFullAXTree');
      const ax = nodes.find(n => n.backendDOMNodeId === node.backendNodeId && !n.ignored);
      assert.equal(ax?.role?.value, 'link');
      assert.ok(ax.name.value.startsWith(label));
      assert.match(`${ax.name.value} ${ax.description?.value ?? ''}`, warning);
    }
    for (const [selector, label] of links) {
      await page.load(); await stable(); await announcement(selector, label);
      // A linked description is a valid alternative to an augmented accessible name.
      await run(selector => {
        const link = document.querySelector(selector), note = document.createElement('span');
        note.id = 'tab-warning'; note.hidden = true; note.textContent = 'ouvre un nouvel onglet';
        document.body.append(note);
        link.removeAttribute('aria-label'); link.setAttribute('aria-describedby', note.id);
      }, selector);
      await stable(); await announcement(selector, label);
      for (const mutation of ['dangling description', 'unrelated description', 'name overridden', 'warning on other link']) {
        await announcement(selector, label);
        const saved = await run(() => document.body.innerHTML);
        await run((selector, mutation) => {
          const link = document.querySelector(selector), note = document.querySelector('#tab-warning');
          const other = document.querySelector(selector === 'header .repo' ? '.outro a' : 'header .repo');
          const unrelated = document.createElement('span');
          unrelated.id = 'unrelated-label'; unrelated.textContent = link.textContent.trim();
          document.body.append(unrelated);
          if (mutation === 'dangling description') note.removeAttribute('id');
          if (mutation === 'unrelated description') link.setAttribute('aria-describedby', unrelated.id);
          if (mutation === 'name overridden') {
            link.removeAttribute('aria-describedby');
            link.setAttribute('aria-label', link.textContent.trim() + ' (ouvre un nouvel onglet)');
            link.setAttribute('aria-labelledby', unrelated.id);
          }
          if (mutation === 'warning on other link') {
            link.removeAttribute('aria-describedby'); other.setAttribute('aria-describedby', note.id);
          }
        }, selector, mutation);
        await stable();
        await assert.rejects(() => announcement(selector, label), { code: 'ERR_ASSERTION' }, mutation);
        await run(saved => { document.body.innerHTML = saved; }, saved);
      }
      await announcement(selector, label);
    }
  });
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});
