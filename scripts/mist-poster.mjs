// Draws the hero mist at rest for web/mist.css: the picture a visitor sees before any script runs.
// The finished canvases fade in over it, so it has to be redrawn whenever the texture, the two
// layers or the opening pose of their animations change. Run it where the browser checks run
// (Node and a chromium command, no network), from the root of the repository:
//   node scripts/mist-poster.mjs > mist.css && mv mist.css web/mist.css
import { browser } from '../tests/browser-helper.mjs';

// Three screen pixels for one pixel of the picture: the mist holds no finer detail.
const width = 448, height = 292, zoom = 3;
// Only the gradient and the two layers remain, stretched over the screen as they are over the hero.
const alone = `header, .hero > :not(.mist) { visibility: hidden !important; }
  .hero .mist:after, .mist .grain { display: none !important; }
  .hero .mist { --mist-picture: none !important; inset: 0 0 auto; height: 100vh; mask-image: none; }`;
function settle(css) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  const mist = document.querySelector('.hero .mist');
  // Each layer goes back to the pose it holds when it first appears.
  for (const motion of mist.getAnimations({ subtree: true })) {
    if (motion.transitionProperty) motion.finish();
    else { motion.pause(); motion.currentTime = 0; }
  }
  const { x, y } = mist.getBoundingClientRect();
  return { x, y, painted: mist.matches('.painted:not(.fallback)') };
}

const page = await browser();
const pictures = [];
try {
  await page.viewport(width * zoom, height * zoom);
  for (const value of ['no-preference', 'reduce']) {
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    await page.load();
    const { x, y, painted } = await page.evaluate(`(${settle})(${JSON.stringify(alone)})`);
    if (!painted) throw new Error('The mist was not drawn');
    const { data } = await page.command('Page.captureScreenshot', { format: 'webp', quality: 50,
      clip: { x, y, width: width * zoom, height: height * zoom, scale: 1 / zoom } });
    pictures.push(`url(data:image/webp;base64,${data})`);
  }
} finally { await page.close(); }

process.stdout.write(`/* The hero mist at rest, as a picture inside the stylesheet. It is part of the first paint and the
   finished canvases fade in over the same image, so the mist never arrives after the page.
   Drawn by scripts/mist-poster.mjs: redraw it there, never by hand. */
.hero .mist { --mist-picture: ${pictures[0]}; }
/* Without motion the two layers rest in another pose. */
@media (prefers-reduced-motion: reduce) { .hero .mist { --mist-picture: ${pictures[1]}; } }
`);
