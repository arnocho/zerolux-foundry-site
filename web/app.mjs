import { proof } from './console.mjs';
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
proof();

const mist = document.querySelector('.mist'), hero = document.querySelector('.hero');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let painted = false, nearby = false, failed = false, away = false;
let work, frame = null, timer = null, generation = 0;
function cancelWork() {
  generation++;
  if (frame !== null) cancelAnimationFrame(frame);
  if (timer !== null) clearInterval(timer);
  frame = timer = null;
}
function visible() {
  const rect = hero.getBoundingClientRect();
  return rect.bottom > rect.top && rect.right > rect.left
    && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
}
function schedule(token) {
  // One cancellable pulse per bounded slice, without optional scheduling APIs.
  timer = setInterval(() => advance(token), 0);
}
function advance(token) {
  if (token !== generation) return;
  nearby = visible();
  if (document.hidden || away || !nearby) { syncMotion(); return; }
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
  }
  if (painted || failed) syncMotion();
}
function syncMotion() {
  const active = nearby && !document.hidden && !away;
  mist.classList.toggle('running', painted && active && !motion.matches);
  if (!active || painted || failed) { cancelWork(); return; }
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
  nearby = visible();
  syncMotion();
}
let observer, observing = false;
try {
  observer = new IntersectionObserver(entries => {
    const entry = entries.at(-1);
    if (!observing || !entry) return;
    nearby = entry.isIntersecting && entry.intersectionRatio > 0 && visible();
    syncMotion();
  }, { threshold: [0, Number.EPSILON] });
  observer.observe(hero);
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
if (document.hidden || !visible()) mist.classList.add('fallback');
visibility();
