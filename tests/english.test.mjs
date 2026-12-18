// The English pages are written from the French ones by scripts/english.mjs. These checks keep
// the two languages together: same pages, each one naming its twin, nothing left behind.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { build, english, shared } from '../scripts/english.mjs';

const site = 'https://zerolux-foundry.com/';
const twins = [['index.html', 'en/index.html', site, `${site}en/`], ['docs.html', 'en/docs.html', `${site}docs.html`, `${site}en/docs.html`]];
const read = file => readFile(`web/${file}`, 'utf8');
const links = html => [...html.matchAll(/<link rel="(canonical|alternate)"(?: hreflang="([^"]+)")? href="([^"]+)">/g)]
  .map(([, rel, language, href]) => [language ?? rel, href]);

test('the English pages on disk are the ones the French pages give today', async () => {
  const { built, missing } = await build();
  assert.deepEqual(missing, []);
  assert.deepEqual(Object.keys(built), twins.map(([french]) => french));
  for (const [french, translation] of twins) {
    assert.equal(built[french], await read(translation), `Run node scripts/english.mjs: ${translation} is behind ${french}`);
  }
});

test('each page names itself and its twin, and the site map lists the same addresses', async () => {
  const map = await read('sitemap.xml');
  for (const [french, translation, address, twin] of twins) {
    const expected = [['fr', address], ['en', twin], ['x-default', address]];
    assert.deepEqual(links(await read(french)), [['canonical', address], ...expected]);
    assert.deepEqual(links(await read(translation)), [['canonical', twin], ...expected]);
    for (const own of [address, twin]) {
      const entry = map.slice(map.indexOf(`<loc>${own}</loc>`), map.indexOf('</url>', map.indexOf(`<loc>${own}</loc>`)));
      assert.deepEqual([...entry.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map(([, language, href]) => [language, href]), expected);
    }
  }
  assert.equal(map.match(/<loc>/g).length, twins.length * 2);
  assert.match(await read('robots.txt'), new RegExp(`^Sitemap: ${site}sitemap\\.xml$`, 'm'));
});

test('the language link of a page opens its twin, in the header and in the footer of the home page', async () => {
  for (const [french, translation] of twins) {
    for (const [file, twin, language, word] of [[french, translation, 'en', 'English'], [translation, french, 'fr', 'Français']]) {
      const html = await read(file), found = [...html.matchAll(/<a class="lang" href="([^"]+)" hreflang="(\w+)" lang="(\w+)"(?: aria-label="([^"]+)")?>([^<]+)<\/a>/g)];
      assert.equal(found.length, file.endsWith('index.html') ? 2 : 1, file);
      for (const [, href, hreflang, lang, label, text] of found) {
        const target = resolve('web', dirname(file), href);
        assert.equal(href.endsWith('/') ? resolve(target, 'index.html') : target, resolve('web', twin));
        assert.deepEqual([hreflang, lang], [language, language]);
        assert.equal(label ?? text, word);
      }
      assert.match(html, new RegExp(`^<html lang="${language === 'en' ? 'fr' : 'en'}" data-${language === 'en' ? 'english' : 'french'}="[^"]+">$`, 'm'));
    }
  }
});

test('every local address of the English pages leads to a file of the site', async () => {
  for (const [, translation] of twins) {
    const html = await read(translation);
    const local = [...html.matchAll(/(?:href|src)="(\.[^"#?]*)/g)].map(([, address]) => address);
    assert.ok(local.length > 5, translation);
    for (const address of local) {
      const target = resolve('web', dirname(translation), address);
      assert.ok(existsSync(address.endsWith('/') ? resolve(target, 'index.html') : target), `${translation}: ${address}`);
    }
  }
});

test('a text without English is reported instead of being left in French on an English page', async () => {
  const french = await read('index.html'), words = await shared();
  const added = english(french.replace('</main>', '<p>Une phrase que personne n’a traduite.</p></main>'), words);
  assert.deepEqual(added.missing, ['Une phrase que personne n’a traduite.']);
  // A text kept out of translation on purpose passes untouched.
  const kept = english(french.replace('</main>', '<p translate="no">Une phrase gardée telle quelle.</p></main>'), words);
  assert.deepEqual(kept.missing, []);
  assert.match(kept.html, /<p translate="no">Une phrase gardée telle quelle\.<\/p>/);
});

test('the guides say the same thing in both languages: same commands, same anchors, same links out', async () => {
  const [french, translation] = await Promise.all([read('docs.html'), read('en/docs.html')]);
  const ids = html => [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
  const out = html => [...html.matchAll(/href="(https:[^"]+)"/g)].map(([, href]) => href);
  const commands = html => [...html.matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/g)].map(([, text]) => text.split('\n').length);
  assert.deepEqual(ids(translation), ids(french));
  assert.deepEqual(out(translation).filter(href => !href.startsWith(site)), out(french).filter(href => !href.startsWith(site)));
  assert.deepEqual(commands(translation), commands(french));
  assert.ok(commands(french).length > 15);
});
