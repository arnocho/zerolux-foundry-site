import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { browser } from './browser-helper.mjs';

const repository = 'https://github.com/arnocho/zerolux-foundry';
const copy = ['h1', '.intro p', '#demo h2', '#demo .demoHeading p', '#fonctionnalites h2',
  '#f0', '#a0', '#f1', '#a1', '#f2', '#a2', '#console h2', '#console .copy p', '.outro h2', '.outro a'];
const screenControls = ['header .brand', '.menu', '#links', 'header .repo', '.skip-link',
  '.actions a', '#f0', '#f1', '#f2', '#hold', '.theme-switch', '[role=tab]', '.outro a'];
const removed = ['header', '.skip-link', '.mist', 'canvas', '.actions', '.tools', '.story',
  '.lab', '.comparison', '.choice-sign', 'footer'];
const compact = text => text.replace(/\s+/gu, '');

function texts(selectors) {
  return selectors.flatMap(selector => [...document.querySelectorAll(selector)].map(e => {
    const clone = e.cloneNode(true);
    clone.querySelectorAll('br').forEach(br => br.replaceWith(' '));
    return clone.textContent.replace(/\s+/gu, ' ').trim();
  }));
}
function screen(selectors) {
  return selectors.flatMap(selector => [...document.querySelectorAll(selector)].map(e => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    return [selector, r.width, r.height, r.width ? r.x + scrollX : 0, r.height ? r.y + scrollY : 0,
      ...['display', 'visibility', 'fontSize', 'color', 'backgroundColor', 'backgroundImage',
        'outlineStyle', 'outlineWidth', 'outlineOffset', 'textDecorationLine'].map(key => s[key])];
  }));
}
function state() {
  return [...document.querySelectorAll('button, [hidden], [role=tabpanel], .choices p, .view, #qstate, #links')]
    .map(e => [e.id || e.className, e.hidden, e.inert, e.tabIndex,
      ...['aria-expanded', 'aria-selected', 'aria-checked'].map(a => e.getAttribute(a)),
      e.id === 'qstate' ? e.textContent : null]);
}
function printLayout(copy, removed) {
  const visible = e => {
    for (let node = e; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    }
    return e.getClientRects().length > 0;
  };
  const failures = [];
  for (const selector of copy) {
    const elements = [...document.querySelectorAll(selector)];
    if (!elements.length) failures.push(`${selector}: missing`);
    for (const e of elements) {
      if (!visible(e)) failures.push(`${selector}: hidden`);
      const s = getComputedStyle(e);
      if (s.color !== 'rgb(0, 0, 0)' || parseFloat(s.fontSize) < 14) failures.push(`${selector}: illegible`);
      const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(walker.currentNode);
        for (const r of range.getClientRects()) {
          if (r.width === 0 || r.height === 0 || r.left < -0.5 || r.right > innerWidth + 0.5) {
            failures.push(`${selector}: outside paper`);
          }
          for (let ancestor = e; ancestor; ancestor = ancestor.parentElement) {
            const a = getComputedStyle(ancestor), box = ancestor.getBoundingClientRect();
            if (['hidden', 'clip', 'scroll', 'auto'].includes(a.overflowY) &&
              (r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5)) failures.push(`${selector}: clipped`);
          }
        }
      }
    }
  }
  for (const selector of removed) {
    if ([...document.querySelectorAll(selector)].some(visible)) failures.push(`${selector}: decoration`);
  }
  for (const e of document.querySelectorAll('*')) {
    for (const pseudo of [null, '::before', '::after']) {
      const s = getComputedStyle(e, pseudo);
      if (s.animationName !== 'none' || s.transitionDuration.split(',').some(t => parseFloat(t) !== 0)) {
        failures.push('motion');
      }
      if (visible(e) && (s.backgroundImage !== 'none' || s.boxShadow !== 'none')) failures.push('ink');
    }
  }
  return failures;
}

// Read Chromium's generated PDF in memory using its embedded Unicode maps.
// This checks actual paginated text, rather than treating print emulation as a PDF.
function pdfPages(data) {
  const objects = new Map([...Buffer.from(data, 'base64').toString('latin1')
    .matchAll(/(\d+) 0 obj\s*([\s\S]*?)endobj/g)].map(([, id, body]) => [id, body]));
  function stream(id) {
    const body = objects.get(id), match = body.match(/stream\r?\n([\s\S]*?)\r?\nendstream/);
    assert.ok(match, `PDF stream ${id}`);
    const bytes = Buffer.from(match[1], 'latin1');
    return (/\/FlateDecode/.test(body) ? inflateSync(bytes) : bytes).toString('latin1');
  }
  const fonts = new Map();
  for (const [id, body] of objects) {
    const reference = body.match(/\/ToUnicode (\d+) 0 R/);
    if (!reference) continue;
    const cmap = stream(reference[1]), map = new Map();
    for (const [, block] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const [, from, to] of block.matchAll(/<([\dA-F]+)>\s*<([\dA-F]+)>/gi)) {
        map.set(parseInt(from, 16), String.fromCharCode(...to.match(/.{4}/g).map(v => parseInt(v, 16))));
      }
    }
    for (const [, block] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const [, from, end, to] of block.matchAll(/<([\dA-F]+)>\s*<([\dA-F]+)>\s*<([\dA-F]+)>/gi)) {
        for (let c = parseInt(from, 16); c <= parseInt(end, 16); c++) {
          map.set(c, String.fromCharCode(parseInt(to, 16) + c - parseInt(from, 16)));
        }
      }
    }
    const codeWidth = cmap.match(/begincodespacerange\s*<([\dA-F]+)>/i)?.[1].length;
    assert.ok(codeWidth, 'PDF character code width');
    fonts.set(id, { map, codeWidth });
  }
  return [...objects.values()].filter(body => /\/Type \/Page\b/.test(body)).map(body => {
    const fontIds = new Map([...body.matchAll(/\/(F\d+) (\d+) 0 R/g)].map(([, name, id]) => [name, id]));
    const content = stream(body.match(/\/Contents (\d+) 0 R/)[1]);
    let font, text = '';
    for (const token of content.matchAll(/\/(F\d+) [\d.]+ Tf|<([\dA-F]+)> Tj|\bET\b/gi)) {
      if (token[1]) font = fonts.get(fontIds.get(token[1]));
      else if (token[2]) {
        assert.ok(font, 'embedded PDF font mapping');
        assert.equal(token[2].length % font.codeWidth, 0, 'complete PDF character codes');
        for (let offset = 0; offset < token[2].length; offset += font.codeWidth) {
          const glyph = parseInt(token[2].slice(offset, offset + font.codeWidth), 16);
          assert.ok(font.map.has(glyph), `mapped glyph ${glyph}`);
          text += font.map.get(glyph);
        }
      } else text += '\n';
    }
    return { text, box: body.match(/\/MediaBox \[([^\]]+)\]/)[1].split(' ').map(Number) };
  });
}
function checkPdf(pages, expected, maxPages = 2) {
  assert.ok(pages.length > 0 && pages.length <= maxPages, `compact pagination: ${pages.length}`);
  for (const page of pages) {
    assert.ok(compact(page.text).length > 40, 'no blank or nearly blank pages');
    assert.ok(Math.abs(page.box[2] - 595.28) < 1 && Math.abs(page.box[3] - 841.89) < 1, 'A4 paper');
  }
  const printed = compact(pages.map(page => page.text).join(' '));
  for (const text of [...expected, repository]) assert.ok(printed.includes(compact(text)), `complete PDF text: ${text}`);
  for (const text of ['Voir la démo', 'Découvrir Foundry', 'Haut de page', 'Mode sombre', 'Reprendre l’inscription']) {
    assert.ok(!printed.includes(compact(text)), `no interactive sample: ${text}`);
  }
}

test('PDF text verification accepts one-byte and two-byte embedded character codes', () => {
  for (const width of [2, 4]) {
    const code = n => n.toString(16).padStart(width, '0');
    const data = Buffer.from(`
1 0 obj << /Type /Font /ToUnicode 2 0 R >> endobj
2 0 obj << >> stream
1 begincodespacerange <${code(0)}> <${'F'.repeat(width)}> endcodespacerange
1 beginbfchar <${code(1)}> <0041> endbfchar
1 beginbfrange <${code(2)}> <${code(3)}> <0042> endbfrange
endstream
endobj
3 0 obj << /Type /Page /MediaBox [0 0 595.28 841.89]
/Resources << /Font << /F1 1 0 R >> >> /Contents 4 0 R >> endobj
4 0 obj << >> stream
/F1 11 Tf <${code(1)}${code(2)}${code(3)}> Tj ET
endstream
endobj`).toString('base64');
    assert.deepEqual(pdfPages(data), [{ text: 'ABC\n', box: [0, 0, 595.28, 841.89] }]);
  }
});

test('print is complete, sober, independent of interactions and screen layout', { timeout: 120000 }, async t => {
  const root = process.cwd(), temporary = await mkdtemp(join(tmpdir(), 'foundry-print-'));
  let page;
  t.after(async () => {
    try { await page?.close(); }
    finally { process.chdir(root); await rm(temporary, { recursive: true, force: true }); }
  });
  const html = await readFile('web/index.html', 'utf8');
  assert.match(html, /href="\.\/console.css"[^>]*>\s*<link rel="stylesheet" href="\.\/print.css" media="print">/);
  await symlink(resolve('web'), join(temporary, 'web'), 'dir');
  process.chdir(temporary);
  page = await browser();
  const run = (fn, ...args) => page.evaluate(`(${fn.toString()})(...${JSON.stringify(args)})`);
  const media = type => page.command('Emulation.setEmulatedMedia', { media: type });
  const layout = async () => assert.deepEqual(await run(printLayout, copy, removed), []);
  const pdf = async () => pdfPages((await page.command('Page.printToPDF', {
    preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false,
  })).data);
  let expected;

  await t.test('first frame and keyboard focus remain identical with or without the print stylesheet', async () => {
    for (const width of [320, 1440]) {
      await page.viewport(width);
      const setup = `document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(() => {
        const selectors = ${JSON.stringify([...copy, ...screenControls])};
        window.firstPrintFrame = (${screen.toString()})(selectors);
        const link = document.querySelector('link[href="./print.css"]'); link.disabled = true;
        window.firstWithoutPrint = (${screen.toString()})(selectors); link.disabled = false;
      }), {once: true});`;
      await page.load({ prefix: '/nested/', setup });
      await page.wait('!!window.firstWithoutPrint');
      assert.deepEqual(await run(() => firstPrintFrame), await run(() => firstWithoutPrint));
      expected = await run(texts, copy);
      assert.ok(expected.includes('Avancez en parallèle'));
      assert.ok(expected.includes('Fixez les règles de fusion'));
      assert.ok(expected.includes('Suspendez un seul ticket'));
      await page.key('Tab');
      assert.equal(await run(() => document.activeElement.matches('.skip-link')), true);
      await page.key('Enter');
      await page.key('Tab');
      assert.equal(await run(() => document.activeElement.matches('.actions a')), true);
      for (const selector of ['#f0', '#f1', '#f2', '[role=tab]', '.outro a']) {
        await run(selector => document.querySelector(selector).focus(), selector);
        assert.equal(await run(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
        const [before, without] = await page.evaluate(`(() => {
          const measure = ${screen.toString()}, selectors = ${JSON.stringify([...copy, ...screenControls])};
          const before = measure(selectors), link = document.querySelector('link[href="./print.css"]');
          link.disabled = true; const without = measure(selectors); link.disabled = false;
          return [before, without];
        })()`);
        assert.deepEqual(without, before);
      }
      const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
      assert.equal(Buffer.from(data, 'base64').readUInt32BE(16), width);
    }
  });

  await t.test('every feature and console selection prints all copy and restores attributes, layout and focus', async () => {
    for (const width of [320, 1440]) {
      await page.viewport(width); await page.load();
      for (const feature of ['f0', 'f1', 'f2']) {
        for (const tab of ['shots-tab', 'checks-tab', 'review-tab']) {
          await run((feature, tab) => {
            document.getElementById(feature).click(); document.getElementById(tab).click();
            document.getElementById('hold').click(); document.getElementById(feature).focus();
          }, feature, tab);
          // Finish the screen-only reveal before comparing return-to-screen geometry.
          await run(() => Promise.all(document.querySelector('.choices').getAnimations({ subtree: true }).map(a => a.finished)));
          const beforeState = await run(state), beforeScreen = await run(screen, [...copy, ...screenControls]);
          await media('print'); await layout();
          assert.deepEqual(await run(state), beforeState);
          checkPdf(await pdf(), expected);
          assert.equal(await run(() => getComputedStyle(document.querySelector('.outro a'), '::after').content.includes(document.querySelector('.outro a').href)), true);
          await media('screen');
          await run(() => Promise.all(document.querySelector('.choices').getAnimations({ subtree: true }).map(a => a.finished)));
          assert.deepEqual(await run(state), beforeState);
          assert.deepEqual(await run(screen, [...copy, ...screenControls]), beforeScreen);
          assert.equal(await run(() => document.activeElement.id), feature);
        }
      }
    }
  });

  await t.test('first print works offline in a subdirectory without JavaScript, canvas or storage', async () => {
    for (const width of [320, 1440]) {
      for (const js of [false, true]) {
        await page.viewport(width); await media('print');
        await page.load({ prefix: '/nested/', js, setup: `
          HTMLCanvasElement.prototype.getContext = () => { throw new Error('Canvas unavailable'); };
          for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
            Object.defineProperty(window, name, { get() { throw new Error('Storage unavailable'); } });
          }` });
        await layout(); checkPdf(await pdf(), expected);
        assert.ok(page.resources.includes('/nested/print.css'));
        await media('screen');
        assert.equal(await run(() => document.querySelector('#a1').hidden && document.querySelector('#a2').hidden), true);
      }
    }
  });

  await t.test('independent criteria reject hidden text, erased titles, clipping, decoration and pagination near misses', async () => {
    await page.viewport(794); await media('print'); await page.load({ js: false });
    await run(() => { document.querySelector('link[media="print"]').disabled = true; });
    assert.deepEqual(await run(texts, copy), expected, 'unchanged product copy is the control');
    await assert.rejects(layout, { code: 'ERR_ASSERTION' }, 'original screen styles fail print acceptance');
    await run(() => { document.querySelector('link[media="print"]').disabled = false; });
    // Re-enabling a link can reload its stylesheet through the offline driver.
    await page.wait(`!!document.querySelector(${JSON.stringify('link[media="print"]')}).sheet`);
    await layout(); checkPdf(await pdf(), expected);
    // All collapsed and all expanded are valid CSS-only states, including a0.
    for (const hidden of [true, false]) {
      await run(hidden => document.querySelectorAll('.choices p').forEach(p => { p.hidden = hidden; }), hidden);
      await layout(); checkPdf(await pdf(), expected);
      assert.equal(await run(hidden => [...document.querySelectorAll('.choices p')].every(p => p.hidden === hidden), hidden), true);
    }
    await page.load({ js: false });
    const valid = await pdf(); checkPdf(valid, expected);
    for (const text of ['', 'x']) {
      assert.throws(() => checkPdf([...valid, { ...valid[0], text }], expected), { code: 'ERR_ASSERTION' });
    }
    for (const rule of [
      '.feature .choices #a1[hidden] {display:none!important}',
      '#a0 {display:none!important}',
      '.choices button {display:none!important}',
      '#f2 {visibility:hidden!important}',
      '#a1 {height:1px!important; overflow:hidden!important}',
      '#a2 {transform:translateX(900px)}',
      '.outro a {font-size:1pt!important}',
      '.outro:before {content:"";background:linear-gradient(red,blue)!important}',
      '#a0 {animation:feature-reveal 60s infinite!important}',
    ]) {
      await layout();
      await run(rule => { const s = document.createElement('style'); s.id = 'print-fixture'; s.textContent = rule; document.head.append(s); }, rule);
      await assert.rejects(layout, { code: 'ERR_ASSERTION' }, rule);
      await run(() => document.querySelector('#print-fixture').remove());
      await layout();
    }
    for (const rule of [
      '.outro a[href]:after {content:none!important}',
      '.outro a[href]:after {content:"https://github.com/arnocho/zerolux-foundr"!important}',
      '.hero {min-height:3000px!important}',
    ]) {
      checkPdf(await pdf(), expected);
      await run(rule => { const s = document.createElement('style'); s.id = 'print-fixture'; s.textContent = rule; document.head.append(s); }, rule);
      const fixture = await pdf();
      assert.throws(() => checkPdf(fixture, expected), { code: 'ERR_ASSERTION' }, rule);
      await run(() => document.querySelector('#print-fixture').remove());
    }
  });

  await t.test('longer content flows across A4 sheets without losing text or leaving blank pages', async () => {
    await page.load({ js: false }); await media('print');
    const extra = await run(() => {
      const paragraphs = [];
      for (let i = 0; i < 45; i++) {
        const p = document.createElement('p');
        p.textContent = `Complément ${i + 1}. Chaque demande conserve ses contrôles et son espace de travail. Le produit reste lisible sur papier.`;
        document.querySelector('#console .copy').append(p); paragraphs.push(p.textContent);
      }
      return paragraphs;
    });
    await layout();
    const pages = await pdf();
    assert.ok(pages.length > 1);
    checkPdf(pages, [...expected, ...extra], 8);
  });

  await t.test('only the three product descriptions may override hidden, including matching layout containers', async () => {
    await media('screen'); await page.load({ js: false });
    const fixtures = [
      ['.choices', 'p', ''], ['.choices > div', 'p', ''],
      ['.choices', 'div', ''], ['main', 'section', ''],
      ['main', 'div', 'copy'], ['main', 'div', 'intro'],
      ['main', 'div', 'demoHeading'], ['.feature', 'div', 'choices'],
      ['.choices > div', 'button', ''], ['.outro', 'a', 'button'],
    ];
    const markers = await run(fixtures => fixtures.map(([parent, tag, className], i) => {
      const e = document.createElement(tag);
      e.id = `hidden-fixture-${i}`; e.className = className; e.hidden = true;
      e.textContent = `ConfidentialFixture${i}NeverPrint`;
      document.querySelector(parent).append(e);
      return e.textContent;
    }), fixtures);
    const concealed = async () => assert.deepEqual(await run(() =>
      [...document.querySelectorAll('[id^="hidden-fixture-"]')].map(e =>
        [e.hidden, getComputedStyle(e).display])), fixtures.map(() => [true, 'none']));
    // Validate the same controls against unmodified screen behavior first.
    await run(() => { document.querySelector('link[media="print"]').disabled = true; });
    await concealed();
    await run(() => { document.querySelector('link[media="print"]').disabled = false; });
    await page.wait(`!!document.querySelector(${JSON.stringify('link[media="print"]')}).sheet`);
    await concealed(); await media('print'); await concealed();
    const pages = await pdf(); checkPdf(pages, expected);
    for (const marker of markers) {
      assert.ok(!compact(pages.map(p => p.text).join('')).includes(marker));
    }
    // The test must detect the entire class of overbroad hidden overrides.
    for (const selector of ['[hidden]', '.choices p[hidden]', 'main section[hidden]', '.copy[hidden]']) {
      await run(selector => {
        const style = document.createElement('style'); style.id = 'hidden-override';
        style.textContent = `${selector} {display:block!important}`; document.head.append(style);
      }, selector);
      await assert.rejects(concealed, { code: 'ERR_ASSERTION' }, selector);
      await run(() => document.querySelector('#hidden-override').remove());
      await concealed();
    }
    await media('screen'); await concealed();
  });

  await t.test('a single oversized feature can fragment without clipping its end or the repository link', async () => {
    await page.viewport(794); await media('print'); await page.load({ js: false });
    const extra = await run(() => {
      const e = document.querySelector('#a2');
      e.textContent += ' ' + Array.from({ length: 70 }, (_, i) =>
        `Passage ${i + 1}. Les autres tickets continuent pendant cette décision produit.`).join(' ');
      return e.textContent;
    });
    await layout();
    const pages = await pdf();
    assert.ok(pages.length > 1);
    checkPdf(pages, [...expected, extra], 8);
  });

  await t.test('the printed engine URL is exact and belongs to the repository link', async () => {
    await media('screen'); await page.load({ js: false });
    assert.equal(await run(() => document.querySelector('.outro a').href), repository);
    await run(repository => {
      // An unrelated correct URL must not conceal a broken repository label.
      const p = document.createElement('p'); p.textContent = repository;
      document.querySelector('#console .copy').append(p);
    }, repository);
    await media('print');
    const link = async () => assert.deepEqual(await run(() => {
      const e = document.querySelector('.outro a');
      const content = getComputedStyle(e, '::after').content
        .replace(/^"|"$/g, '')
        .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .trim();
      return [e.href, content];
    }), [repository, repository]);
    await link(); checkPdf(await pdf(), expected);
    for (const suffix of ['', '-other', '/issues']) {
      await run(suffix => {
        const style = document.createElement('style'); style.id = 'url-fixture';
        style.textContent = `.outro a[href]::after {content:${JSON.stringify(suffix)}!important}`;
        document.head.append(style);
      }, suffix ? repository + suffix : '');
      await assert.rejects(link, { code: 'ERR_ASSERTION' });
      await run(() => document.querySelector('#url-fixture').remove());
      await link();
    }
  });

  await t.test('native printing preserves an open menu and keyboard-selected console panels', async () => {
    const settle = () => run(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (const width of [320, 1440]) {
      // Clear media emulation so printToPDF can enter print and return itself.
      await media(''); await page.viewport(width); await page.load();
      if (width === 320) {
        await run(() => document.querySelector('.menu').focus());
        await page.key('Enter'); await page.key('Tab');
        assert.equal(await run(() => document.activeElement.matches('#links a')), true);
        const before = await run(state);
        checkPdf(await pdf(), expected); await settle();
        assert.deepEqual(await run(state), before);
        assert.equal(await run(() => document.activeElement.matches('#links a')), true);
        await page.key('Escape');
        assert.equal(await run(() => document.activeElement.matches('.menu')), true);
      }
      await run(() => document.querySelector('#shots-tab').focus());
      for (const id of ['shots', 'checks', 'verdict']) {
        assert.equal(await run(() => document.activeElement.getAttribute('aria-controls')), id);
        await page.key('Tab');
        assert.equal(await run(() => document.activeElement.id), id);
        const before = await run(state);
        checkPdf(await pdf(), expected); await settle();
        assert.deepEqual(await run(state), before);
        assert.equal(await run(() => document.activeElement.id), id);
        await page.key('Tab', 'Tab', 8); await page.key('ArrowRight');
      }
    }
  });

  await t.test('native PDF printing preserves manual themes, focus and scroll after observer delivery', async () => {
    // Unlike persistent print emulation, printToPDF enters and leaves print
    // synchronously. Check the subsequent screen frames, when exits are delivered.
    const settle = () => run(() => new Promise(resolve => {
      let frames = 0;
      const next = () => ++frames === 4 ? resolve() : requestAnimationFrame(next);
      requestAnimationFrame(next);
    }));
    const snapshot = () => run(() => ({
      x: scrollX, y: scrollY,
      focus: document.activeElement.className,
      part: document.querySelector('.story').dataset.part,
      checked: document.querySelector('.theme-switch').getAttribute('aria-checked'),
      running: document.querySelector('.story').classList.contains('is-running'),
    }));
    for (const width of [320, 768, 1440]) {
      await page.viewport(width, 900);
      for (const fallback of [false, true]) {
        for (const reduced of [false, true]) {
          await page.command('Emulation.setEmulatedMedia', {
            media: '',
            features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }],
          });
          for (const dark of [true, false]) {
            // Validate the centered control against the unchanged screen behavior
            // before testing compact print, including partial-visibility near misses.
            const cases = [
              ...(!fallback && !reduced ? [{ enabled: false, position: 'center' }] : []),
              ...['center', 'top', 'bottom'].map(position => ({ enabled: true, position })),
            ];
            for (const { enabled, position } of cases) {
              await page.load({ prefix: '/nested/', setup: fallback ? 'delete window.IntersectionObserver;' : '' });
              await run(enabled => {
                document.querySelector('link[href="./print.css"]').disabled = !enabled;
                document.querySelector('.story').scrollIntoView({ block: 'center' });
              }, enabled);
              await settle();
              await run(dark => {
                const control = document.querySelector('.theme-switch');
                // Always click to establish manual ownership, even if already correct.
                control.click();
                if (control.getAttribute('aria-checked') !== String(dark)) control.click();
                control.focus({ preventScroll: true });
              }, dark);
              await run(position => {
                const r = document.querySelector('.story').getBoundingClientRect();
                if (position === 'top') scrollTo(0, scrollY + r.bottom - 1);
                if (position === 'bottom') scrollTo(0, scrollY + r.top - innerHeight + 1);
              }, position);
              await settle();
              const before = await snapshot(), beforeState = await run(state);
              assert.equal(before.checked, String(dark));
              assert.equal(before.part, dark ? 'dark' : 'light');
              assert.equal(before.running, false);
              assert.equal(before.focus, 'theme-switch');
              assert.ok(before.y > 0);
              for (let repeat = 0; repeat < 2; repeat++) {
                const { data } = await page.command('Page.printToPDF', { preferCSSPageSize: true });
                if (enabled) checkPdf(pdfPages(data), expected);
                await settle();
                const label = JSON.stringify({ width, fallback, reduced, dark, enabled, position, repeat });
                assert.deepEqual(await snapshot(), before, label);
                assert.deepEqual(await run(state), beforeState, label);
              }
            }
          }
        }
      }
    }
    // A compact print must also retain positions beyond the demo, near the end.
    for (const width of [320, 1440]) {
      await page.viewport(width); await page.load();
      await run(() => {
        document.querySelector('.outro a').focus();
        scrollTo(0, document.documentElement.scrollHeight);
      });
      await settle();
      const before = await snapshot();
      checkPdf(await pdf(), expected);
      await settle();
      assert.deepEqual(await snapshot(), before);
    }
  });
  assert.deepEqual(page.external, []);
  assert.deepEqual(page.errors, []);
});
