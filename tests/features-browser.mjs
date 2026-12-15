import test from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser-helper.mjs';

const labels = ['Avancez en parallèle', 'Fixez les règles de fusion', 'Suspendez un seul ticket'];
const $ = selector => `document.querySelector(${JSON.stringify(selector)})`;

test('backlog examples: selection, suspension, access and offline rendering', { timeout: 110000 }, async t => {
  const page = await browser();
  t.after(() => page.close());
  const value = expression => page.evaluate(expression);
  const reduced = async on => page.command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }],
  });
  const selected = async index => {
    assert.deepEqual(await value(`[...document.querySelectorAll('.choices button')].map(b => ({
      label: b.textContent.trim(), type: b.type, expanded: b.getAttribute('aria-expanded'),
      targets: b.getAttribute('aria-controls').trim().split(/\\s+/).map(id => {
        const target = document.getElementById(id);
        return { id, exists: !!target, hidden: target?.hidden,
          visible: !!target?.getClientRects().length, inside: !!target?.closest('#fonctionnalites') };
      })
    }))`), labels.map((label, i) => ({
      label, type: 'button', expanded: String(i === index),
      targets: [`a${i}`, `viz${i}`].map(id => ({ id, exists: true, hidden: i !== index,
        visible: i === index, inside: true })),
    })));
    assert.deepEqual(await value(`[...document.querySelectorAll('.lab .view')].map(e =>
      [e.id, e.getAttribute('role'), e.getAttribute('aria-labelledby')])`),
    [0, 1, 2].map(i => [`viz${i}`, 'group', `f${i}`]));
  };
  const click = async selector => {
    await value(`${$(selector)}.scrollIntoView({block: 'center'})`);
    const point = await value(`(() => { const r = ${$(selector)}.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.command('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  };
  const choose = async i => { await click(`#f${i}`); await selected(i); };
  const holdState = async held => {
    assert.equal(await value(`${$('#qstate')}.textContent`), held ? 'En attente' : 'Prêt');
    assert.equal(await value(`${$('#hold')}.textContent.trim()`), `${held ? 'Reprendre' : 'Suspendre'} l’inscription`);
    assert.equal(await value(`${$('#qstate')}.classList.contains('ready')`), !held);
  };
  await reduced(true);
  await page.viewport(1440);
  await page.load();

  await t.test('branches, dependency, approved review and blocking target change are explicit', async () => {
    await selected(0);
    assert.deepEqual(await value(`[...document.querySelectorAll('#viz0 .work')].map(e =>
      [e.querySelector('b').textContent, e.querySelector('span').textContent])`),
    [['Inscription', 'Développement'], ['Mode sombre', 'Tests en cours'], ['Modifier le profil', 'Attend l’inscription']]);
    assert.equal(await value(`document.querySelectorAll('#viz0 > .branch path').length`), 2);
    assert.match(await value(`${$('#a0')}.textContent`), /attend que le premier soit fusionné/);
    await choose(1);
    assert.deepEqual(await value(`[...document.querySelectorAll('.gateset > div')].map(e => e.textContent)`),
      ['Tests indépendantsRéussis', 'Revue du codeApprouvée', 'Branche cibleModifiée']);
    assert.equal(await value(`${$('.guard')}.textContent`), 'Fusion suspendue avant vérification');
    assert.match(await value(`${$('#a1')}.textContent`), /branche cible change après approbation/);
    assert.equal(await value(`${$('.sample')}.textContent`), 'Simulation');
    assert.doesNotMatch(await value(`${$('#fonctionnalites')}.textContent`), /#\d+|https?:|@/);
    assert.equal(await value(`[...document.querySelectorAll('#fonctionnalites svg')].every(e =>
      e.getAttribute('aria-hidden') === 'true')`), true);
    assert.equal(await value(`[...document.querySelectorAll('use')].every(e =>
      document.getElementById(e.getAttribute('href').slice(1)))`), true);
    assert.equal(await value(`(() => { const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
      return ids.length === new Set(ids).size; })()`), true);
  });

  await t.test('every mouse transition, including repeated selection, keeps exactly one example and description', async () => {
    for (let from = 0; from < 3; from++) {
      for (let to = 0; to < 3; to++) {
        await choose(from); await choose(to);
        assert.equal(await value('document.activeElement.id'), `f${to}`);
      }
    }
    // Nested SVG clicks must activate their native parent button too.
    await value(`${$('#f0 use')}.dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
    await selected(0);
  });

  await t.test('Enter and Space activate all transitions, focus stays visible, Tab skips the hidden suspension control', async () => {
    for (const key of ['Enter', ' ']) {
      for (let from = 0; from < 3; from++) {
        for (let to = 0; to < 3; to++) {
          await choose(from);
          await value(`${$(`#f${to}`)}.focus()`);
          await page.key(key, key === ' ' ? 'Space' : key);
          await selected(to);
          assert.equal(await value('document.activeElement.id'), `f${to}`);
          assert.equal(await value('document.activeElement.matches(":focus-visible")'), true);
          assert.equal(await value('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
        }
      }
    }
    for (let i = 0; i < 3; i++) {
      await choose(i);
      await value(`${$('#f0')}.focus()`);
      await page.key('Tab'); assert.equal(await value('document.activeElement.id'), 'f1');
      await page.key('Tab'); assert.equal(await value('document.activeElement.id'), 'f2');
      await page.key('Tab');
      assert.equal(await value('document.activeElement.id === "hold"'), i === 2);
      if (i === 2) {
        await page.key('Tab', 'Tab', 8);
        assert.equal(await value('document.activeElement.id'), 'f2');
      }
    }
  });

  await t.test('accessible names, expanded state, group labels and live status match each selection', async () => {
    await page.command('Accessibility.enable');
    for (let i = 0; i < 3; i++) {
      await choose(i);
      const { nodes } = await page.command('Accessibility.getFullAXTree');
      for (const [j, label] of labels.entries()) {
        const button = nodes.find(n => n.role?.value === 'button' && n.name?.value === label);
        assert.ok(button, label);
        assert.equal(button.properties.find(p => p.name === 'expanded').value.value, i === j);
        assert.equal(nodes.filter(n => n.role?.value === 'group' && n.name?.value === label).length, Number(i === j));
      }
      const hold = nodes.find(n => n.role?.value === 'button' && n.name?.value === 'Reprendre l’inscription');
      assert.equal(!!hold, i === 2);
    }
    assert.equal(await value(`${$('#hold')}.getAttribute('aria-controls')`), 'qstate');
    const { nodes } = await page.command('Accessibility.getFullAXTree');
    const status = nodes.find(n => n.role?.value === 'status');
    assert.ok(status);
    assert.equal(status.properties.find(p => p.name === 'live').value.value, 'polite');
    assert.equal(status.properties.find(p => p.name === 'atomic').value.value, true);
  });

  await t.test('suspension reverses repeatedly, persists in mounted panels, and leaves other tasks and demo untouched', async () => {
    await value(`window.featureNodes = [...document.querySelectorAll('.lab .view, .choices p, #qstate, #hold')];
      window.featureEvents = 0;
      document.querySelector('#hold').addEventListener('click', () => window.featureEvents++);`);
    const otherTasks = await value(`${$('#viz0')}.innerHTML`);
    const gates = await value(`${$('#viz1')}.innerHTML`);
    const otherQueue = await value(`${$('#viz2 .queue:last-of-type')}.outerHTML`);
    await holdState(true);
    for (const dark of [false, true]) {
      if (await value(`${$('.theme-switch')}.getAttribute('aria-checked') === 'true'`) !== dark) {
        await value(`${$('.theme-switch')}.click()`);
      }
      for (const key of ['Enter', ' ', 'mouse']) {
        for (const held of [false, true]) {
          await choose(2);
          if (key === 'mouse') await click('#hold');
          else {
            await value(`${$('#hold')}.focus()`);
            await page.key(key, key === ' ' ? 'Space' : key);
          }
          await holdState(held);
          assert.equal(await value('document.activeElement.id'), 'hold');
          const { nodes } = await page.command('Accessibility.getFullAXTree');
          assert.ok(nodes.some(n => n.role?.value === 'button' &&
            n.name?.value === `${held ? 'Reprendre' : 'Suspendre'} l’inscription`));
          for (const i of [0, 1, 2]) await choose(i);
          await holdState(held);
          assert.equal(await value(`${$('#viz0')}.innerHTML`), otherTasks);
          assert.equal(await value(`${$('#viz1')}.innerHTML`), gates);
          assert.equal(await value(`${$('#viz2 .queue:last-of-type')}.outerHTML`), otherQueue);
          assert.equal(await value(`${$('.theme-switch')}.getAttribute('aria-checked')`), String(dark));
          assert.equal(await value(`${$('.story')}.dataset.part`), dark ? 'dark' : 'light');
          assert.equal(await value(`featureNodes.every(e => e.isConnected && document.getElementById(e.id) === e)`), true);
        }
      }
    }
    assert.equal(await value('featureEvents'), 12);
  });

  await t.test('320px, intermediate breakpoints, desktop and zoom keep every panel and text within its container', async () => {
    for (const width of [280, 320, 365, 390, 500, 760, 761, 800, 930, 1100, 1440]) {
      await page.viewport(width);
      for (let i = 0; i < 3; i++) {
        await choose(i);
        assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true, `${width}: panel ${i}`);
        assert.deepEqual(await value(`(() => {
          const root = document.querySelector('#fonctionnalites');
          return [...root.querySelectorAll('*')].filter(e => {
            if (!e.getClientRects().length || e instanceof SVGElement) return false;
            const r = e.getBoundingClientRect();
            return r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1;
          }).map(e => e.id || e.className);
        })()`), [], `${width}: panel ${i} clips content`);
        assert.deepEqual(await value(`(() => {
          const root = document.querySelector('#fonctionnalites'), walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          const clipped = [];
          while (walker.nextNode()) {
            const node = walker.currentNode;
            if (!node.textContent.trim() || !node.parentElement.getClientRects().length) continue;
            const range = document.createRange(); range.selectNodeContents(node);
            const bounds = node.parentElement.getBoundingClientRect();
            if ([...range.getClientRects()].some(r => r.left < bounds.left - 1 || r.right > bounds.right + 1)) clipped.push(node.textContent);
          }
          return clipped;
        })()`), [], `${width}: panel ${i} text escapes`);
        if (width >= 320 && i === 0) {
          assert.equal(await value(`(() => {
            const range = document.createRange();
            range.selectNodeContents(document.querySelector('#viz0 .work span').lastChild);
            return range.getClientRects().length;
          })()`), 1, `${width}: development status breaks inside a word`);
        }
      }
    }
    await page.command('Emulation.setDeviceMetricsOverride', {
      width: 320, height: 225, deviceScaleFactor: 4, mobile: false,
    });
    await choose(2); await click('#hold'); await holdState(false);
    assert.equal(await value('document.documentElement.scrollWidth <= innerWidth'), true);
  });

  await t.test('selection verifier rejects missing, wrong and duplicate targets and visible hidden panels', async () => {
    await page.viewport(1440);
    await page.load(); await selected(0);
    const baseline = await value(`${$('#fonctionnalites')}.innerHTML`);
    // Each control fixture first passes unchanged; mutate just one selection criterion.
    for (const mutation of [
      `document.querySelector('#f0').removeAttribute('aria-controls')`,
      `document.querySelector('#f0').setAttribute('aria-controls', 'a0 missing')`,
      `document.querySelector('#f0').setAttribute('aria-controls', 'a0 viz1')`,
      `document.querySelector('#f0').setAttribute('aria-controls', 'a0 a0')`,
      `document.querySelector('#f1').setAttribute('aria-expanded', 'true')`,
      `document.querySelector('#a1').hidden = false`,
      `document.querySelector('#viz1').hidden = false`,
      `document.querySelector('#viz0').hidden = true`,
      `document.querySelector('#viz1').style.setProperty('display', 'block', 'important')`,
      `document.querySelector('#viz0').setAttribute('aria-labelledby', 'f1')`,
    ]) {
      await selected(0);
      await value(mutation);
      await assert.rejects(() => selected(0));
      await value(`${$('#fonctionnalites')}.innerHTML = ${JSON.stringify(baseline)}`);
    }
    await selected(0);
    await page.load();
  });

  await t.test('subdirectory assets, absent canvas, reduced motion and blocked storage preserve interactions', async () => {
    await page.load({ prefix: '/nested/', setup: `
      HTMLCanvasElement.prototype.getContext = () => null;
      for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
        Object.defineProperty(window, name, { get() { throw new Error('Storage accessed: ' + name); } });
      }
      Object.defineProperty(document, 'cookie', {
        get() { throw new Error('Cookie read'); }, set() { throw new Error('Cookie write'); }
      });
    ` });
    await selected(0); await choose(2); await holdState(true);
    await click('#hold'); await holdState(false);
    for (const on of [false, true]) {
      await reduced(on);
      await page.wait(`matchMedia('(prefers-reduced-motion: reduce)').matches === ${on}`);
      await choose(0); await choose(2); await holdState(false);
      if (on) assert.equal(await value(`${$('#fonctionnalites')}.getAnimations({subtree: true}).length`), 0);
    }
    assert.ok(page.resources.includes('/nested/features.mjs'));
    assert.ok(page.resources.includes('/nested/features.css'));
    assert.deepEqual(page.external, []);
    assert.deepEqual(page.errors, []);
  });
});
