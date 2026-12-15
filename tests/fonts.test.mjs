import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

for (const font of ['geist', 'mono']) {
  test(`local ${font} font is a complete WOFF2`, async () => {
    const file = await readFile(new URL(`../web/fonts/${font}.woff2`, import.meta.url));
    assert.equal(file.subarray(0, 4).toString('ascii'), 'wOF2');
    assert.equal(file.readUInt32BE(8), file.length);
    assert.ok(file.readUInt16BE(12) > 0);
  });
}
