import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { browser } from './browser-helper.mjs';

const run = (page, fn, ...args) => page.evaluate(`(${fn.toString()})(...${JSON.stringify(args)})`);
const language = (languages, language = 'fr-FR') => ({ languages, language });
const normalize = text => text.replace(/\s+/g, ' ').trim();
const expected = {
  fr: {
    '#titre': 'Vous écrivez le ticket. Foundry livre le code.',
    '#demo-h': 'Du ticket à l’écran.', '#feat-h': 'Gardez la main sur votre backlog.',
    '#bridge-h': 'Bientôt dans vos outils.', '.outro h2': 'Un ticket en tête ?',
    '#f0': 'Avancez en parallèle', '#f1': 'Fixez les règles de fusion', '#f2': 'Suspendez un seul ticket',
    '.actions a': 'Essayer la console', '.actions .pale': 'Voir la démo',
    '.outro a': 'Explorer Foundry sur GitHub', 'footer a:last-child': 'Haut de page ↑',
    '#rule-h': 'Rien ne passe sans avoir été testé et relu.', '#ledger-h': 'Ce site est livré par Foundry.',
    '#t1 .what': 'Créer l’accueil et la navigation', '.ready .state': 'Disponible', '.tool:not(.ready) .state': 'En préparation', '#docs-h': 'Lancez votre premier ticket.', '.check b': 'Contrôle',
  },
  en: {
    '#titre': 'You write the issue. Foundry delivers the code.',
    '#demo-h': 'From issue to screen.', '#feat-h': 'Stay in control of your backlog.',
    '#bridge-h': 'Coming soon to your tools.', '.outro h2': 'Have an issue in mind?',
    '#f0': 'Work in parallel', '#f1': 'Set the merge rules', '#f2': 'Pause a single issue',
    '.actions a': 'Try the console', '.actions .pale': 'Watch the demo',
    '.outro a': 'Explore Foundry on GitHub', 'footer a:last-child': 'Back to top ↑',
    '#rule-h': 'Nothing gets through untested or unreviewed.', '#ledger-h': 'This site is delivered by Foundry.',
    '#t1 .what': 'Create the home page and navigation', '.ready .state': 'Available', '.tool:not(.ready) .state': 'In progress', '#docs-h': 'Run your first issue.', '.check b': 'Checks',
  },
};
async function headings(page, locale) {
  const actual = await run(page, selectors => Object.fromEntries(selectors.map(selector => {
    const element = document.querySelector(selector);
    return [selector, element?.innerText.replace(/\s+/g, ' ').trim()];
  })), Object.keys(expected[locale]));
  assert.deepEqual(actual, expected[locale]);
  assert.equal(await run(page, () => document.documentElement.lang), locale);
}
function snapshot() {
  const words = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode, parent = node.parentElement;
    if (parent.closest('script, style, [translate=no]') || getComputedStyle(parent).visibility !== 'visible') continue;
    const range = document.createRange(); range.selectNodeContents(node);
    if (![...range.getClientRects()].some(r => r.width > 0 && r.height > 0)) continue;
    const text = node.data.replace(/\s+/g, ' ').trim();
    if (text) words.push(text);
  }
  return {
    words,
    labels: [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')),
    title: document.title, description: document.querySelector('meta[name=description]').content,
    // Both languages lead to the same places: an address is read from the root of its own language,
    // without the words a link fills in, and the link to the other language is set apart.
    links: [...document.querySelectorAll('a:not(.lang), use')].map(e => e.getAttribute('href')).map(href => /^(#|https?:)/.test(href)
      ? href.split('?')[0] : new URL(href, location.href).pathname.replace(/\/en\//, '/')),
    brands: [...document.querySelectorAll('.brand, .logos span')].map(e => e.innerText),
  };
}
// A language is named on both pages: as the other one to read, and as the chosen one in the example of settings.
const common = new Set(['zerolux-foundry', 'Foundry', 'GitHub', 'Codex', 'git', 'Documentation', 'English', 'Français',
  'Console', 'Menu', 'Tests', 'Interface', 'Docs', 'Code', 'Plan', '#42', '01', '02', '03', '0',
  '07668bf', 'zerolux-foundry.com', '14 min', '42 min', '3 h 48', '35 min', 'Jira', 'Linear', 'Slack', 'Teams']);
function translated(french, english) {
  assert.deepEqual(english.links, french.links);
  assert.deepEqual(english.brands, french.brands);
  const originals = new Set([...french.words, ...french.labels, french.title, french.description]);
  for (const text of [...english.words, ...english.labels, english.title, english.description]) {
    assert.ok(common.has(text) || !originals.has(text), `Untranslated rendered text or metadata: ${text}`);
  }
}
const frameProbe = `(${(() => {
  window.languageFrames = [];
  document.addEventListener('readystatechange', () => {
    if (document.readyState === 'interactive') window.languageHead = {
      lang: document.documentElement.lang, title: document.title,
      description: document.querySelector('meta[name=description]').content,
    };
  });
  function sample() {
    const heading = document.querySelector('h1');
    if (heading && getComputedStyle(heading).visibility === 'visible' && heading.getClientRects().length) {
      languageFrames.push({ text: heading.innerText.replace(/\s+/g, ' ').trim(), lang: document.documentElement.lang,
        title: document.title, overflow: document.documentElement.scrollWidth > innerWidth });
    }
    if (document.readyState !== 'complete' || !languageFrames.length) requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}).toString()})();`;

test('language French control: rendered headings, common words and static fallback', { timeout: 30000 }, async t => {
  const page = await browser(); t.after(() => page.close());
  for (const width of [320, 1440]) {
    await page.viewport(width);
    for (const js of [true, false]) {
      await page.load({ js, language: language(['fr-FR', 'en']), prefix: '/nested/' });
      await headings(page, 'fr');
      if (js) await states(page, 'fr');
      assert.equal(await run(page, () => document.documentElement.scrollWidth <= innerWidth), true);
    }
  }
});

test('language preference: first entry, fallback, case, regional variants and invalid near misses', { timeout: 90000 }, async t => {
  const page = await browser(); t.after(() => page.close()); await page.viewport(1440);
  const cases = [
    ...['en', 'en-US', 'en-GB', 'EN', 'eN-gB', 'en-Latn-US', 'en-001', 'en-US-u-ca-gregory', 'en-x-private'].map(tag => [language([tag, 'fr']), 'en']),
    [language(['fr-FR', 'en'], 'en'), 'fr'], [language(['de-DE', 'en-GB'], 'en'), 'fr'],
    [language([], 'en-GB'), 'en'], [language(null, 'EN-us'), 'en'],
    [language([], 'fr'), 'fr'], [language(null, null), 'fr'], [language(null, 7), 'fr'],
    ...['', ' ', 'english', 'enough', 'en_US', 'en-', 'en--GB', 'en-US!', 'en-abcdefghi', 'en-x', 'en-u', 'en-GB-US', ' en', 'en ', 'fr', 'es', null, 3, {}, []]
      .map(tag => [language([tag, 'en'], 'en'), 'fr']),
  ];
  for (const [preferences, locale] of cases) {
    await page.load({ language: preferences });
    await headings(page, locale);
  }
  for (const setup of [
    `Object.defineProperty(navigator, 'languages', {value: undefined}); Object.defineProperty(navigator, 'language', {value: 'en'});`,
    `Object.defineProperty(navigator, 'languages', {value: undefined}); Object.defineProperty(navigator, 'language', {value: undefined});`,
    `Object.defineProperty(navigator, 'languages', {get() {throw Error('unavailable')}});`,
  ]) {
    await page.load({ setup });
    await headings(page, setup.includes("value: 'en'") ? 'en' : 'fr');
  }
  await page.load(); await headings(page, 'fr'); // An English scenario must not leak into existing tests.
  assert.deepEqual(page.external, []); assert.deepEqual(page.errors, []);
});

async function activate(page, selector, key = 'Enter') {
  await run(page, selector => document.querySelector(selector).focus(), selector);
  await page.key(key, key === ' ' ? 'Space' : key);
  const focus = await run(page, selector => {
    const element = document.querySelector(selector), style = getComputedStyle(element), box = element.getBoundingClientRect();
    return { active: document.activeElement === element, visible: element.matches(':focus-visible'),
      outline: parseFloat(style.outlineWidth), inside: box.left >= 0 && box.right <= innerWidth };
  }, selector);
  assert.deepEqual(focus, { active: true, visible: true, outline: focus.outline, inside: true });
  assert.ok(focus.outline > 0);
}
async function states(page, locale) {
  const samples = [await run(page, snapshot)];
  await run(page, () => document.querySelector('.theme-switch').scrollIntoView({ block: 'center' }));
  await page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const checked = await run(page, () => document.querySelector('.theme-switch').getAttribute('aria-checked'));
  await activate(page, '.theme-switch', ' ');
  assert.equal(await run(page, () => document.querySelector('.theme-switch').getAttribute('aria-checked')), String(checked !== 'true'));
  for (const index of [1, 2, 0, 2]) {
    await activate(page, `#f${index}`);
    samples.push(await run(page, snapshot));
  }
  const status = async (label, state) => {
    assert.deepEqual(await run(page, () => [document.querySelector('.hold-label').innerText,
      document.querySelector('#qstate').innerText]), [label, state]);
  };
  await status(locale === 'en' ? 'Resume sign-up' : 'Reprendre l’inscription', locale === 'en' ? 'On hold' : 'En attente');
  for (const key of ['Enter', ' ', 'Enter', ' ']) {
    await activate(page, '#hold', key);
    const ready = key === 'Enter';
    await status(locale === 'en' ? (ready ? 'Pause sign-up' : 'Resume sign-up') : (ready ? 'Suspendre l’inscription' : 'Reprendre l’inscription'),
      locale === 'en' ? (ready ? 'Ready' : 'On hold') : (ready ? 'Prêt' : 'En attente'));
    samples.push(await run(page, snapshot));
  }
  // Hold the replay on the spot: both languages then show the same moment of the same ticket.
  for (const id of ['t2', 't4', 't1']) {
    await activate(page, `#${id}`);
    assert.equal(await run(page, id => document.querySelector(`#${id}`).getAttribute('aria-current'), id), 'step');
    const paced = await run(page, () => getComputedStyle(document.querySelector('.pace')).visibility === 'visible');
    if (paced) {
      await activate(page, '.pace');
      assert.equal(await run(page, () => document.querySelector('.pace').innerText.trim()), locale === 'en' ? 'Resume' : 'Reprendre');
    }
    samples.push(await run(page, snapshot));
  }
  return samples;
}

test('language complete rendering, interactions, focus, first frames and privacy at mobile and desktop widths', { timeout: 120000 }, async t => {
  // A slow module graph gives the static body real paint opportunities before DOMContentLoaded.
  const readFile = fs.readFile;
  t.mock.method(fs, 'readFile', async (path, ...args) => {
    if (String(path).endsWith('/app.mjs')) await new Promise(resolve => setTimeout(resolve, 180));
    return readFile(path, ...args);
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const page = await browser(); t.after(() => page.close());
  for (const width of [320, 768, 1440]) {
    await page.viewport(width);
    for (const reduce of [false, true]) {
      await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
      const samples = {};
      for (const locale of ['fr', 'en']) {
        await page.load({ language: language([locale]), prefix: '/nested/', setup: frameProbe });
        await headings(page, locale);
        await page.wait('languageFrames.length > 0');
        const head = await run(page, () => languageHead);
        assert.equal(head.lang, locale);
        assert.equal(head.title, `zerolux-foundry — ${expected[locale]['#titre']}`);
        assert.ok(head.description.startsWith(locale === 'en' ? 'Give your GitHub issues' : 'Confiez vos tickets GitHub'));
        for (const frame of await run(page, () => languageFrames)) {
          assert.equal(frame.text, expected[locale]['#titre']);
          assert.equal(frame.lang, locale); assert.equal(frame.overflow, false);
          assert.equal(frame.title, `zerolux-foundry — ${expected[locale]['#titre']}`);
        }
        await page.key('Tab');
        assert.equal(await run(page, () => document.activeElement.className), 'skip-link');
        assert.equal(normalize(await run(page, () => document.activeElement.innerText)), locale === 'en' ? 'Skip to content' : 'Aller au contenu');
        await page.key('Enter');
        assert.equal(await run(page, () => document.activeElement.id), 'contenu');
        if (width === 320) {
          await activate(page, '.menu'); await page.key('Tab');
          assert.equal(await run(page, () => document.activeElement.innerText), locale === 'en' ? 'Demo' : 'Démo');
          await page.key('Escape');
          assert.equal(await run(page, () => document.activeElement.className), 'menu');
        }
        samples[locale] = await states(page, locale);
        assert.equal(await run(page, () => document.documentElement.scrollWidth <= innerWidth), true);
        assert.deepEqual(await run(page, () => [localStorage.length, sessionStorage.length, document.cookie]), [0, 0, '']);
        if (reduce) assert.equal(await run(page, () => document.querySelector('.mist').getAnimations({ subtree: true }).length), 0);
        const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
        assert.equal(Buffer.from(data, 'base64').readUInt32BE(16), width);
      }
      for (let i = 0; i < samples.fr.length; i++) translated(samples.fr[i], samples.en[i]);
      assert.ok(samples.fr.some(s => s.words.includes('En attente')));
      assert.ok(samples.fr.some(s => s.words.includes('Prêt')));
      assert.ok(samples.en.some(s => s.words.includes('Ready')));
      assert.ok(samples.en.some(s => s.words.includes('In progress')));
    }
  }
  await page.load({ js: false, language: language(['en']), prefix: '/nested/' });
  await headings(page, 'fr');
  assert.ok(page.resources.includes('/nested/language.mjs'));
  assert.deepEqual(page.external, []); assert.deepEqual(page.errors, []);
});

test('language acceptance controls reject partial translations and preserve common words', { timeout: 30000 }, async t => {
  const page = await browser(); t.after(() => page.close()); await page.viewport(1440);
  await page.load(); await headings(page, 'fr'); const french = await run(page, snapshot);
  await page.load({ language: language(['en']) }); await headings(page, 'en');
  const english = await run(page, snapshot); translated(french, english);
  assert.ok(english.words.includes('Docs')); assert.ok(english.words.includes('Interface'));
  for (const [selector, value, attribute] of [
    ['#titre', 'Vous écrivez le ticket.'],
    ['.intro p', 'Vos agents IA codent, testent et se relisent.'],
    ['.settings', 'Exemple de réglages de l’application', 'aria-label'],
    ['.window', 'Reconstitution. L’accueil du site apparaît morceau par morceau, puis chaque ticket le modifie.', 'aria-label'],
    ['.tool:not(.ready) .state', 'En préparation'],
    ['title', french.title], ['meta[name=description]', french.description, 'content'],
  ]) {
    await run(page, (selector, value, attribute) => {
      const element = document.querySelector(selector);
      window.restoreLanguage = () => attribute ? element.setAttribute(attribute, saved) : element.innerHTML = saved;
      const saved = attribute ? element.getAttribute(attribute) : element.innerHTML;
      if (attribute) element.setAttribute(attribute, value); else element.textContent = value;
    }, selector, value, attribute);
    const changed = await run(page, snapshot);
    assert.throws(() => translated(french, changed), { code: 'ERR_ASSERTION' }, selector);
    await run(page, () => restoreLanguage()); translated(french, await run(page, snapshot));
  }
});


test('language English layout boundaries and unavailable storage', { timeout: 60000 }, async t => {
  const page = await browser(); t.after(() => page.close());
  await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.load({ language: language(['en-GB']), setup: `
    for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) {
      Object.defineProperty(window, key, {get() {throw Error('Storage unavailable')}});
    }
    Object.defineProperty(document, 'cookie', {get() {throw Error('Cookies unavailable')}, set() {throw Error('Cookies unavailable')}});
  ` });
  for (const width of [280, 319, 320, 321, 390, 759, 760, 761, 930, 1100, 1440]) {
    await page.viewport(width);
    for (const index of [0, 1, 2]) {
      await activate(page, `#f${index}`);
      await activate(page, ['#t1', '#t2', '#t4'][index]);
      assert.deepEqual(await run(page, () => {
        const outside = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode, parent = node.parentElement;
          if (!node.data.trim() || parent.closest('script, style, .sr, .skip-link') || getComputedStyle(parent).visibility !== 'visible') continue;
          const range = document.createRange(); range.selectNodeContents(node);
          if ([...range.getClientRects()].some(r => r.width > 0 && (r.left < -1 || r.right > innerWidth + 1))) outside.push(node.data.trim());
        }
        return { outside, overflow: document.documentElement.scrollWidth > innerWidth };
      }), { outside: [], overflow: false }, `width ${width}, feature ${index}`);
    }
  }
  await headings(page, 'en');
  assert.deepEqual(page.external, []); assert.deepEqual(page.errors, []);
});
