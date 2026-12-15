import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const labels = ['Captures', 'Tests', 'Revue'];
const tabs = ['shots-tab', 'checks-tab', 'review-tab'];
const panels = ['shots', 'checks', 'verdict'];
const $ = selector => `document.querySelector(${JSON.stringify(selector)})`;

test('console: accessible comparison, stable panels, keyboard, links and privacy offline', { timeout: 110000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  const selected = async index => {
    assert.deepEqual(await value(`(() => {
      const section = document.querySelector('#console');
      const unique = id => !!id && [...document.querySelectorAll('[id]')].filter(e => e.id === id).length === 1;
      const list = section.querySelector('[role=tablist]');
      return {
        list: [section.querySelectorAll('[role=tablist]').length, list?.getAttribute('aria-label')],
        tabs: [...section.querySelectorAll('[role=tab]')].map(tab => {
          const id = tab.getAttribute('aria-controls'), panel = document.getElementById(id);
          return [tab.textContent.trim(), tab.tagName, tab.type, unique(tab.id), tab.parentElement === list,
            tab.getAttribute('aria-selected'), tab.tabIndex, id, unique(id), section.contains(panel),
            panel?.getAttribute('role'), panel?.getAttribute('aria-labelledby') === tab.id,
            panel?.hidden, panel?.inert, panel?.tabIndex,
            !!panel && getComputedStyle(panel).visibility === 'visible' && getComputedStyle(panel).display !== 'none'];
        }),
        panels: section.querySelectorAll('[role=tabpanel]').length,
      };
    })()`), {
      list: [1, 'Détails de la modification'],
      tabs: labels.map((label, i) => [label, 'BUTTON', 'button', true, true, String(i === index),
        i === index ? 0 : -1, panels[i], true, true, 'tabpanel', true, i !== index, i !== index, 0, i === index]),
      panels: 3,
    });
    assert.equal(await value(`(() => {
      const panel = document.getElementById('${panels[index]}'), r = panel.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) return true;
      return panel.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })()`), true, 'active panel is on top');
    const { nodes } = await page.command('Accessibility.getFullAXTree');
    const visible = nodes.filter(n => n.role?.value === 'tabpanel');
    assert.deepEqual(visible.map(n => n.name?.value), [labels[index]]);
    for (const [i, label] of labels.entries()) {
      const tab = nodes.find(n => n.role?.value === 'tab' && n.name?.value === label);
      assert.ok(tab, label);
      assert.equal(tab.properties.find(p => p.name === 'selected').value.value, i === index);
    }
  };
  const click = async index => {
    await value(`${$(`#${tabs[index]}`)}.scrollIntoView({block: 'center'})`);
    const point = await value(`(() => { const r = ${$(`#${tabs[index]}`)}.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.command('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  };
  const active = () => value('document.activeElement.id');
  const links = async () => {
    assert.deepEqual(await value(`[...document.querySelectorAll('a[href^="#"], use')].filter(e => {
      const id = e.getAttribute('href').slice(1);
      return !id || [...document.querySelectorAll('[id]')].filter(n => n.id === id).length !== 1;
    }).map(e => e.getAttribute('href'))`), []);
    assert.deepEqual(await value(`[...document.querySelectorAll('#links a')].map(e => [e.textContent, e.getAttribute('href')])`),
      [['Démo', '#demo'], ['Fonctionnalités', '#fonctionnalites'], ['Console', '#console']]);
    assert.equal(await value(`${$('.outro a')}.getAttribute('href')`), 'https://github.com/arnocho/zerolux-foundry');
    assert.equal(await value(`[...document.querySelectorAll('a')].every(e => {
      const href = e.getAttribute('href');
      return href?.startsWith('#') || (href === 'https://github.com/arnocho/zerolux-foundry' &&
        e.target === '_blank' && ['noopener', 'noreferrer'].every(token => e.relList.contains(token)));
    })`), true);
  };
  await page.command('Accessibility.enable');
  await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.viewport(1440);
  await page.load();

  await t.test('captures show the added dark switch; reports and approval belong to their panels', async () => {
    await selected(0);
    assert.equal(await value(`${$('#proof-h')}.textContent.replace(/\\s+/g, ' ').trim()`), 'Voyez ce qui a changé.');
    assert.equal(await value(`${$('.legend')}.textContent`), 'Exemple interactif');
    assert.deepEqual(await value(`[...document.querySelectorAll('#shots .mini > span')].map(e => e.textContent)`), ['Avant', 'Après']);
    assert.deepEqual(await value(`[...document.querySelectorAll('#shots .mini-ui')].map(e => ({
      role: e.getAttribute('role'), label: e.getAttribute('aria-label'),
      title: e.querySelector('strong').textContent,
      rows: [...e.querySelectorAll('div')].map(row => row.textContent), switches: e.querySelectorAll('i').length,
    }))`), [
      { role: 'img', label: 'Réglages avant la modification, en thème clair', title: 'Réglages', rows: ['Mon compte', 'Langue'], switches: 0 },
      { role: 'img', label: 'Réglages après la modification, avec l’interrupteur Mode sombre ajouté et activé', title: 'Réglages', rows: ['Mon compte', 'Langue', 'Mode sombre'], switches: 1 },
    ]);
    assert.deepEqual(await value(`[...document.querySelectorAll('#shots .mini-ui')].map(e => getComputedStyle(e).backgroundColor)`),
      ['rgb(255, 255, 255)', 'rgb(48, 48, 53)']);
    await click(1); await selected(1);
    assert.deepEqual(await value(`[...document.querySelectorAll('#checks .test-report')].map(e => e.textContent)`),
      ['Tests du projetRéussis', 'Tests indépendantsRéussis', 'Affichage mobileValidé']);
    await click(2); await selected(2);
    assert.equal(await value(`${$('#verdict strong')}.textContent`), 'Code approuvé');
    assert.equal(await value(`${$('#verdict p')}.textContent`), 'Un second agent a relu la version testée. Aucun point bloquant.');
    assert.equal(await value(`[...document.querySelectorAll('#console svg')].every(e => e.getAttribute('aria-hidden') === 'true')`), true);
    assert.doesNotMatch(await value(`${$('#console')}.textContent`), /#\d+|https?:|@/);
  });

  await t.test('every click, Enter and Space transition, including repeated activation, preserves focus', async () => {
    for (const key of ['click', 'Enter', ' ']) {
      for (let from = 0; from < 3; from++) {
        for (let to = 0; to < 3; to++) {
          await click(from);
          if (key === 'click') await click(to);
          else {
            await value(`${$(`#${tabs[to]}`)}.focus()`);
            await page.key(key, key === ' ' ? 'Space' : key);
          }
          await selected(to);
          assert.equal(await active(), tabs[to]);
          if (key !== 'click') {
            assert.equal(await value('document.activeElement.matches(":focus-visible")'), true);
            assert.equal(await value('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
          }
        }
      }
    }
  });

  await t.test('arrows wrap, Home/End reach endpoints, Tab and Shift+Tab traverse only the active panel', async () => {
    for (let from = 0; from < 3; from++) {
      for (const [key, to] of [['ArrowLeft', (from + 2) % 3], ['ArrowRight', (from + 1) % 3], ['Home', 0], ['End', 2]]) {
        await click(from);
        const scroll = await value('scrollY');
        await page.key(key); await selected(to);
        assert.equal(await active(), tabs[to]);
        assert.equal(await value('scrollY'), scroll);
      }
      await click(from);
      await page.key('Tab'); assert.equal(await active(), panels[from]);
      assert.equal(await value('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
      await page.key('Tab', 'Tab', 8); assert.equal(await active(), tabs[from]);
      await page.key('Tab', 'Tab', 8);
      assert.equal(await value('document.activeElement.closest("#console") === null'), true);
      await page.key('Tab'); assert.equal(await active(), tabs[from]);
      await page.key('Tab'); await page.key('Tab');
      assert.equal(await value('document.activeElement === document.querySelector(".outro a")'), true);
      await page.key('Tab', 'Tab', 8); assert.equal(await active(), panels[from]);
      for (const other of panels.filter((_, i) => i !== from)) {
        await value(`${$(`#${other}`)}.focus()`);
        assert.equal(await active(), panels[from]);
      }
    }
  });

  await t.test('all panels fit at mobile, tablet, desktop and nearby widths without moving surrounding content', async () => {
    for (const width of [280, 320, 365, 435, 500, 760, 768, 930, 1100, 1440]) {
      await page.viewport(width);
      const geometry = () => value(`[...document.querySelectorAll('.comparison, .console-window, .proof-body, .outro')].map(e => {
        const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height];
      })`);
      const before = await geometry();
      for (let i = 0; i < 3; i++) {
        await click(i); await selected(i);
        assert.deepEqual(await geometry(), before, `${width}: panel ${i} moved`);
        assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true);
        assert.deepEqual(await value(`(() => {
          const root = document.querySelector('#console');
          return [...root.querySelectorAll('*')].filter(e => {
            if (e instanceof SVGElement || getComputedStyle(e).visibility !== 'visible') return false;
            const r = e.getBoundingClientRect();
            return r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1;
          }).map(e => e.id || e.className);
        })()`), [], `${width}: panel ${i} overflow`);
        assert.deepEqual(await value(`(() => {
          const walker = document.createTreeWalker(document.querySelector('#console'), NodeFilter.SHOW_TEXT), bad = [];
          while (walker.nextNode()) {
            const node = walker.currentNode, parent = node.parentElement;
            if (!node.textContent.trim() || getComputedStyle(parent).visibility !== 'visible') continue;
            const range = document.createRange(); range.selectNodeContents(node);
            const bounds = parent.getBoundingClientRect();
            if (parseFloat(getComputedStyle(parent).fontSize) < 12 || [...range.getClientRects()].some(r =>
              r.left < bounds.left - 1 || r.right > bounds.right + 1)) bad.push(node.textContent);
          }
          return bad;
        })()`), [], `${width}: panel ${i} unreadable text`);
        if (i === 0) {
          assert.equal(await value(`(() => {
            const [a, b] = [...document.querySelectorAll('#shots .mini-ui')].map(e => e.getBoundingClientRect());
            return a.right < b.left && a.top === b.top && a.height === b.height;
          })()`), true);
        }
        if (i > 0) {
          assert.equal(await value(`[...document.querySelectorAll('#${panels[i]} .icon, #${panels[i]} .verdict-icon')].every(e => {
            const r = e.getBoundingClientRect(); return r.width > 0 && Math.abs(r.width - r.height) < 1;
          })`), true, `${width}: panel ${i} distorted status icon`);
        }
        if ([320, 768, 1440].includes(width)) {
          await value(`${$('#console')}.scrollIntoView({block: 'center'})`);
          const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
          const png = Buffer.from(data, 'base64');
          assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
          assert.equal(png.readUInt32BE(16), width);
          assert.equal(png.readUInt32BE(20), 900);
        }
      }
    }
  });

  await t.test('ARIA verifier rejects absent, ambiguous, swapped and unrelated associations for every panel', async () => {
    await page.load(); await selected(0);
    const baseline = await value('document.body.innerHTML');
    for (let i = 0; i < 3; i++) {
      for (const mutation of [
        `tab.removeAttribute('aria-controls')`, `tab.setAttribute('aria-controls', '')`,
        `tab.setAttribute('aria-controls', 'missing')`, `tab.setAttribute('aria-controls', 'demo')`,
        `tab.setAttribute('aria-controls', '${panels[(i + 1) % 3]}')`,
        `tab.setAttribute('aria-controls', panel.id + ' ' + panel.id)`,
        `panel.removeAttribute('aria-labelledby')`, `panel.setAttribute('aria-labelledby', '')`,
        `panel.setAttribute('aria-labelledby', 'missing')`, `panel.setAttribute('aria-labelledby', 'proof-h')`,
        `panel.setAttribute('aria-labelledby', '${tabs[(i + 1) % 3]}')`,
        `panel.setAttribute('aria-labelledby', tab.id + ' ' + tab.id)`,
        `tab.removeAttribute('id')`, `panel.removeAttribute('id')`,
        `tab.before(tab.cloneNode(true))`, `panel.before(panel.cloneNode(true))`,
        `document.body.prepend(Object.assign(document.createElement('div'), { id: panel.id }))`,
        `document.body.append(Object.assign(document.createElement('div'), { id: tab.id }))`,
        `panel.removeAttribute('role')`, `tab.removeAttribute('role')`,
        `panel.hidden = !panel.hidden`, `panel.inert = !panel.inert`,
        `tab.setAttribute('aria-selected', '${i !== 0}')`, `tab.tabIndex = ${i === 0 ? -1 : 0}`,
        `panel.style.visibility = '${i === 0 ? 'hidden' : 'visible'}'`,
      ]) {
        await selected(0); // Prove the control before each isolated mutation.
        await value(`{ const tab = document.getElementById('${tabs[i]}'), panel = document.getElementById('${panels[i]}'); ${mutation}; }`);
        await assert.rejects(() => selected(0), undefined, `${i}: ${mutation}`);
        await value(`document.body.innerHTML = ${JSON.stringify(baseline)}`);
      }
    }
    await selected(0); await page.load();
  });

  await t.test('link checks isolate destinations from incidental sample text and reject near misses', async () => {
    await links();
    await value(`${$('#verdict p')}.textContent += ' Exemple https://example.invalid/#console';`);
    await links(); // Unrelated example text is not a link.
    const baseline = await value('document.body.innerHTML');
    for (const mutation of [
      `${$('#links a:last-child')}.removeAttribute('href')`,
      `${$('#links a:last-child')}.setAttribute('href', '#consol')`,
      `${$('#links a:last-child')}.setAttribute('href', '#demo')`,
      `${$('#console')}.removeAttribute('id')`,
      `${$('#console')}.after(Object.assign(document.createElement('div'), {id: 'console'}))`,
      `${$('.outro a')}.setAttribute('href', 'https://github.com/arnocho/zerolux-foundry-other')`,
      `${$('.outro a')}.removeAttribute('href')`, `${$('.outro a')}.removeAttribute('rel')`,
      `${$('.outro a')}.setAttribute('rel', 'noopener')`,
      `${$('#shots use')}.setAttribute('href', '#missing-symbol')`,
    ]) {
      await links(); await value(mutation);
      await assert.rejects(links, undefined, mutation);
      await value(`document.body.innerHTML = ${JSON.stringify(baseline)}`);
    }
    await links();
  });

  await t.test('root and subdirectory work without storage, with reduced motion and unavailable canvas', async () => {
    for (const prefix of ['/', '/nested/']) {
      await page.load({ prefix, setup: `
        HTMLCanvasElement.prototype.getContext = () => null;
        for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
          Object.defineProperty(window, name, { get() { throw new Error('Storage accessed'); } });
        }
        Object.defineProperty(document, 'cookie', {
          get() { throw new Error('Cookie read'); }, set() { throw new Error('Cookie write'); }
        });
      ` });
      await links();
      for (const motion of ['reduce', 'no-preference']) {
        await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
        for (let i = 0; i < 3; i++) { await click(i); await selected(i); }
        assert.equal(await value(`${$('#console')}.getAnimations({subtree: true}).length`), 0);
      }
      assert.ok(page.resources.includes(prefix + 'console.css'));
      assert.ok(page.resources.includes(prefix + 'console.mjs'));
      assert.match(await value(`getComputedStyle(${$('.mist')}).backgroundImage`), /radial-gradient/);
      const dark = await value(`${$('.theme-switch')}.getAttribute('aria-checked') === 'true'`);
      await value(`${$('.theme-switch')}.click()`);
      assert.equal(await value(`${$('.theme-switch')}.getAttribute('aria-checked')`), String(!dark));
      await selected(2);
    }
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
    await page.viewport(320); await page.load({ js: false });
    assert.equal(await value(`getComputedStyle(${$('#shots')}).visibility`), 'visible');
    assert.equal(await value(`getComputedStyle(${$('#checks')}).visibility`), 'hidden');
    await links();
  });
});
