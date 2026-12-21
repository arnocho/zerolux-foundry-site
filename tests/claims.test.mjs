// The home page promises only what the guides describe, in both languages.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { planned } from '../scripts/english-words.mjs';
import { toolLabels } from '../scripts/english.mjs';

const read = file => readFile(`web/${file}`, 'utf8');
const repository = 'https://github.com/arnocho/zerolux-foundry';

test('home tools are documented or clearly marked as planned in both languages', async () => {
  for (const prefix of ['', 'en/']) {
    const home = prefix+'index.html', guides = await read(prefix+'docs.html');
    const html = await read(home), strip = html.slice(html.indexOf('<div class="logos">'), html.indexOf('</div>', html.indexOf('<div class="logos">')));
    const tools = [...strip.matchAll(/<\/svg>([^<]+)(?:<small> ([^<]+)<\/small>)?<\/span>/g)];
    assert.deepEqual(tools.map(([, name]) => name), ['GitHub', 'Codex', 'git', 'Claude Code', 'Google Antigravity'], home);
    for (const [, name, label] of tools) {
      if (planned.has(name)) assert.equal(label, prefix ? 'Coming soon' : 'Bientôt');
      else { assert.equal(label, undefined); assert.ok(guides.includes(name), name); }
    }
    assert.doesNotMatch(html, /docker/i, home);
  }
});

test('releasing a tool removes only its badge and leaves the brand intact', async () => {
  const home = await read('index.html');
  const published = toolLabels(home, new Set());
  assert.ok(published.includes('</svg>Google Antigravity</span>'));
  assert.equal(toolLabels(published), home);
});

test('home page and guides agree on who publishes: Foundry prepares the commit, the reader decides', async () => {
  for (const [home, guides, promise, guide, stale] of [
    ['index.html', 'docs.html', 'Vous décidez de ce qui est publié sur GitHub.', 'vous ouvrez la pull request et vous fusionnez', /Foundry fusionne sur GitHub|ouvre les pull requests/],
    ['en/index.html', 'en/docs.html', 'You decide what gets published on GitHub.', 'you open the pull request and you merge', /Foundry merges on GitHub|opens the pull requests/],
  ]) {
    const html = await read(home);
    assert.ok(html.includes(promise), home);
    assert.doesNotMatch(html, stale, home);
    assert.ok((await read(guides)).includes(guide), guides);
  }
});

test('the footer leads to the guides, the console, the repository, its licence, its tickets and the other language', async () => {
  for (const [home, names, other] of [
    ['index.html', ['Documentation', 'Console', 'GitHub', 'Licence MIT', 'Signaler un problème', 'English'], './en/'],
    ['en/index.html', ['Documentation', 'Console', 'GitHub', 'MIT license', 'Report a problem', 'Français'], '../'],
  ]) {
    const html = await read(home), foot = html.slice(html.indexOf('<footer>'), html.indexOf('</footer>'));
    const links = [...foot.matchAll(/<a ([^>]*)>([^<]+)/g)].map(([, attributes, name]) => [name, /href="([^"]+)"/.exec(attributes)[1], attributes]);
    assert.deepEqual(links.slice(0, 6).map(([name]) => name), names, home);
    const up = home === 'index.html' ? './' : '../';
    assert.deepEqual(links.slice(0, 6).map(([, href]) => href),
      ['./docs.html', `${up}console/`, repository, `${repository}/blob/main/LICENSE`, `${repository}/issues`, other], home);
    for (const [name, href, attributes] of links) {
      // A link that leaves the site opens a new tab and says so.
      assert.equal(/target="_blank" rel="noopener noreferrer"/.test(attributes), href.startsWith('https:'), name);
    }
    assert.equal(foot.match(/class="sr"/g).length, 3, home);
    assert.equal(links.at(-1)[1], '#top', home);
  }
});

test('asking for a tool opens a ticket that already has its title and its questions, in the language of the page', async () => {
  for (const [home, title, body] of [
    ['index.html', 'Intégration : ', 'Outil à connecter :\n\nCe que Foundry devrait en faire :\n'],
    ['en/index.html', 'Integration: ', 'Tool to connect:\n\nWhat Foundry should do with it:\n'],
  ]) {
    const [, query] = /href="https:\/\/github\.com\/arnocho\/zerolux-foundry\/issues\/new\?([^"]+)"/.exec(await read(home));
    const fields = new URLSearchParams(query.replaceAll('&amp;', '&'));
    assert.deepEqual([...fields], [['title', title], ['body', body]], home);
  }
});
