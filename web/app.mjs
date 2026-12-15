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

const mist = document.querySelector('.mist'), hero = document.querySelector('.hero');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let painted = false, nearby = false;
try {
  clouds(document.querySelector('#sky'), document.querySelector('#veil'));
  painted = true;
} catch {
  mist.classList.add('fallback');
}
function syncMotion() {
  mist.classList.toggle('running', painted && nearby && !motion.matches && !document.hidden);
}
function visibility() {
  const rect = hero.getBoundingClientRect();
  nearby = rect.bottom > 0 && rect.top < innerHeight;
  syncMotion();
}
try {
  const observer = new IntersectionObserver(([entry]) => { nearby = entry.isIntersecting && entry.intersectionRatio > 0; syncMotion(); }, { threshold: [0, Number.EPSILON] });
  observer.observe(hero);
} catch {
  addEventListener('scroll', visibility, { passive: true });
  addEventListener('resize', visibility);
}
motion.addEventListener('change', syncMotion);
document.addEventListener('visibilitychange', visibility);
visibility();

demo();

features();

proof();
