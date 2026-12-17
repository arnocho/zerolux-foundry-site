import { making } from './making.mjs';
import { features } from './features.mjs';
import { demo } from './demo.mjs';
import { clouds } from './art.mjs';

const nav = document.querySelector('#links'), button = document.querySelector('.menu');
const narrow = matchMedia('(max-width: 760px)');
function closeMenu(returnFocus = false) {
  button.setAttribute('aria-expanded', 'false');
  nav.hidden = narrow.matches;
  if (returnFocus) button.focus();
}
function layout() {
  const focused = nav.contains(document.activeElement), toggled = document.activeElement === button;
  button.hidden = !narrow.matches;
  closeMenu(narrow.matches && focused);
  if (!narrow.matches && toggled) nav.querySelector('a').focus();
}
button.addEventListener('click', () => {
  const open = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', String(open));
  nav.hidden = !open;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') closeMenu(true);
});
document.addEventListener('click', event => {
  if (!nav.contains(event.target) && !button.contains(event.target)) closeMenu(nav.contains(document.activeElement));
});
document.addEventListener('focusin', event => {
  if (!nav.contains(event.target) && !button.contains(event.target)) closeMenu();
});
nav.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link) return;
  document.querySelector(link.hash)?.focus({ preventScroll: true });
  closeMenu();
});
narrow.addEventListener('change', layout);
layout();

// All controls are ready before optional artwork starts preparing.
demo();
features();
making();

const hero = document.querySelector('.hero'), outro = document.querySelector('.outro');
const mist = document.querySelector('.mist'), lowerMist = document.querySelector('.outro .mist');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
// Keep native links for alternate clicks, reduced motion and script-free navigation.
for (const area of ['.actions', 'footer']) document.querySelector(area)?.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || motion.matches || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const section = document.getElementById(link.hash.slice(1));
  if (!section) return;
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  event.preventDefault();
  section.focus({ preventScroll: true });
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
let painted = false, failed = false, away = false;
let nearby = false, atEnd = false, copied = false;
let work, frame = null, timer = null, generation = 0;

// Keep the grain still and ease the two layers at different depths, without a render loop.
let drifting;
function settleMist() {
  if (!drifting) return;
  drifting.style.removeProperty('--drift-x');
  drifting.style.removeProperty('--drift-y');
  drifting = null;
}
document.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || motion.matches || away) return;
  const layer = event.target.closest('.hero, header') ? mist
    : event.target.closest('.outro, footer') ? lowerMist : null;
  if (layer !== drifting) settleMist();
  if (!layer?.classList.contains('running')) return;
  const rect = (layer === mist ? hero : outro).getBoundingClientRect();
  const offset = (position, size, max) => Math.max(-1, Math.min(1, position * 2 / size - 1))
    * Math.min(max, size * .012) + 'px';
  drifting = layer;
  layer.style.setProperty('--drift-x', offset(event.clientX - rect.left, rect.width, 12));
  layer.style.setProperty('--drift-y', offset(event.clientY - rect.top, rect.height, 7));
}, { passive: true });
document.addEventListener('pointerleave', settleMist);
addEventListener('blur', settleMist);

// Reuse the two finished textures. A second noise calculation would block the main thread.
function copyMist() {
  try {
    for (const name of ['sky', 'veil']) {
      const source = document.querySelector('#' + name), copy = lowerMist.querySelector('.' + name);
      copy.width = source.width;
      copy.height = source.height;
      copy.getContext('2d').drawImage(source, 0, 0);
    }
    lowerMist.classList.add('painted');
  } catch {
    lowerMist.classList.add('fallback');
  }
  copied = true;
}
function cancelWork() {
  generation++;
  if (frame !== null) cancelAnimationFrame(frame);
  if (timer !== null) clearInterval(timer);
  frame = timer = null;
}
function visible(area) {
  if (!area) return false;
  const rect = area.getBoundingClientRect();
  return rect.bottom > rect.top && rect.right > rect.left
    && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
}
function schedule(token) {
  // One cancellable pulse per bounded slice, without optional scheduling APIs.
  timer = setInterval(() => advance(token), 0);
}
function advance(token) {
  if (token !== generation) return;
  if (document.hidden || away || !(visible(hero) || visible(outro))) { visibility(); return; }
  try {
    work ??= clouds(document.querySelector('#sky'), document.querySelector('#veil'));
    if (work.next().done) {
      painted = true;
      work = null;
      mist.classList.remove('fallback');
      mist.classList.add('painted');
    }
  } catch {
    failed = true;
    work = null;
    mist.classList.add('fallback');
    lowerMist?.classList.add('fallback');
  }
  if (painted || failed) syncMotion();
}
function syncMotion() {
  const active = !document.hidden && !away;
  if (active && painted && atEnd && !copied) copyMist();
  const animate = painted && active && !motion.matches;
  mist.classList.toggle('running', animate && nearby);
  lowerMist?.classList.toggle('running', animate && atEnd && lowerMist.classList.contains('painted'));
  if (drifting && !drifting.classList.contains('running')) settleMist();
  if (!active || !(nearby || atEnd) || painted || failed) { cancelWork(); return; }
  mist.classList.remove('fallback');
  if (frame !== null || timer !== null) return;
  const token = generation;
  // A task after this frame gives the gradient a paint opportunity before work.
  frame = requestAnimationFrame(() => {
    if (token !== generation) return;
    frame = null;
    schedule(token);
  });
}
function visibility() {
  nearby = visible(hero);
  atEnd = visible(outro);
  syncMotion();
}
let observer, observing = false;
try {
  observer = new IntersectionObserver(entries => {
    if (!observing) return;
    for (const entry of entries) {
      const shown = entry.isIntersecting && entry.intersectionRatio > 0 && visible(entry.target);
      if (entry.target === hero) nearby = shown;
      if (entry.target === outro) atEnd = shown;
    }
    syncMotion();
  }, { threshold: [0, Number.EPSILON] });
  observer.observe(hero);
  if (outro) observer.observe(outro);
  observing = true;
} catch {
  try { observer?.disconnect(); } catch { /* Optional observer cleanup. */ }
  addEventListener('scroll', visibility, { passive: true });
  addEventListener('resize', visibility);
}
motion.addEventListener('change', visibility);
document.addEventListener('visibilitychange', visibility);
addEventListener('pagehide', () => { away = true; syncMotion(); });
addEventListener('pageshow', () => { away = false; visibility(); });
// An initially suspended hero keeps the complete gradient fallback until it can prepare.
if (document.hidden || !visible(hero)) mist.classList.add('fallback');
visibility();
