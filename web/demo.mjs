// The example owns its theme; the page and the hero keep their own lifecycle.
// The light phase lasts as long as the ticket's trip through the stages, timed in scene.css.
const TRIP = 12600, RESULT = 5600;
export function demo() {
  const story = document.querySelector('#demo .story');
  const control = story?.querySelector('.theme-switch');
  if (!control) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let timer = null, nearby = false, intersecting = false, manual = false;
  function setMode(dark) {
    story.dataset.part = dark ? 'dark' : 'light';
    control.setAttribute('aria-checked', String(dark));
  }
  function prepare(dark) {
    // Commit the reset style before enabling transitions, including on re-entry.
    story.classList.toggle('is-resetting', true);
    setMode(dark);
    story.getBoundingClientRect();
    story.classList.toggle('is-resetting', false);
  }
  setMode(motion.matches);
  function stop() {
    clearTimeout(timer);
    timer = null;
  }
  function cycle(dark) {
    setMode(dark);
    timer = setTimeout(() => cycle(!dark), dark ? RESULT : TRIP);
  }
  function sync() {
    const run = nearby && !motion.matches && !document.hidden;
    if (!run || manual) stop();
    else if (timer === null) { prepare(false); cycle(false); }
    if (motion.matches && !manual) setMode(true);
    // Preference changes outside the scene must prepare even a partial re-entry.
    else if (!intersecting && !manual) prepare(false);
    story.classList.toggle('is-visible', run);
    story.classList.toggle('is-running', run && !manual);
    // Trying the switch means the feature is delivered: the stages stay on their result.
    story.classList.toggle('is-tried', manual);
  }
  function visibility(intersects, ratio) {
    intersecting = intersects;
    // Merely dipping below the playback threshold must preserve manual choice.
    if (!intersects) {
      manual = false;
    }
    nearby = intersects && ratio >= .38;
    sync();
  }
  function measure() {
    const r = story.getBoundingClientRect();
    const width = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const height = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    const area = r.width * r.height;
    visibility(width > 0 && height > 0, area > 0 ? width * height / area : 0);
  }
  control.addEventListener('click', () => {
    manual = true;
    setMode(story.dataset.part !== 'dark');
    sync();
  });
  let observer, refresh = () => {
    // Apply queued exits before resuming; delivery can lag lifecycle events.
    for (const entry of observer.takeRecords?.() ?? []) visibility(entry.isIntersecting, entry.intersectionRatio);
    sync();
  };
  try {
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) visibility(entry.isIntersecting, entry.intersectionRatio);
    }, { threshold: [0, .38] });
    observer.observe(story);
  } catch {
    try { observer?.disconnect?.(); } catch { /* Optional observer cleanup. */ }
    // Layout can change while the tab or motion is suspended, without scrolling.
    refresh = measure;
    addEventListener('scroll', measure, { passive: true });
    addEventListener('resize', measure);
    measure();
  }
  motion.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  sync();
}
