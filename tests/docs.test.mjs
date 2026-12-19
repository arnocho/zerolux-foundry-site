import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const repository = 'https://github.com/arnocho/zerolux-foundry';

test('docs: every guide is reachable, readable and usable offline', async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = page.evaluate;
  const ready = `document.readyState === 'complete' && !!document.querySelector('article[data-open]')`;
  const open = async (path = '/docs.html', hash = '', until = ready) => {
    await page.command('Page.navigate', { url: `http://foundry.test${path}?case=${Math.random()}${hash}` });
    await page.wait(until);
    await value('document.fonts.ready.then(() => true)');
  };
  const shown = () => value(`[...document.querySelectorAll('main article')].filter(a => a.getClientRects().length).map(a => a.id)`);
  const outside = () => value(`[...document.querySelectorAll('body *')].filter(e => {
    const r = e.getBoundingClientRect();
    return r.width && !e.closest('.sr, .symbols, .skip-link, .mist, thead') && (r.left < -0.5 || r.right > innerWidth + 0.5);
  }).map(e => e.tagName + '.' + e.className)`);
  await page.command('Page.addScriptToEvaluateOnNewDocument', { source:
    `Object.defineProperty(navigator, 'clipboard', {value: {writeText: async text => {
      if (window.refuse) throw Error('refused'); window.copied = text; }}})` });
  await page.viewport(1440);

  await t.test('the home section, the sidebar and the guides list the same titles', async () => {
    await page.load();
    const read = (root, heading) => value(`[...document.querySelectorAll('${root} > div')].map(group => [
      group.querySelector('${heading}').textContent,
      [...group.querySelectorAll('a')].map(a => [a.textContent, a.hash])])`);
    const listed = await read('.guides-list', 'h3'), links = listed.flatMap(([, group]) => group);
    assert.equal(links.length, 16);
    assert.equal(await value(`[...document.querySelectorAll('#docs a')].every(a => new URL(a.href).pathname === '/docs.html')`), true);
    await open();
    assert.deepEqual(await read('.index', 'h2'), listed);
    assert.deepEqual(await value(`[...document.querySelectorAll('main article')].map(a => [a.querySelector('h1').textContent, '#' + a.id])`), links);
    assert.equal(await value(`[...document.querySelectorAll('main article')].every(a =>
      a.querySelectorAll('h1').length === 1 && a.getAttribute('aria-labelledby') === a.querySelector('h1').id)`), true);
    assert.equal(await value(`(() => { const ids = [...document.querySelectorAll('[id]')].map(e => e.id); return new Set(ids).size === ids.length; })()`), true);
  });

  await t.test('links stay local or lead to the public repository in a new tab', async () => {
    await open('/nested/docs.html');
    assert.deepEqual(await value(`[...document.querySelectorAll('a')].filter(a => {
      const href = a.getAttribute('href');
      if (href.startsWith('#')) return !document.getElementById(href.slice(1));
      if (href.startsWith('./')) return !['./', './en/docs.html'].includes(href);
      return !(href === '${repository}' || href.startsWith('${repository}/blob/main/')) || a.target !== '_blank'
        || !['noopener', 'noreferrer'].every(token => a.relList.contains(token))
        || !/ouvre un nouvel onglet/.test(a.textContent + a.getAttribute('aria-label'));
    }).map(a => a.outerHTML)`), []);
    assert.equal(await value(`new URL(document.querySelector('header .brand').href).pathname`), '/nested/');
    assert.deepEqual([page.external, page.errors], [[], []]);
  });

  await t.test('one guide shows at a time, with its place in the sidebar and its outline', async () => {
    await open();
    assert.deepEqual(await shown(), ['accueil']);
    for (const id of await value(`[...document.querySelectorAll('main article')].map(a => a.id)`)) {
      await value(`document.querySelector('.index a[href="#${id}"]').click()`);
      await page.wait(`document.querySelector('article[data-open]').id === '${id}' && scrollY === 0`);
      assert.deepEqual(await shown(), [id]);
      const state = await value(`({
        current: [...document.querySelectorAll('.index [aria-current="page"]')].map(a => a.hash),
        focus: document.activeElement.id, title: document.title, heading: document.querySelector('#${id} h1').textContent,
        top: document.querySelector('#${id} .crumb').getBoundingClientRect().top,
        outline: [...document.querySelectorAll('.toc a')].map(a => a.hash), hidden: document.querySelector('.toc').hidden,
        titles: [...document.querySelectorAll('#${id} h2[id]')].map(h => '#' + h.id),
      })`);
      assert.deepEqual(state.current, ['#' + id]);
      assert.equal(state.focus, id + '-h');
      assert.equal(state.title, `${state.heading} • Docs Foundry`);
      assert.deepEqual(state.outline, state.titles);
      assert.equal(state.hidden, state.titles.length < 2);
      assert.ok(state.top > 72 && state.top < 140, `${id} starts at ${state.top}px`);
    }
    await value('history.back()');
    await page.wait(`document.querySelector('article[data-open]').id === 'moteur'`);
    await value(`location.hash = '#demarrage-agent'`);
    await page.wait(`document.activeElement.id === 'demarrage-agent' && scrollY > 200`);
    const place = await value('scrollY');
    await value(`document.querySelector('#demarrage-agent').parentElement.querySelector('a').click()`);
    await page.wait(`document.querySelector('article[data-open]').id === 'regler' && scrollY === 0`);
    await value('history.back()');
    await page.wait(`document.querySelector('article[data-open]').id === 'demarrage' && Math.abs(scrollY - ${place}) < 2`);
    await value(`document.querySelector('.index a[href="#moteur"]').click()`);
    await page.wait(`document.querySelector('article[data-open]').id === 'moteur'`);
    await value(`document.querySelector('article[data-open] .turn .next').click()`);
    await page.wait(`document.querySelector('article[data-open]').id === 'sources'`);
    assert.equal(await value(`!!document.querySelector('article[data-open] .turn .next')`), false);
  });

  await t.test('a direct link opens the right title, an unknown one opens the first guide', async () => {
    for (const width of [375, 1440]) {
      await page.viewport(width);
      await open('/docs.html', '#suspendre-arreter');
      assert.deepEqual(await shown(), ['suspendre']);
      const { top, bottom } = await value(`({ top: document.querySelector('#suspendre-arreter').getBoundingClientRect().top,
        bottom: document.querySelector('header').getBoundingClientRect().bottom })`);
      assert.ok(top >= bottom && top < 800, `${width}px: ${top} under ${bottom}`);
      for (const hash of ['#absent', '#%E0%A4%A', '#contenu']) {
        await open('/docs.html', hash);
        assert.deepEqual(await shown(), ['accueil']);
      }
    }
    await open('/docs.html', '#commandes');
    await value(`scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })`);
    await page.wait(`document.querySelector('.toc [aria-current]')?.hash === '#commandes-donnees'`);
  });

  await t.test('search finds guides and titles from the keyboard, with or without accents', async () => {
    const type = async text => {
      await value(`(() => { const q = document.querySelector('#q'); q.focus(); q.value = ${JSON.stringify(text)};
        q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      return value(`[...document.querySelectorAll('.results a')].map(a => a.hash)`);
    };
    await open();
    await value(`dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`);
    assert.equal(await value('document.activeElement.id'), 'q');
    assert.deepEqual(await type('demarrage'), await type('Démarrage'));
    assert.equal((await type('demarrage'))[0], '#demarrage');
    assert.ok((await type('SAUVEG')).includes('#sauvegarder'));
    assert.match(await value(`document.querySelector('.results [role=status]').textContent`), /^\d résultats?$/);
    assert.ok((await type('Cannot bind')).includes('#depanner-attente'));
    assert.ok((await type('l’adresse')).length && (await type("l'adresse")).length);
    assert.deepEqual(await type('zzzz'), []);
    assert.equal(await value(`document.querySelector('.results [role=status]').textContent`), 'Aucun résultat');
    await type('<img src=x onerror=alert(1)>');
    assert.equal(await value(`document.querySelectorAll('.results img').length`), 0);
    await type('suspendre');
    const first = await value(`document.querySelector('.results a').hash`);
    await page.key('ArrowDown');
    assert.equal(await value('document.activeElement.hash'), first);
    await page.key('ArrowUp');
    assert.equal(await value('document.activeElement.id'), 'q');
    await page.key('Enter');
    await page.wait(`location.hash === '${first}' && document.querySelector('.results').hidden`);
    await type('suspendre');
    await page.key('Escape');
    assert.deepEqual(await value(`[document.querySelector('.results').hidden, document.activeElement.id]`), [true, 'q']);
  });

  await t.test('no width cuts a title, a command or a table', async () => {
    await page.load();
    for (const width of [320, 375, 620, 621, 860, 861, 1023, 1440, 1920]) {
      await page.viewport(width);
      assert.deepEqual(await outside(), [], `home at ${width}px`);
    }
    await open();
    for (const width of [320, 375, 620, 621, 860, 861, 1180, 1181, 1440, 1920]) {
      await page.viewport(width);
      for (const id of ['accueil', 'demarrage', 'relire', 'depanner', 'moteur', 'commandes']) {
        await value(`location.hash = '#${id}'`);
        await page.wait(`document.querySelector('article[data-open]').id === '${id}'`);
        assert.deepEqual(await outside(), [], `${id} at ${width}px`);
        assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true, `${id} at ${width}px`);
      }
      const columns = await value(`['.index', 'main', '.toc'].map(s => document.querySelector(s).getClientRects().length)`);
      assert.deepEqual(columns, [width > 860 ? 1 : 0, 1, width > 1180 ? 1 : 0], `${width}px`);
    }
  });

  await t.test('the narrow menu opens, closes and gives the page back', async () => {
    await page.viewport(375);
    await open();
    const menu = () => value(`({ open: document.querySelector('.menu').getAttribute('aria-expanded'),
      visible: document.querySelector('.index').getClientRects().length > 0 })`);
    assert.deepEqual(await menu(), { open: 'false', visible: false });
    await value(`scrollTo({ top: 600, behavior: 'instant' }); document.querySelector('.menu').click()`);
    assert.deepEqual(await menu(), { open: 'true', visible: true });
    assert.deepEqual(await value(`(() => { const index = document.querySelector('.index').getBoundingClientRect();
      const first = document.querySelector('.index a').getBoundingClientRect();
      return [scrollY, index.top >= document.querySelector('header').getBoundingClientRect().bottom - 1, first.top > 0 && first.bottom < innerHeight,
        document.elementFromPoint(first.left + 5, first.top + 5).closest('.index') !== null]; })()`), [600, true, true, true]);
    await page.key('Escape');
    assert.deepEqual(await menu(), { open: 'false', visible: false });
    assert.equal(await value(`document.activeElement.className`), 'menu');
    await value(`document.querySelector('.menu').click(); document.querySelector('.index a[href="#relire"]').click()`);
    await page.wait(`document.querySelector('article[data-open]').id === 'relire'`);
    assert.deepEqual(await menu(), { open: 'false', visible: false });
    await page.viewport(1440);
    await page.wait(`document.querySelector('.menu').hidden && !document.querySelector('.index').hidden`);
  });

  await t.test('copying gives the exact command or the whole guide, and says so', async () => {
    await open('/docs.html', '#demarrage');
    assert.equal(await value(`[...document.querySelectorAll('pre')].every(p => p.querySelectorAll('button').length === 1)`), true);
    const block = `document.querySelector('#demarrage pre')`;
    await value(`${block}.querySelector('button').click()`);
    await page.wait(`${block}.querySelector('button').textContent === 'Copié'`);
    assert.equal(await value('copied'), await value(`${block}.querySelector('code').textContent`));
    assert.match(await value('copied'), /^git clone https:\/\/github\.com\/arnocho\/zerolux-foundry\.git\n/);
    await value(`document.querySelector('#demarrage .page-copy').click()`);
    await page.wait(`document.querySelector('#demarrage .page-copy').textContent === 'Copié'`);
    const text = await value('copied');
    assert.match(text, /^# Démarrage rapide\n\n/);
    assert.match(text, /\n## Connectez GitHub\n/);
    assert.ok(text.includes('```\n' + await value(`${block}.querySelector('code').textContent`) + '\n```'));
    assert.doesNotMatch(text, /Copi|undefined|Précédent/);
    await value(`refuse = true; ${block}.querySelector('button').click()`);
    await page.wait(`${block}.querySelector('button').textContent === 'Copie impossible'`);
    await page.wait(`${block}.querySelector('button').textContent === 'Copier'`);
  });

  await t.test('inline requests are valid JSON for the delivery workflow', async () => {
    const commands = await value(`[...document.querySelectorAll('pre code')].map(e => e.textContent)`);
    const inputs = commands.flatMap(text => [...text.matchAll(/--inputs '([^']*)'/g)].map(m => JSON.parse(m[1])));
    assert.equal(inputs.length, 2);
    for (const input of inputs) assert.ok(input.request.trim());
  });

  await t.test('every guide stays readable without scripts and after a script failure', async () => {
    const all = `[...document.querySelectorAll('main article, main pre, main dd, main td')].every(e => e.getClientRects().length)`;
    const loaded = `document.readyState === 'complete' && !!document.querySelector('#sources')`;
    await page.command('Emulation.setScriptExecutionDisabled', { value: true });
    await open('/docs.html', '', loaded);
    assert.equal(await value(all), true);
    assert.deepEqual(await value(`['.search', '.menu', '.toc'].map(s => document.querySelector(s).getClientRects().length)`), [0, 0, 0]);
    assert.equal(await value(`document.querySelectorAll('main button').length`), 0);
    await page.command('Emulation.setScriptExecutionDisabled', { value: false });
    await open();
    assert.equal(await value(all), false);
    await value(`document.body.append(Object.assign(document.createElement('script'), { type: 'module', src: 'data:text/javascript,throw 1' }))`);
    await page.wait(all);
    page.errors.length = 0;
  });

  await t.test('paper keeps the open guide and forced colors keep the marks', async () => {
    await open('/docs.html', '#demarrage');
    await page.command('Emulation.setEmulatedMedia', { media: 'print' });
    assert.equal(await value(`['header', '.index', '.toc', '[data-open] .turn', '[data-open] button'].every(s =>
      !document.querySelector(s).getClientRects().length)`), true);
    assert.equal(await value(`[...document.querySelectorAll('#demarrage pre')].every(e => e.getClientRects().length)`), true);
    await page.command('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'forced-colors', value: 'active' }] });
    assert.equal(await value(`parseFloat(getComputedStyle(document.querySelector('#demarrage pre')).borderTopWidth) > 0
      && getComputedStyle(document.querySelector('.index [aria-current]')).outlineStyle === 'solid'`), true);
    await page.command('Emulation.setEmulatedMedia', { media: '', features: [] });
    assert.deepEqual([page.external, page.errors], [[], []]);
  });
});

test('the back to top link scrolls through intermediate positions and respects reduced motion', async t => {
  const page = await browser();
  t.after(() => page.close());
  for (const width of [375, 1280]) {
    await page.viewport(width, 800);
    for (const reduced of [false, true]) {
      await page.command('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }],
      });
      await page.load({ prefix: '/nested/' });
      await page.evaluate('scrollTo(0, document.documentElement.scrollHeight)');
      const start = await page.evaluate('scrollY');
      assert.ok(start > 800);
      await page.evaluate(`document.querySelector('footer a:last-child').focus();
        document.querySelector('footer a:last-child').click()`);
      if (!reduced) await page.wait(`scrollY > 0 && scrollY < ${start - 2}`);
      else assert.equal(await page.evaluate('scrollY'), 0);
      await page.wait('scrollY === 0');
      assert.equal(await page.evaluate('location.hash'), '#top');
      assert.equal(await page.evaluate('document.activeElement === document.body'), true);
      await page.key('Tab');
      assert.equal(await page.evaluate('document.activeElement.className'), 'skip-link');
    }
  }
  assert.deepEqual(page.errors, []);
});
