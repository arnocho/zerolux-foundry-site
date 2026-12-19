// A reader arrives on the page in the language of their browser, once. After that, the links decide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const origin = 'http://foundry.test';
const prefers = tag => ({ languages: [tag], language: tag });
const shown = `document.readyState === 'complete' && document.documentElement.style.visibility !== 'hidden'`;

test('arrival: an English browser lands on the English twin, and a chosen language is kept', { timeout: 90000 }, async t => {
  const page = await browser({ policy: true }); t.after(() => page.close()); await page.viewport(1440);
  const where = () => page.evaluate(`[document.documentElement.lang, location.pathname + location.search + location.hash]`);
  async function open(path, referrer) {
    await page.command('Page.navigate', { url: origin + path, ...(referrer && { referrer: origin + referrer }) });
    await page.wait(shown);
    return where();
  }
  const follow = async (selector, language) => {
    // The mark stays on the page that is left: the wait ends on the page that replaces it.
    await page.evaluate(`window.leaving = true; document.querySelector(${JSON.stringify(selector)}).click()`);
    await page.wait(`!window.leaving && ${shown} && document.documentElement.lang === '${language}' && !!document.querySelector('header .lang')`);
    return where();
  };

  await t.test('a first visit follows the browser and keeps what the address carried', async () => {
    await page.load({ language: prefers('en-US') });
    assert.equal((await where())[0], 'en');
    assert.deepEqual(await open('/?from=mail#demo'), ['en', '/en/?from=mail#demo']);
    assert.deepEqual(await open('/docs.html#relire'), ['en', '/en/docs.html#relire']);
    await page.wait(`document.querySelector('article[data-open]')?.id === 'relire'`);
    assert.equal(await page.evaluate(`document.title`), 'Review and publish • Foundry Docs');
    assert.deepEqual(await open('/nested/'), ['en', '/nested/en/']);
    // The French address left no entry behind: going back does not bounce the reader forward again.
    assert.equal(await page.evaluate(`navigation.entries().filter(entry => new URL(entry.url).pathname === '/nested/').length`), 0);
  });

  await t.test('the language link wins over the browser, from page to page', async () => {
    await open('/');
    assert.deepEqual(await follow('header .lang', 'fr'), ['fr', '/']);
    assert.equal(await page.evaluate(`document.querySelector('h1').innerText.replace(/\\s+/g, ' ')`), 'Vous écrivez le ticket. Foundry livre le code.');
    assert.deepEqual(await follow('.guides-head a', 'fr'), ['fr', '/docs.html']);
    assert.deepEqual(await follow('header .lang', 'en'), ['en', '/en/docs.html']);
    assert.deepEqual(await follow('header .lang', 'fr'), ['fr', '/docs.html']);
    assert.deepEqual(await follow('header .brand', 'fr'), ['fr', '/']);
    assert.deepEqual(await follow('footer .lang', 'en'), ['en', '/en/']);
    // The reader stays at the same place: the guide they were reading opens in the other language.
    assert.deepEqual(await open('/en/docs.html#commandes'), ['en', '/en/docs.html#commandes']);
    assert.deepEqual(await follow('header .lang', 'fr'), ['fr', '/docs.html#commandes']);
    await page.wait(`document.querySelector('article[data-open]')?.id === 'commandes'`);
    assert.equal(await page.evaluate(`document.title`), 'Commandes • Docs Foundry');
    await page.evaluate(`location.hash = '#relire'`);
    assert.deepEqual(await follow('header .lang', 'en'), ['en', '/en/docs.html#relire']);
  });

  await t.test('the console trial sits outside both languages: leaving it counts as a new arrival', async () => {
    assert.deepEqual(await open('/', '/console/'), ['en', '/en/']);
    assert.deepEqual(await open('/', '/docs.html'), ['fr', '/']);
    assert.deepEqual(await open('/docs.html', '/'), ['fr', '/docs.html']);
  });

  await t.test('a French browser and a crawler stay where they asked to be', async () => {
    for (const robot of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Chrome-Lighthouse']) {
      await page.command('Emulation.setUserAgentOverride', { userAgent: robot });
      assert.deepEqual(await open('/'), ['fr', '/'], robot);
      assert.deepEqual(await open('/docs.html'), ['fr', '/docs.html'], robot);
    }
    await page.command('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' });
    assert.deepEqual(await open('/'), ['en', '/en/']);
    await page.load({ language: prefers('fr-FR') });
    assert.deepEqual(await open('/en/'), ['en', '/en/']);
    assert.deepEqual(await open('/en/docs.html'), ['en', '/en/docs.html']);
    assert.deepEqual(await open('/docs.html'), ['fr', '/docs.html']);
  });

  await t.test('nothing is kept on the device, and the link is there without scripts', async () => {
    await page.load({ language: prefers('en-GB') });
    assert.deepEqual(await page.evaluate(`[localStorage.length, sessionStorage.length, document.cookie]`), [0, 0, '']);
    for (const width of [1440, 375]) {
      await page.viewport(width);
      await page.load({ js: false, language: prefers('en-GB') });
      assert.deepEqual(await page.evaluate(`(() => {
        const link = document.querySelector('header .lang'), box = link.getBoundingClientRect();
        return [document.documentElement.lang, link.getAttribute('href'), link.innerText, box.width > 0 && box.left >= 0 && box.right <= innerWidth];
      })()`), ['fr', './en/', 'EN', true], `width ${width}`);
    }
    // On the narrowest phones the header has no room left: the footer keeps the link.
    await page.viewport(320);
    await page.load();
    assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('.lang')].map(link => link.getClientRects().length > 0)`), [false, true]);
    assert.equal(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`), true);
  });
  assert.deepEqual(page.external, []); assert.deepEqual(page.errors, []);
});
