import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const $ = selector => `document.querySelector(${JSON.stringify(selector)})`;

test('French home, keyboard navigation, offline resources and mist lifecycle', { timeout: 90000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  let verifyDestinations;
  const active = () => value('document.activeElement.id || document.activeElement.className');
  const open = () => value(`${$('.menu')}.getAttribute('aria-expanded') === 'true'`);
  const running = () => value(`${$('.mist')}.classList.contains('running')`);
  const showMenu = async () => {
    await value(`${$('.menu')}.focus()`);
    await page.key('Enter');
    assert.equal(await open(), true);
  };
  await page.viewport(1440);
  await page.load();

  await t.test('both fonts, five static brands, definitive headings and local links', async () => {
    assert.deepEqual(await value(`[...document.querySelectorAll('.logos span')].map(e => e.textContent)`),
      ['GitHub', 'Codex', 'git', 'Claude Code', 'docker']);
    assert.equal(await value(`${$('.claude path')}.getAttribute('d').split('M').length - 1`), 15);
    assert.deepEqual(await value(`[...document.fonts].map(f => [f.family, f.status])`), [['Geist', 'loaded'], ['Mono', 'loaded']]);
    verifyDestinations = async () => {
    assert.deepEqual(await value(`['demo','fonctionnalites','integrations'].map(id => {
      const e = document.getElementById(id); return [e.querySelectorAll('h2').length, e.querySelector('h2')?.textContent.replace(/\\s+/g, ' ').trim() ?? ''];
    })`), [[1, 'Du ticket à l’écran.'], [1, 'Gardez la main sur votre backlog.'], [1, 'Bientôt dans vos outils.']]);
      assert.equal(await value(`['demo','fonctionnalites','integrations'].every(id => {
        const section = document.getElementById(id);
        return document.getElementById(section.getAttribute('aria-labelledby')) === section.querySelector('h2');
      })`), true);
      assert.deepEqual(await value(`[...document.querySelectorAll('#links a')].map(e =>
        [e.textContent.replace(/\\s+/g, ' ').trim(), e.getAttribute('href')])`),
      [['Démo', '#demo'], ['Fonctionnalités', '#fonctionnalites'], ['Intégrations', '#integrations'], ['Docs', '#docs']]);
      assert.equal(await value(`document.getElementById(${$('.menu')}.getAttribute('aria-controls')) === ${$('#links')}`), true);
    };
    await verifyDestinations();
    assert.equal(await value(`[...document.querySelectorAll('a[href^="#"], use')].every(e => document.getElementById(e.getAttribute('href').slice(1)))`), true);
    assert.equal(await value(`${$('.mist')}.getAttribute('aria-hidden')`), 'true');
  });

  await t.test('destination checks accept enriched sections and reject heading, ARIA and menu regressions', async () => {
    try {
      await value(`['demo','fonctionnalites','integrations'].forEach(id => {
        const section = document.getElementById(id), heading = section.querySelector('h2');
        heading.innerHTML = '<span> \\n\\t' + heading.innerHTML + ' \\n</span>';
        section.insertAdjacentHTML('beforeend', '<p>Un paragraphe supplémentaire.</p><div><h3>Démonstration</h3><p>Contenu local.</p></div>');
      })`);
      await verifyDestinations();
      // Each mutation starts from the same enriched local DOM; reload restores listeners below.
      const baseline = await value('document.body.innerHTML');
      const cases = [
        ['missing heading', 'heading.remove()'],
        ['wrong heading level', "heading.outerHTML = '<h3 id=\"' + heading.id + '\">' + heading.innerHTML + '</h3>'"],
        ['duplicate heading', 'section.append(heading.cloneNode(true))'],
        ['nested duplicate heading', "section.querySelector('div').append(heading.cloneNode(true))"],
        ['empty heading', "heading.textContent = ''"],
        ['incorrect heading', "heading.textContent = 'Autre titre.'"],
        ['near-miss heading', "heading.textContent = heading.textContent.trim().slice(0, -1)"],
        ['missing label association', "section.removeAttribute('aria-labelledby')"],
        ['empty label association', "section.setAttribute('aria-labelledby', '')"],
        ['dangling label association', "section.setAttribute('aria-labelledby', 'missing-heading')"],
        ['another section heading', "section.setAttribute('aria-labelledby', other.querySelector('h2').id)"],
        ['existing non-heading label', "section.querySelector('p').id = 'paragraph-label'; section.setAttribute('aria-labelledby', 'paragraph-label')"],
        ['multiple labels', "section.setAttribute('aria-labelledby', heading.id + ' ' + other.querySelector('h2').id)"],
        ['missing heading id', "heading.removeAttribute('id')"],
        ['duplicate id resolving outside section', "const impostor = heading.cloneNode(true); section.before(impostor)"],
        ['missing menu destination', "link.removeAttribute('href')"],
        ['dangling menu destination', "link.setAttribute('href', '#missing-section')"],
        ['another existing destination', "link.setAttribute('href', '#' + other.id)"],
        ['heading instead of section', "link.setAttribute('href', '#' + heading.id)"],
        ['incorrect menu label', "link.textContent = 'Autre lien'"],
        ['missing menu link', 'link.remove()'],
        ['duplicate menu link', 'link.after(link.cloneNode(true))'],
        ['reordered menu links', "link.parentElement.insertBefore(link === link.parentElement.firstElementChild ? link.nextElementSibling : link, link.parentElement.firstElementChild)"],
        ['missing menu control target', "document.querySelector('.menu').removeAttribute('aria-controls')"],
        ['dangling menu control target', "document.querySelector('.menu').setAttribute('aria-controls', 'missing-menu')"],
        ['existing wrong menu control target', "document.querySelector('.menu').setAttribute('aria-controls', section.id)"],
      ];
      for (const [index, id] of ['demo', 'fonctionnalites', 'integrations'].entries()) {
        for (const [name, mutation] of cases) {
          await value(`{
            const section = document.getElementById(${JSON.stringify(id)});
            const heading = section.querySelector('h2');
            const other = document.getElementById(${JSON.stringify(['fonctionnalites', 'integrations', 'demo'][index])});
            const link = document.querySelectorAll('#links a')[${index}];
            ${mutation};
          }`);
          await assert.rejects(verifyDestinations, { code: 'ERR_ASSERTION' }, `${id}: ${name}`);
          await value(`document.body.innerHTML = ${JSON.stringify(baseline)}`);
          await verifyDestinations();
        }
      }
    } finally {
      await page.load();
    }
  });

  await t.test('mobile keyboard, Escape, focus departure, outside click and anchor focus', async () => {
    await page.viewport(390);
    await page.wait(`${$('.menu')}.hidden === false`);
    assert.equal(await value(`${$('#links')}.hidden`), true);
    await showMenu();
    await page.key('Tab');
    assert.equal(await value('document.activeElement.textContent'), 'Démo');
    await page.key('Tab', 'Tab', 8);
    assert.equal(await active(), 'menu');
    assert.equal(await open(), true);
    await page.key('Escape');
    assert.equal(await open(), false);
    assert.equal(await active(), 'menu');
    await page.key(' ', 'Space');
    assert.equal(await open(), true);
    await page.key('Tab', 'Tab', 8);
    assert.equal(await value('document.activeElement.textContent'), 'zerolux-foundry');
    assert.equal(await open(), false);
    await showMenu();
    for (let i = 0; i < 5; i++) await page.key('Tab');
    assert.equal(await active(), 'repo');
    assert.equal(await open(), false);
    await showMenu();
    await page.key('Tab');
    await value(`${$('.intro p')}.click()`);
    assert.equal(await open(), false);
    assert.equal(await active(), 'menu');
    // Clicking an unrelated control must preserve its newly acquired focus.
    await showMenu();
    await value(`${$('.repo')}.focus(); ${$('.intro p')}.click()`);
    assert.equal(await active(), 'repo');
    // A click on the disclosure's nested SVG must count as inside.
    await value(`${$('.menu svg')}.dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
    assert.equal(await open(), true);
    await value(`${$('.menu')}.focus()`);
    await page.key('Tab');
    await page.key('Enter');
    assert.equal(await active(), 'demo');
    assert.equal(await open(), false);
    await page.wait('location.hash === "#demo"');
    await value('scrollTo(0, 0)');
  });

  await t.test('breakpoint transitions preserve focus and never retain a stale open menu', async () => {
    await page.viewport(760);
    await showMenu();
    await page.viewport(761);
    await page.wait(`${$('.menu')}.hidden`);
    assert.equal(await value(`${$('#links')}.hidden`), false);
    assert.equal(await value('document.activeElement.textContent'), 'Démo');
    await page.viewport(760);
    await page.wait(`${$('#links')}.hidden`);
    assert.equal(await active(), 'menu');
    assert.equal(await open(), false);
  });

  await t.test('small screens and zoom-equivalent layouts have no overflow or header overlap', async () => {
    for (const width of [280, 320, 360, 390, 640, 760, 761, 800, 1024, 1440]) {
      await page.viewport(width);
      assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true, `width ${width}`);
      assert.equal(await value(`${$('header')}.getBoundingClientRect().bottom < ${$('h1')}.getBoundingClientRect().top`), true, `header ${width}`);
    }
    // A 1280 × 900 screen at 200% and 400% zoom has these CSS viewports.
    for (const [width, height, scale] of [[640, 450, 2], [320, 225, 4]]) {
      await page.command('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: scale, mobile: false,
      });
      assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true);
      assert.equal(await value(`${$('header')}.getBoundingClientRect().bottom < ${$('h1')}.getBoundingClientRect().top`), true);
    }
  });

  await t.test('motion pauses offscreen and in hidden documents; repeated resume has just two animations', async () => {
    await page.viewport(320, 700);
    await page.load();
    await page.wait(`${$('.mist')}.classList.contains('running')`);
    assert.equal(await value(`${$('#sky')}.getAnimations()[0].playState`), 'running');
    for (let i = 0; i < 3; i++) {
      await value('scrollTo(0, document.body.scrollHeight)');
      await page.wait(`!${$('.mist')}.classList.contains('running')`);
      assert.equal(await value(`${$('#sky')}.getAnimations()[0].playState`), 'paused');
      await value('scrollTo(0, 0)');
      await page.wait(`${$('.mist')}.classList.contains('running')`);
    }
    assert.equal(await value(`${$('.mist')}.getAnimations({ subtree: true }).length`), 2);
    // Zero visible pixels stop motion; one visible pixel must resume it.
    for (const visible of [1, 0, 1]) {
      await value(`scrollTo(0, Math.ceil(document.querySelector('.hero').getBoundingClientRect().height) - ${visible})`);
      await page.wait(`${$('.mist')}.classList.contains('running') === ${visible > 0}`);
    }
    await value('scrollTo(0, 0)');
    await value(`Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange'))`);
    assert.equal(await running(), false);
    await value(`delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))`);
    assert.equal(await running(), true);
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.wait(`!${$('.mist')}.classList.contains('running')`);
    assert.equal(await value(`${$('.mist')}.getAnimations({ subtree: true }).length`), 0);
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await page.wait(`${$('.mist')}.classList.contains('running')`);
    assert.equal(await value(`${$('.mist')}.getAnimations({ subtree: true }).length`), 2);
  });

  await t.test('no JavaScript retains mobile navigation, static brands and a visible gradient', async () => {
    await page.viewport(320);
    await page.load({ js: false });
    assert.equal(await value(`${$('.menu')}.hidden`), true);
    assert.equal(await value(`getComputedStyle(${$('#links')}).display`), 'flex');
    assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true);
    assert.equal(await value(`${$('header')}.getBoundingClientRect().bottom < ${$('h1')}.getBoundingClientRect().top`), true);
    assert.equal(await value(`${$('.claude path')}.getAttribute('d').length > 100`), true);
    assert.match(await value(`getComputedStyle(${$('.mist')}).backgroundImage`), /radial-gradient/);
  });

  await t.test('canvas failures at every stage leave navigation working and expose only the fallback', async () => {
    const cases = [
      `document.querySelector('#sky').remove()`,
      `document.querySelector('#veil').remove()`,
      `HTMLCanvasElement.prototype.getContext = undefined`,
      ...['sky', 'veil', ''].flatMap(id => ['null', 'throw'].map(mode => `{
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(...args) {
          if (this.id === '${id}') { ${mode === 'null' ? 'return null' : 'throw new Error("Unavailable")'}; }
          return original.apply(this, args);
        };
      }`)),
      `HTMLCanvasElement.prototype.toDataURL = () => { throw new Error('Unavailable') }`,
      ...['sky', 'veil', ''].flatMap(id => ['createImageData', 'putImageData'].map(method => `{
        const original = CanvasRenderingContext2D.prototype.${method};
        CanvasRenderingContext2D.prototype.${method} = function(...args) {
          if (this.canvas.id === '${id}') throw new Error('Unavailable');
          return original.apply(this, args);
        };
      }`)),
    ];
    for (const setup of cases) {
      await page.load({ setup: `document.addEventListener('readystatechange', () => { if (document.readyState === 'interactive') { ${setup} } });` });
      assert.equal(await value(`${$('.mist')}.classList.contains('fallback')`), true, setup);
      assert.equal(await running(), false);
      assert.equal(await value(`[...document.querySelectorAll('.mist canvas')].every(e => getComputedStyle(e).display === 'none')`), true);
      await showMenu();
      await page.key('Escape');
      assert.equal(await open(), false);
    }
  });

  await t.test('missing or broken observers still stop offscreen and resume on re-entry', async () => {
    await page.viewport(320, 700);
    for (const setup of ['delete window.IntersectionObserver',
      'window.IntersectionObserver = class { constructor() { throw new Error("Unavailable") } }',
      'window.IntersectionObserver = class { observe() { throw new Error("Unavailable") } }']) {
      await page.load({ setup });
      assert.equal(await running(), true);
      await value('scrollTo(0, document.body.scrollHeight)');
      await page.wait(`!${$('.mist')}.classList.contains('running')`);
      await value('scrollTo(0, 0)');
      await page.wait(`${$('.mist')}.classList.contains('running')`);
    }
  });

  await t.test('root and subdirectory loads request only working local resources', async () => {
    for (const prefix of ['/', '/nested/']) {
      page.resources.length = 0;
      await page.load({ prefix });
      for (const path of ['', 'page.css', 'app.mjs', 'art.mjs', 'fonts/geist.woff2', 'fonts/mono.woff2']) {
        assert.ok(page.resources.includes(prefix + path), `${prefix}${path}`);
      }
      assert.equal(await running(), true);
    }
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.load();
    assert.equal(await running(), false);
    assert.equal(await value(`${$('.mist')}.getAnimations({ subtree: true }).length`), 0);
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  });
});
