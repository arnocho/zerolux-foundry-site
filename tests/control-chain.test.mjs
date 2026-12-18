import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browser } from './browser-helper.mjs';

test('the commit is named once, above its three gates in order', async () => {
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  const start = html.indexOf('<section class="rule'), section = html.slice(start, html.indexOf('</section>', start));
  assert.equal(section.match(/<code>07668bf<\/code>/g).length, 1);
  assert.match(section, /<div class="chain">\s*<code>07668bf<\/code>\s*<ol>/);
  assert.deepEqual([...section.matchAll(/<li><h3>([^<]+)<\/h3><p>/g)].map(match => match[1]), ['Testé', 'Relu', 'Fusionné']);
  assert.match(section, /href="https:\/\/github\.com\/arnocho\/zerolux-foundry-site\/pull\/24"/);
});

function layout() {
  const box = element => {
    const r = element.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY };
  };
  const one = selector => box(document.querySelector(selector)), gates = [...document.querySelectorAll('.chain li')];
  return { panel: one('.rule-panel'), claim: one('.rule-head'), card: one('.chain'), commit: one('.chain code'),
    origin: one('.origin'), gates: gates.map(box),
    texts: [...document.querySelectorAll('.rule-panel :is(h2, h3, p, code)')].map(box),
    // The marks and the thread are drawn, not written: a disc per gate, a line under all but the last.
    discs: gates.map(gate => getComputedStyle(gate, ':before').borderRadius),
    threads: gates.map(gate => getComputedStyle(gate, ':after').content !== 'none'),
    fits: document.documentElement.scrollWidth <= innerWidth };
}

for (const language of ['fr-FR', 'en-US']) {
  test(`the card sits beside the claim on wide screens and under it on narrow ones (${language})`, { timeout: 90000 }, async () => {
    const page = await browser();
    try {
      for (const width of [320, 390, 760, 900, 901, 1440]) {
        await page.viewport(width);
        await page.load({ prefix: '/nested/', language: { languages: [language], language } });
        const { panel, claim, card, commit, origin, gates, texts, discs, threads, fits } = await page.evaluate(`(${layout})()`);
        assert.equal(fits, true, `${width}: no sideways scrolling`);
        for (const text of texts) {
          assert.ok(text.left >= panel.left && text.right <= panel.right && text.top >= panel.top && text.bottom <= panel.bottom,
            `${width}: every text stays inside the panel`);
        }
        if (width > 900) {
          assert.ok(card.left >= claim.right, `${width}: the card is beside the claim`);
          assert.ok(origin.top >= claim.bottom && origin.right <= card.left, `${width}: the link stays under the claim`);
        } else {
          assert.ok(card.top >= claim.bottom, `${width}: the card is under the claim`);
          assert.ok(origin.top >= card.bottom, `${width}: the link closes the panel`);
        }
        assert.ok(commit.top >= card.top && commit.bottom <= gates[0].top, `${width}: the commit opens the card`);
        for (let i = 1; i < gates.length; i++) {
          assert.ok(gates[i].top >= gates[i - 1].bottom - .5 && gates[i].left === gates[0].left, `${width}: the gates follow each other downwards`);
        }
        assert.deepEqual(discs, ['50%', '50%', '50%']);
        assert.deepEqual(threads, [true, true, false], 'The thread stops at the merge');
      }
      assert.deepEqual(page.external, []);
      assert.deepEqual(page.errors, []);
    } finally { await page.close(); }
  });
}
