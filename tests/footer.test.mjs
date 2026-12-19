// The footer lies over the end of the page. With its links it must still leave the last button free,
// at every width and in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

test('footer: its links fit under the last button, in one row on a wide screen', { timeout: 90000 }, async t => {
  const page = await browser(); t.after(() => page.close());
  await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const tag of ['fr-FR', 'en-US']) {
    for (const width of [320, 360, 390, 760, 761, 980, 981, 1440]) {
      await page.viewport(width);
      await page.load({ language: { languages: [tag], language: tag } });
      const seen = await page.evaluate(`(() => {
        scrollTo(0, document.documentElement.scrollHeight);
        const box = element => element.getBoundingClientRect(), links = [...document.querySelectorAll('footer a')];
        return {
          language: document.documentElement.lang,
          free: Math.round(box(document.querySelector('footer')).top - box(document.querySelector('.outro .button')).bottom),
          rows: new Set(links.map(link => Math.round((box(link).top + box(link).bottom) / 2))).size,
          outside: links.filter(link => box(link).left < 0 || box(link).right > innerWidth || box(link).bottom > innerHeight).map(link => link.innerText),
          small: links.slice(1).filter(link => box(link).height < 24).map(link => link.innerText),
          names: links.map(link => link.innerText.replace(/\\s+/g, ' ').trim()),
          ends: [links[0].className, document.querySelector('footer a:last-child').getAttribute('href')],
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      })()`);
      const label = `${tag}, ${width}px`;
      assert.equal(seen.language, tag.slice(0, 2), label);
      assert.ok(seen.free >= 24, `${label}: ${seen.free}px between the button and the footer`);
      assert.equal(seen.rows <= (width > 980 ? 1 : 4), true, `${label}: ${seen.rows} rows`);
      assert.deepEqual([seen.outside, seen.small, seen.overflow], [[], [], false], label);
      assert.deepEqual(seen.ends, ['brand', '#top'], label);
      assert.equal(seen.names.length, 8, label);
      assert.equal(seen.names.at(-2), tag === 'fr-FR' ? 'English' : 'Français', label);
    }
  }
  assert.deepEqual(page.external, []); assert.deepEqual(page.errors, []);
});
