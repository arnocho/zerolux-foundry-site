// A shared link shows a card: the image it announces must exist, at the announced size.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const site = 'https://zerolux-foundry.com/';

// The size of a JPEG is written in its first frame header, after the tables that open the file.
function size(bytes) {
  for (let at = 2; at < bytes.length;) {
    const marker = bytes[at + 1], length = bytes.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xc2) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
    at += 2 + length;
  }
  throw new Error('No frame header');
}

for (const [file, address, locale] of [['index.html', site, 'fr_FR'], ['docs.html', `${site}docs.html`, 'fr_FR'],
  ['en/index.html', `${site}en/`, 'en_US'], ['en/docs.html', `${site}en/docs.html`, 'en_US']]) {
  test(`${file} announces a card that can be shown`, async () => {
    const html = await readFile(`web/${file}`, 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    const tags = new Map([...head.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)">/g)].map(([, key, value]) => [key, value]));
    assert.equal(tags.get('og:url'), address);
    assert.equal(tags.get('og:locale'), locale);
    assert.equal(tags.get('twitter:card'), 'summary_large_image');
    assert.equal(tags.get('og:description'), tags.get('description'));
    for (const key of ['og:title', 'og:image:alt']) assert.ok(tags.get(key), key);
    // The picture is described in the language of the page that shows it.
    assert.equal(/[éèàç]|\bDu\b/.test(tags.get('og:image:alt')), locale === 'fr_FR');

    // Networks fetch the picture on their own, so its address must be complete.
    const picture = tags.get('og:image');
    assert.ok(picture.startsWith(site), picture);
    const bytes = await readFile(`web/${picture.slice(site.length)}`);
    // Every network reads a JPEG; some refuse the lighter formats.
    assert.equal(tags.get('og:image:type'), 'image/jpeg');
    assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff]);
    assert.deepEqual(size(bytes), ['og:image:width', 'og:image:height'].map(key => Number(tags.get(key))));
    assert.ok(bytes.length < 300_000, 'Some messaging apps skip heavier pictures');
  });
}
