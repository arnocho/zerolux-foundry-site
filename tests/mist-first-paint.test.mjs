import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browser } from './browser-helper.mjs';

const call = (fn, ...args) => `(${fn})(${args.map(arg => JSON.stringify(arg)).join(',')})`;
// Only the mist is compared: the title changes its last word, and the grain comes with the canvases.
const bare = 'header, .hero > :not(.mist) { visibility: hidden !important; } .mist .grain { display: none !important; }';
const gradientOnly = '.hero .mist { --mist-picture: none !important; } .hero .mist canvas { display: none !important; }';
function prepare(css) {
  // Measure the poster and its canvases independently of the hero's entrance.
  window.dispatchEvent(new Event('resize'));
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  const mist = document.querySelector('.hero .mist');
  // Back to the pose each layer holds at the moment it appears.
  for (const motion of mist.getAnimations({ subtree: true })) {
    if (motion.transitionProperty) motion.finish();
    else { motion.pause(); motion.currentTime = 0; }
  }
  return mist.matches('.painted:not(.fallback)');
}
// Mean distance between two screenshots, per colour channel, on a scale of 255.
async function apart(...shots) {
  const [first, second] = await Promise.all(shots.map(async data => {
    const picture = new Image();
    picture.src = 'data:image/png;base64,' + data;
    await picture.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
    const context = canvas.getContext('2d');
    context.drawImage(picture, 0, 0);
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  }));
  let sum = 0;
  for (let i = 0; i < first.length; i++) if (i % 4 !== 3) sum += Math.abs(first[i] - second[i]);
  return sum / (first.length * .75);
}
const shot = async page => (await page.command('Page.captureScreenshot', { format: 'png' })).data;

for (const motion of ['no-preference', 'reduce']) {
  test(`the first paint already shows the finished mist at rest (motion: ${motion})`, { timeout: 90000 }, async () => {
    const page = await browser();
    try {
      await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
      for (const width of [390, 1440]) {
        await page.viewport(width);
        // Without any script: what a visitor is shown before the mist can be computed.
        await page.load({ js: false, prefix: '/nested/' });
        await page.evaluate(call(prepare, bare));
        const first = await shot(page);
        await page.load({ prefix: '/nested/' });
        assert.equal(await page.evaluate(call(prepare, bare)), true, 'The mist is computed');
        const finished = await shot(page);
        await page.evaluate(call(prepare, gradientOnly));
        const gradient = await shot(page);
        const change = await page.evaluate(call(apart, first, finished));
        const without = await page.evaluate(call(apart, gradient, finished));
        // Measured at 1.5 against 15 for a bare gradient, and 2.7 with the picture of the other pose.
        assert.ok(change < 2, `The finished mist takes over without a visible change (${change})`);
        assert.ok(without > 7.5, `The same check sees the mist arrive over a bare gradient (${without})`);
      }
      assert.deepEqual(page.external, []);
      assert.deepEqual(page.errors, []);
    } finally { await page.close(); }
  });
}

test('the picture travels with the first stylesheets and keeps the gradient beneath it', async () => {
  const read = name => readFile(new URL(`../web/${name}`, import.meta.url), 'utf8');
  const [html, page, mist] = await Promise.all(['index.html', 'page.css', 'mist.css'].map(read));
  assert.match(html, /<link rel="stylesheet" href="\.\/mist\.css">/);
  assert.ok(html.indexOf('./mist.css') < html.indexOf('<script type="module"'), 'Before any script');
  assert.match(page, /\.mist \{[^}]*background: var\(--mist-picture, none\)[^;]*radial-gradient/);
  assert.equal(mist.match(/url\(data:image\/webp;base64,/g).length, 2, 'One picture per resting pose');
  assert.doesNotMatch(mist, /url\((?!data:)/, 'Nothing to fetch before the mist shows');
  assert.ok(Buffer.byteLength(mist) < 10000, 'The picture stays light: it delays the first paint');
});
