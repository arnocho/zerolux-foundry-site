// Every guide is in the page. This script shows one at a time and adds search, copy and a page outline.
const root = document.documentElement, main = document.querySelector('main');
const articles = [...main.querySelectorAll('article')];
const index = document.querySelector('.index'), menu = document.querySelector('.menu');
const toc = document.querySelector('.toc'), outline = toc.querySelector('ul');
const search = document.querySelector('.search'), input = search.querySelector('input');
const results = search.querySelector('.results'), hits = results.querySelector('ul'), status = results.querySelector('p');
const narrow = matchMedia('(max-width: 860px)');
const title = article => article.querySelector('h1').textContent;
const text = globalThis.foundryLanguage?.text ?? (value => value);
const make = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
};
const glyph = name => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<use href="#${name}"/>`;
  return svg;
};

function toggleMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  index.hidden = narrow.matches && !open;
}
function layout() {
  menu.hidden = !narrow.matches;
  toggleMenu(false);
}
function closeSearch() { results.hidden = true; }

// Navigation: the address after the # names a guide, or a title inside one.
let current;
function show(focus, position) {
  let id = '';
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { /* An unreadable address opens the first guide. */ }
  if (id === 'contenu' && current) return;
  const target = document.getElementById(id), article = target?.closest('article') ?? articles[0];
  const changed = article !== current;
  if (changed) {
    current = article;
    for (const other of articles) other.toggleAttribute('data-open', other === article);
    for (const link of index.querySelectorAll('a')) {
      if (link.hash === '#' + article.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    document.title = `${title(article)} • ${text('Docs Foundry')}`;
    const headings = [...article.querySelectorAll('h2[id]')];
    outline.replaceChildren(...headings.map(h => make('li', {}, make('a', { href: '#' + h.id, textContent: h.textContent }))));
    toc.hidden = headings.length < 2;
  }
  toggleMenu(false);
  closeSearch();
  const inside = target && target !== article;
  if (position !== undefined) scrollTo(0, position);
  else if (inside) target.scrollIntoView();
  else if (changed || focus) scrollTo(0, 0);
  if (focus) (inside && target.matches('h1, h2') ? target : article.querySelector('h1')).focus({ preventScroll: true });
  follow();
}
function follow() {
  const links = [...outline.querySelectorAll('a')];
  const atEnd = scrollY > 0 && scrollY + innerHeight >= root.scrollHeight - 2;
  const active = atEnd ? links.at(-1)
    : links.findLast(a => document.getElementById(a.hash.slice(1)).getBoundingClientRect().top <= innerHeight / 3) ?? links[0];
  for (const link of links) link === active ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current');
}

// Going back returns to the place left, which the browser cannot do across guides.
history.scrollRestoration = 'manual';
const remember = () => history.replaceState({ y: scrollY }, '');
document.addEventListener('click', event => {
  if (event.target.closest?.('a[href^="#"]')) remember();
}, true);
addEventListener('pagehide', remember);

// Copy a command, or a whole guide as Markdown for a note or an agent.
const inline = node => [...node.childNodes].map(child => child.nodeType === 3 ? child.data
  : child.matches('.sr, button, svg') ? '' : child.matches('code') ? '`' + child.textContent + '`'
    : child.matches('a') ? `[${inline(child).trim()}](${child.href})` : inline(child)).join('').replace(/\s+/g, ' ');
function markdown(node) {
  return [...node.children].flatMap(child => {
    if (child.matches('.crumb, button, .turn, .sr')) return [];
    if (child.matches('h1')) return ['# ' + inline(child)];
    if (child.matches('h2')) return ['## ' + inline(child)];
    if (child.matches('pre')) return ['```\n' + child.querySelector('code').textContent + '\n```'];
    if (child.matches('ul')) return [[...child.children].map(li => '- ' + inline(li).trim()).join('\n')];
    if (child.matches('dl')) return [[...child.children].map(row => `- **${inline(row.children[0])}**: ${inline(row.children[1])}`).join('\n')];
    if (child.matches('table')) return [[...child.querySelectorAll('tbody tr')].map(row => `- ${inline(row.children[0])}: ${inline(row.children[1])}`).join('\n')];
    if (child.matches('.card')) return [`- [${child.querySelector('strong').textContent}](${child.href}): ${child.querySelector('span > span').textContent}`];
    if (child.matches('p')) return [inline(child).trim()];
    return [markdown(child)];
  }).join('\n\n');
}
function copier(button, read, label) {
  const say = label ?? button, idle = say.textContent;
  let timer;
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    let done = true;
    try { await navigator.clipboard.writeText(read()); } catch { done = false; }
    button.querySelector('use').setAttribute('href', done ? '#tick' : '#copy');
    say.textContent = text(done ? 'Copié' : 'Copie impossible');
    timer = setTimeout(() => { button.querySelector('use').setAttribute('href', '#copy'); say.textContent = idle; }, 1800);
  });
}

articles.forEach((article, i) => {
  const heading = article.querySelector('h1');
  for (const section of article.querySelectorAll('h2[id]')) section.tabIndex = -1;
  if (navigator.clipboard) {
    for (const block of article.querySelectorAll('pre')) {
      const label = make('span', { className: 'sr', textContent: text('Copier') });
      label.setAttribute('aria-live', 'polite');
      const button = make('button', { type: 'button', title: text('Copier') }, glyph('copy'), label);
      copier(button, () => block.querySelector('code').textContent, label);
      block.append(button);
    }
    const label = make('span', { textContent: text('Copier la page') });
    label.setAttribute('aria-live', 'polite');
    const button = make('button', { type: 'button', className: 'page-copy' }, glyph('copy'), label);
    const row = make('div', { className: 'title' });
    heading.replaceWith(row);
    row.append(heading, button);
    copier(button, () => markdown(article) + '\n', label);
  }
  const turn = make('nav', { className: 'turn' });
  turn.setAttribute('aria-label', text('Guide précédent et suivant'));
  for (const [other, word, name] of [[articles[i - 1], 'Précédent', 'previous'], [articles[i + 1], 'Suivant', 'next']]) {
    if (other) turn.append(make('a', { href: '#' + other.id, className: name }, make('small', { textContent: text(word) }), title(other)));
  }
  article.append(turn);
});

// Search stays in the page: guides, titles, then text.
const plain = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').toLowerCase();
const entries = articles.flatMap(article => {
  const own = { title: title(article), under: article.querySelector('.crumb').textContent, hash: article.id, text: '' };
  const list = [own];
  for (const node of article.querySelectorAll('h2[id], p, pre code, li, dt, dd, th, td')) {
    if (node.closest('.turn, .crumb')) continue;
    if (node.matches('h2')) list.push({ title: node.textContent, under: own.title, hash: node.id, text: '' });
    else if (!node.querySelector('h2')) list.at(-1).text += ' ' + node.textContent;
  }
  return list;
}).map(entry => ({ ...entry, name: plain(entry.title), body: plain(entry.text) }));
function find() {
  const words = plain(input.value).split(/\s+/).filter(Boolean);
  results.hidden = !words.length;
  const found = words.length ? entries.map(entry => ({ entry, score: words.reduce((sum, word) =>
    sum + (entry.name.startsWith(word) ? 4 : entry.name.includes(word) ? 3 : entry.body.includes(word) ? 1 : -99), 0) }))
    .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 8) : [];
  hits.replaceChildren(...found.map(({ entry }) => make('li', {}, make('a', { href: '#' + entry.hash },
    entry.title, make('small', { textContent: entry.under })))));
  status.textContent = !words.length ? '' : !found.length ? text('Aucun résultat') : found.length === 1 ? text('1 résultat') : `${found.length} ${text('résultats')}`;
}
input.addEventListener('input', find);
input.addEventListener('focus', find);
search.addEventListener('keydown', event => {
  const links = [...hits.querySelectorAll('a')], at = links.indexOf(document.activeElement);
  if (event.key === 'Escape') { closeSearch(); input.focus(); closeSearch(); }
  else if (event.key === 'Enter' && document.activeElement === input) links[0]?.click();
  else if (event.key === 'ArrowDown') (links[at + 1] ?? links[0])?.focus();
  else if (event.key === 'ArrowUp') (at > 0 ? links[at - 1] : input).focus();
  else return;
  event.preventDefault();
});
hits.addEventListener('click', event => {
  if (event.target.closest('a')?.hash === location.hash) show(true);
});
document.addEventListener('keydown', event => {
  if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    input.focus();
    input.select();
  } else if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { toggleMenu(false); menu.focus(); }
});
document.addEventListener('pointerdown', event => { if (!search.contains(event.target)) closeSearch(); });
search.addEventListener('focusout', event => { if (event.relatedTarget && !search.contains(event.relatedTarget)) closeSearch(); });
menu.addEventListener('click', () => toggleMenu(menu.getAttribute('aria-expanded') !== 'true'));
index.addEventListener('focusout', event => {
  if (narrow.matches && event.relatedTarget && event.relatedTarget !== menu && !index.contains(event.relatedTarget)) toggleMenu(false);
});

if (!/Mac|iPhone|iPad/.test(navigator.platform)) search.querySelector('kbd').textContent = 'Ctrl K';
search.hidden = false;
narrow.addEventListener('change', layout);
addEventListener('hashchange', () => show(true, history.state?.y));
addEventListener('scroll', follow, { passive: true });
addEventListener('resize', follow);
layout();
show(false, history.state?.y);
