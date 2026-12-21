// Writes web/en/ from the French pages: the same markup, English words, addresses one folder down.
// The French pages are the source. Shared words come from web/language.mjs, the guides from
// scripts/english-words.mjs. A French text with no English stops the run.
// Usage: node scripts/english.mjs            sync tool labels and rewrite the English pages
//        node scripts/english.mjs --check    fail when they are out of date
//        node scripts/english.mjs --missing  list the texts that still need English
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { guides, planned, same } from './english-words.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = 'https://zerolux-foundry.com/';
export const pages = ['index.html', 'docs.html'];

// web/language.mjs is a browser script: run it as an English page would and keep its words.
export async function shared() {
  const window = { document: { documentElement: { lang: 'en', dataset: {} } }, addEventListener() {} };
  vm.runInNewContext(await readFile(resolve(root, 'web/language.mjs'), 'utf8'), window);
  return window.foundryLanguage.text;
}

const decode = text => text.replace(/&(amp|lt|gt|quot|nbsp);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' })[name]);
const encode = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const empty = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const literal = new Set(['code', 'pre', 'kbd']);
// The switch names the other language, so it is turned around rather than translated.
const other = new Map([['EN', 'FR'], ['English', 'Français']]);
const token = /<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<\/?[a-zA-Z][^>]*>|<![^>]*>|[^<]+|</g;

export function english(html, words) {
  const missing = [], code = [], open = [];
  const within = test => open.some(test);
  function say(text, strict = true) {
    const source = decode(text);
    const found = (within(tag => tag.switch) && other.get(source)) || guides.get(source) || words(source);
    if (found !== source) return found;
    if (within(tag => literal.has(tag.name))) code.push(source);
    else if (strict && !same.has(source) && /\p{L}/u.test(source)) missing.push(source);
    return null;
  }
  const value = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  const set = (tag, name, to) => tag.replace(new RegExp(`(\\s${name}=")[^"]*"`), (_, start) => `${start}${to}"`);
  function address(tag, name) {
    const from = value(tag, name);
    if (from === undefined) return tag;
    if (from.startsWith(site)) return /^<(meta|link rel="canonical")/.test(tag) && !/\.(jpg|png|webp)$/.test(from) && !/hreflang=/.test(tag)
      ? set(tag, name, `${site}en/${from.slice(site.length)}`) : tag;
    if (from.startsWith('./en/')) return set(tag, name, `../${from.slice(5)}`);
    if (!from.startsWith('./') || from === './' || from.startsWith('./docs.html')) {
      const found = say(from, false);
      return found ? set(tag, name, encode(found).replace(/"/g, '&quot;')) : tag;
    }
    return set(tag, name, `../${from.slice(2)}`);
  }
  function start(tag) {
    const name = /^<([\w-]+)/.exec(tag)[1].toLowerCase();
    const entry = { name, switch: /\sclass="lang"/.test(tag), silent: /\stranslate="no"/.test(tag) };
    const closed = empty.has(name) || tag.endsWith('/>');
    if (within(parent => parent.silent)) { if (!closed) open.push(entry); return tag; }
    if (!closed) open.push(entry);
    if (name === 'html') tag = tag.replace('lang="fr"', 'lang="en"').replace(/data-english="\.\/en\/([^"]*)"/, 'data-french="../$1"');
    if (entry.switch) tag = tag.replace('hreflang="en"', 'hreflang="fr"').replace(/\slang="en"/, ' lang="fr"');
    for (const attribute of ['href', 'src', 'content']) {
      if (attribute !== 'content' || /property="og:url"/.test(tag)) tag = address(tag, attribute);
    }
    if (name === 'meta' && /property="og:locale/.test(tag)) {
      tag = set(tag, 'content', value(tag, 'content') === 'fr_FR' ? 'en_US' : 'fr_FR');
    }
    const texts = name === 'meta' && /(name="description"|property="og:(title|description|image:alt)")/.test(tag)
      ? ['content'] : ['aria-label', 'alt', 'placeholder', 'title'];
    for (const attribute of texts) {
      const from = value(tag, attribute);
      const found = from && say(from);
      if (found) tag = set(tag, attribute, encode(found).replace(/"/g, '&quot;'));
    }
    return tag;
  }
  const out = html.replace(token, piece => {
    if (piece.startsWith('<!')) return piece;
    if (/^<(script|style)\b/i.test(piece)) {
      const head = /^<[^>]*>/.exec(piece)[0];
      const tag = start(head);
      open.pop();
      return tag + piece.slice(head.length);
    }
    if (piece.startsWith('</')) {
      const name = /^<\/([\w-]+)/.exec(piece)[1].toLowerCase();
      const at = open.findLastIndex(tag => tag.name === name);
      if (at !== -1) open.length = at;
      return piece;
    }
    if (piece.startsWith('<') && piece.length > 1) return start(piece);
    const core = piece.trim();
    if (!core || within(tag => tag.silent)) return piece;
    const found = say(core);
    return found ? piece.replace(core, () => encode(found)) : piece;
  });
  return { html: out, missing: [...new Set(missing)], code: [...new Set(code)] };
}

// The availability label is static, including when JavaScript is disabled.
export function toolLabels(html, upcoming = planned) {
  return html.replace(/<div class="logos">[\s\S]*?<\/div>/, strip =>
    strip.replace(/<\/svg>([^<]+)(?:<small> Bientôt<\/small>)?<\/span>/g,
      (_, name) => `</svg>${name}${upcoming.has(name) ? '<small> Bientôt</small>' : ''}</span>`));
}

export async function build() {
  const words = await shared(), built = {}, missing = [], code = [];
  for (const page of pages) {
    const source = await readFile(resolve(root, 'web', page), 'utf8');
    const result = english(page === 'index.html' ? toolLabels(source) : source, words);
    built[page] = result.html;
    missing.push(...result.missing);
    code.push(...result.code);
  }
  return { built, missing: [...new Set(missing)], code: [...new Set(code)] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { built, missing, code } = await build();
  const home = resolve(root, 'web/index.html'), french = await readFile(home, 'utf8');
  if (process.argv.includes('--missing')) {
    console.log(JSON.stringify({ missing, code }, null, 1));
  } else if (missing.length) {
    console.error(`No English for:\n${missing.map(text => `  ${JSON.stringify(text)}`).join('\n')}`);
    process.exitCode = 1;
  } else if (process.argv.includes('--check')) {
    if (french !== toolLabels(french)) { console.error('Tool labels are out of date: run node scripts/english.mjs'); process.exitCode = 1; }
    for (const page of pages) {
      const current = await readFile(resolve(root, 'web/en', page), 'utf8').catch(() => '');
      if (current !== built[page]) { console.error(`web/en/${page} is out of date: run node scripts/english.mjs`); process.exitCode = 1; }
    }
  } else {
    if (french !== toolLabels(french)) await writeFile(home, toolLabels(french));
    await mkdir(resolve(root, 'web/en'), { recursive: true });
    for (const page of pages) await writeFile(resolve(root, 'web/en', page), built[page]);
    console.log(`web/en: ${pages.join(', ')}`);
  }
}
