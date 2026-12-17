// A shared link shows a card: the image it announces must exist, at the announced size.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const site = 'https://zerolux-foundry.com/';

for (const [file, address] of [['index.html', site], ['docs.html', `${site}docs.html`]]) {
  test(`${file} announces a card that can be shown`, async () => {
    const html = await readFile(`web/${file}`, 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    const tags = new Map([...head.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)">/g)].map(([, key, value]) => [key, value]));
    assert.equal(tags.get('og:url'), address);
    assert.equal(tags.get('twitter:card'), 'summary_large_image');
    assert.equal(tags.get('og:description'), tags.get('description'));
    for (const key of ['og:title', 'og:image:alt']) assert.ok(tags.get(key), key);

    // Networks fetch the picture on their own, so its address must be complete.
    const picture = tags.get('og:image');
    assert.ok(picture.startsWith(site), picture);
    const bytes = await readFile(`web/${picture.slice(site.length)}`);
    assert.equal(tags.get('og:image:type'), 'image/webp');
    assert.equal(bytes.toString('latin1', 8, 16), 'WEBPVP8 ');
    const size = [26, 28].map(offset => bytes.readUInt16LE(offset) & 0x3fff);
    assert.deepEqual(size, ['og:image:width', 'og:image:height'].map(key => Number(tags.get(key))));
    assert.ok(bytes.length < 300_000, 'Some messaging apps skip heavier pictures');
  });
}
