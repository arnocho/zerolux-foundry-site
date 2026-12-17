// Optional movement, apart from app.mjs so that a failure here leaves every control working.
// The mist layers carry the class "running" only while they are visible, painted and allowed
// to move: both effects simply follow it.
import { headline } from './headline.mjs';
import { stirring } from './stir.mjs';

const [upper, lower] = document.querySelectorAll('.mist');
const rotate = headline();
const air = stirring([document.querySelector('#sky'), document.querySelector('#veil')]);
const running = layer => layer?.classList.contains('running') ?? false;

function follow() {
  rotate(running(upper));
  if (air.layer && !running(air.layer)) air.stop();
}
const watch = new MutationObserver(follow);
for (const layer of [upper, lower]) if (layer) watch.observe(layer, { attributeFilter: ['class'] });
follow();

document.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse') return;
  const layer = event.target.closest('.hero, header') ? upper : event.target.closest('.outro, footer') ? lower : null;
  if (running(layer)) air.move(layer, event.clientX, event.clientY);
}, { passive: true });
