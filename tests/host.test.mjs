// What surrounds the pages on the host: the response headers, the page for a missing address,
// the icons and the files that crawlers ask for by name.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { headers } from '../scripts/host.mjs';

const read = file => readFile(`web/${file}`, 'utf8');
const sent = path => Object.fromEntries(headers(path).map(({ key, value }) => [key, value]));
const pages = ['index.html', 'docs.html', 'en/index.html', 'en/docs.html', '404.html'];

test('every address gets the protective headers, and the console keeps the policy of its own page', async () => {
  for (const path of ['/', '/en/', '/docs.html', '/en/docs.html', '/nowhere', '/social-preview.jpg', '/console/', '/console/assets/app.js']) {
    const reply = sent(path);
    assert.equal(reply['X-Content-Type-Options'], 'nosniff', path);
    assert.equal(reply['X-Frame-Options'], 'DENY', path);
    assert.equal(reply['Referrer-Policy'], 'strict-origin-when-cross-origin', path);
    assert.equal(reply['Cross-Origin-Opener-Policy'], 'same-origin', path);
    assert.match(reply['Permissions-Policy'], /camera=\(\).*geolocation=\(\).*microphone=\(\)/, path);
    assert.equal('Content-Security-Policy' in reply, !path.startsWith('/console/'), path);
  }
  assert.match(await read('console/index.html'), /<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
});

test('the policy lets the site load its own files and nothing else', () => {
  const policy = Object.fromEntries(sent('/')['Content-Security-Policy'].split('; ').map(rule => [rule.split(' ')[0], rule.split(' ').slice(1)]));
  assert.deepEqual(policy['default-src'], ["'none'"]);
  for (const kind of ['style-src', 'font-src', 'connect-src']) assert.deepEqual(policy[kind], ["'self'"], kind);
  assert.deepEqual(policy['img-src'], ["'self'", 'data:']);
  assert.equal(policy['script-src'][0], "'self'");
  for (const kind of ['base-uri', 'form-action', 'frame-ancestors']) assert.deepEqual(policy[kind], ["'none'"], kind);
  assert.doesNotMatch(sent('/')['Content-Security-Policy'], /unsafe|\*|https?:/);
});

test('the one script written inside a page is the one the policy names, and no page styles itself inline', async () => {
  const named = [...sent('/docs.html')['Content-Security-Policy'].matchAll(/'sha256-([^']+)'/g)].map(([, hash]) => hash);
  assert.equal(named.length, 1);
  for (const page of pages) {
    const html = await read(page), inside = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, body]) => body);
    assert.equal(inside.length, page.endsWith('docs.html') ? 1 : 0, page);
    for (const body of inside) assert.equal(createHash('sha256').update(body).digest('base64'), named[0], page);
    const scripts = [...html.matchAll(/<script\b([^>]*)>/g)].map(([, attributes]) => attributes);
    assert.equal(scripts.filter(attributes => !attributes).length, inside.length, page);
    for (const attributes of scripts.filter(Boolean)) assert.match(attributes, /\ssrc="\.\.?\/[^"]+\.mjs"$/, page);
    assert.doesNotMatch(html, /\sstyle="|<style\b|\son[a-z]+="|<base\b|<iframe\b|<form\b/, page);
  }
});

test('a missing address gets a page of the site that reads from any depth, in both languages', async () => {
  const html = await read('404.html');
  assert.match(html, /<meta name="robots" content="noindex">/);
  const addresses = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(([, address]) => address);
  assert.ok(addresses.length >= 5);
  for (const address of addresses) {
    // The page answers for /a/b/c as well: an address relative to it would point nowhere.
    assert.ok(address.startsWith('/'), address);
    assert.ok(existsSync(`web${address.endsWith('/') ? `${address}index.html` : address}`), address);
  }
  assert.match(html, /<html lang="fr">/);
  assert.match(html, /<p lang="en">[^<]+<\/p>/);
  assert.deepEqual([...html.matchAll(/<a class="button[^"]*" href="([^"]+)"/g)].map(([, href]) => href), ['/', '/en/']);
});

test('the icons asked for by name hold the mark at the announced sizes, and every page names them', async () => {
  const icon = await readFile('web/favicon.ico');
  assert.deepEqual([0, 2, 4].map(at => icon.readUInt16LE(at)), [0, 1, 3]);
  for (const [index, size] of [16, 32, 48].entries()) {
    const at = 6 + 16 * index, start = icon.readUInt32LE(at + 12);
    assert.equal(icon[at], size);
    assert.equal(icon.toString('latin1', start + 1, start + 4), 'PNG');
    assert.deepEqual([icon.readUInt32BE(start + 16), icon.readUInt32BE(start + 20)], [size, size]);
    assert.equal(start + icon.readUInt32LE(at + 8) <= icon.length, true);
  }
  const touch = await readFile('web/apple-touch-icon.png');
  assert.equal(touch.toString('latin1', 1, 4), 'PNG');
  assert.deepEqual([touch.readUInt32BE(16), touch.readUInt32BE(20)], [180, 180]);
  for (const page of pages) {
    const html = await read(page);
    assert.match(html, /<link rel="icon" href="[./]*\/favicon\.ico" sizes="32x32">/, page);
    assert.match(html, /<link rel="apple-touch-icon" href="[./]*\/apple-touch-icon\.png">/, page);
  }
});

test('crawlers are let in and shown the map of the site', async () => {
  const robots = await read('robots.txt');
  assert.match(robots, /^User-agent: \*\nAllow: \/\n/);
  assert.match(robots, /^Sitemap: https:\/\/zerolux-foundry\.com\/sitemap\.xml$/m);
  assert.match(await read('sitemap.xml'), /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset /);
});
