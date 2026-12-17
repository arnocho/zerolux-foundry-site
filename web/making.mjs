// Replay the home page as four real tickets built it. The static page already shows the result:
// without script, observer or motion, nothing has to run for the section to be complete.
const parts = ['nav', 'title', 'text', 'actions', 'mist', 'tools'];
// Opening and merge times of each ticket, Paris time, from the public history.
const tickets = [
  { label: '#1', day: 15, from: [22, 57], to: [23, 11] },
  { label: '#13', day: 16, from: [8, 26], to: [9, 8] },
  { label: '#22', day: 16, from: [11, 39], to: [15, 27] },
  { label: '#28', day: 16, from: [22, 4], to: [22, 39] },
];
const still = { placed: 6, on: null, skip: false, bar: false, english: [] };
// Each frame describes the whole page, so any ticket can start without replaying the previous ones.
export const frames = [
  { ticket: 0, ms: 700, ...still, placed: 0, bar: true },
  ...parts.map((on, index) => ({ ticket: 0, ms: 780, ...still, placed: index + 1, on, bar: true })),
  { ticket: 0, ms: 900, ...still, bar: true },
  { ticket: 1, ms: 700, ...still, bar: true },
  { ticket: 1, ms: 2100, ...still, on: 'skip', skip: true, bar: true },
  { ticket: 2, ms: 1500, ...still, on: 'bar', bar: true },
  { ticket: 2, ms: 1400, ...still },
  { ticket: 3, ms: 600, ...still },
  ...['nav', 'title', 'text', 'actions', 'tools'].map((on, index, all) =>
    ({ ticket: 3, ms: 620, ...still, on, english: all.slice(0, index + 1) })),
  { ticket: 3, ms: 900, ...still, english: ['nav', 'title', 'text', 'actions', 'tools'] },
];

export function making() {
  const text = globalThis.foundryLanguage?.text ?? (value => value);
  const section = document.querySelector('#tickets'), mini = section?.querySelector('.mini');
  if (!mini) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const rows = [...section.querySelectorAll('.tickets li')], plays = rows.map(row => row.querySelector('.play'));
  const clock = section.querySelector('.window time'), chip = mini.querySelector('.mini-chip');
  const skip = mini.querySelector('.mini-skip'), bar = mini.querySelector('.mini-scroll');
  const pace = section.querySelector('.pace'), paceLabel = pace.querySelector('span'), paceIcon = pace.querySelector('use');
  const part = Object.fromEntries(parts.map(name => [name, mini.querySelector(`.mini-${name}`)]));
  const english = document.documentElement.lang === 'en';
  let index = frames.length - 1, timer = null, seen = false, held = false, started = false, pinned = false;

  function tell(frame) {
    const ticket = tickets[frame.ticket], own = frames.filter(other => other.ticket === frame.ticket);
    const share = own.indexOf(frame) / (own.length - 1);
    const minute = ([hour, minutes]) => hour * 60 + minutes;
    const now = Math.round(minute(ticket.from) + share * (minute(ticket.to) - minute(ticket.from)));
    const hour = `${String(Math.floor(now / 60)).padStart(2, '0')}:${String(now % 60).padStart(2, '0')}`;
    clock.textContent = english ? `Dec ${ticket.day}, ${hour}` : `${ticket.day} déc. ${hour}`;
    return share;
  }
  function draw() {
    const frame = frames[index], last = index === frames.length - 1;
    parts.forEach((name, order) => {
      part[name].classList.toggle('todo', order >= frame.placed);
      part[name].classList.toggle('now', frame.on === name);
      part[name].classList.toggle('english', frame.english.includes(name));
    });
    skip.classList.toggle('away', !frame.skip);
    bar.classList.toggle('away', !frame.bar);
    bar.classList.toggle('now', frame.on === 'bar');
    const share = tell(frame), target = { skip, bar }[frame.on] ?? part[frame.on];
    chip.textContent = tickets[frame.ticket].label;
    chip.classList.toggle('away', !target);
    if (target) {
      const page = mini.getBoundingClientRect(), box = target.getBoundingClientRect();
      // The link slides in and the bar stays at the edge: aim where they rest, not where they are now.
      const spot = frame.on === 'skip' ? [.2, .13] : frame.on === 'bar' ? [.955, .24] : frame.on === 'mist' ? [.15, .74]
        : [(box.left - page.left) / page.width, (box.top - page.top) / page.height];
      chip.style.setProperty('--x', `${spot[0] * 100}%`);
      chip.style.setProperty('--y', `${spot[1] * 100}%`);
    }
    rows.forEach((row, order) => {
      const current = order === frame.ticket && (pinned || !(last && timer === null));
      row.classList.toggle('current', current);
      row.style.setProperty('--pace', order === frame.ticket && timer !== null ? `${frame.ms}ms` : '0s');
      row.style.setProperty('--done', order < frame.ticket ? 1 : order > frame.ticket ? 0 : share);
      if (current) plays[order].setAttribute('aria-current', 'step'); else plays[order].removeAttribute('aria-current');
    });
  }
  function label() {
    const ended = index === frames.length - 1;
    const [words, icon] = ended ? ['Revoir', 'again'] : held ? ['Reprendre', 'go'] : ['Mettre en pause', 'pause'];
    paceLabel.textContent = text(words);
    paceIcon.setAttribute('href', `#${icon}`);
  }
  function stop() { clearTimeout(timer); timer = null; }
  function advance() {
    if (index === frames.length - 1) { stop(); draw(); label(); return; }
    index++;
    timer = setTimeout(advance, frames[index].ms);
    draw();
    label();
  }
  function follow() {
    const allowed = started && seen && !held && !document.hidden && !motion.matches;
    if (!allowed) { stop(); return; }
    if (timer === null && index < frames.length - 1) timer = setTimeout(advance, frames[index].ms);
  }
  function play(ticket) {
    stop();
    started = true;
    held = false;
    // Without motion, the chosen ticket stays marked next to the page it produced.
    pinned = motion.matches;
    if (motion.matches) {
      index = frames.findLastIndex(frame => frame.ticket === ticket);
      draw();
      return;
    }
    index = frames.findIndex(frame => frame.ticket === ticket);
    timer = setTimeout(advance, frames[index].ms);
    draw();
    label();
  }
  plays.forEach((button, ticket) => {
    button.disabled = false;
    button.addEventListener('click', () => play(ticket));
  });
  pace.addEventListener('click', () => {
    if (index === frames.length - 1) { play(0); return; }
    held = !held;
    follow();
    label();
  });
  document.addEventListener('visibilitychange', follow);
  function settle() {
    pace.hidden = false;
    pace.classList.toggle('still', motion.matches);
    pinned = false;
    if (!motion.matches) { follow(); return; }
    stop();
    index = frames.length - 1;
    draw();
  }
  motion.addEventListener('change', settle);
  settle();
  label();
  try {
    const observer = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting && entry.intersectionRatio >= .55;
      if (seen && !started && !motion.matches) { play(0); return; }
      follow();
    }, { threshold: [0, .55] });
    observer.observe(mini);
    // An empty page waits for its first ticket, but only once something can start it.
    if (!motion.matches) { index = 0; draw(); label(); }
  } catch {
    // Without observer, the finished page stays and each ticket still plays on demand.
    seen = true;
    draw();
  }
}
