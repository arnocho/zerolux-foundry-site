// The pages are served with a content policy. Here they are used under it, and every refusal is counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

// The test address is not a secure one, so the browser gives it no clipboard: this one stands in.
const probe = `window.refused = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } });
  document.addEventListener('securitypolicyviolation', event => refused.push(event.effectiveDirective + ' ' + (event.blockedURI || 'inline')));`;
const frames = `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 60))))`;

test('policy: the home page and the guides work under the headers of the host, in both languages', { timeout: 120000 }, async t => {
  const page = await browser({ policy: true }); t.after(() => page.close()); await page.viewport(1440);
  await page.command('Page.addScriptToEvaluateOnNewDocument', { source: probe });
  const refused = () => page.evaluate('refused');
  const press = selector => page.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);

  for (const tag of ['fr-FR', 'en-US']) {
    await page.load({ language: { languages: [tag], language: tag } });
    assert.equal(await page.evaluate(`document.documentElement.lang`), tag.slice(0, 2));
    // Walk down the page so that every section starts what it starts when it comes into view.
    const height = await page.evaluate(`document.documentElement.scrollHeight`);
    for (let y = 0; y <= height; y += 700) {
      await page.evaluate(`scrollTo(0, ${y})`);
      await page.evaluate(frames);
    }
    for (const selector of ['#f1', '#f2', '#f0', '#hold', '#hold', '.theme-switch', '#t2', '#t4', '#t1']) {
      await press(selector);
      await page.evaluate(frames);
    }
    assert.equal(await page.evaluate(`document.querySelector('.mist').matches('.painted, .fallback')`), true);
    assert.deepEqual(await page.evaluate(`[...document.fonts].map(font => font.status)`), ['loaded', 'loaded']);
    assert.deepEqual(await refused(), [], tag);

    await press('.guides-head a');
    await page.wait(`document.readyState === 'complete' && !!document.querySelector('article[data-open]') && document.documentElement.classList.contains('paged')`);
    await page.evaluate(frames);
    await page.evaluate(`(() => { const field = document.querySelector('#q'); field.focus(); field.value = 'codex'; field.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.evaluate(frames);
    await page.evaluate(`[...document.querySelectorAll('button')].find(button => button.getClientRects().length && /^(Copier la page|Copy page)$/.test(button.textContent.trim())).click()`);
    await page.evaluate(frames);
    assert.ok((await page.evaluate(`window.copied`)).length > 200);
    await page.evaluate(`location.hash = '#commandes'`);
    await page.wait(`document.querySelector('article[data-open]')?.id === 'commandes'`);
    assert.deepEqual(await refused(), [], `${tag} guides`);
  }

  await t.test('the policy is the one at work: what a page did not ship with is refused', async () => {
    await page.evaluate(`(() => {
      const script = document.createElement('script'); script.textContent = 'window.slipped = true'; document.head.append(script);
      const style = document.createElement('style'); style.textContent = 'body { display: none }'; document.head.append(style);
      const picture = new Image(); picture.src = 'https://elsewhere.test/pixel.png'; document.body.append(picture);
    })()`);
    await page.evaluate(frames);
    assert.equal(await page.evaluate(`window.slipped === true`), false);
    assert.notEqual(await page.evaluate(`getComputedStyle(document.body).display`), 'none');
    assert.deepEqual((await refused()).sort(), ['img-src https://elsewhere.test/pixel.png', 'script-src-elem inline', 'style-src-elem inline']);
  });
  assert.deepEqual(page.external, []); assert.deepEqual(page.errors, []);
});
