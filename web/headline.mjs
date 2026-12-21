// The last words of the title dissolve into the mist and others condense in their place.
// The sentence itself stays in the page for screen readers, copy, search and print: the
// moving letters are generated content in a hidden layer drawn over it.
const endings = ['le code.', 'le correctif.', 'le bouton.', 'le mode sombre.', 'le filtre.'];

export function headline() {
  const heading = document.querySelector('#titre');
  if (!heading?.animate) return () => {};
  const text = globalThis.foundryLanguage?.text ?? (value => value);
  const words = endings.map(text);
  let tail, shown, usual, index = 0;

  function write(word) {
    const layer = document.createElement('span');
    layer.setAttribute('aria-hidden', 'true');
    // The article never moves, only the letters after the first space do.
    const start = word.indexOf(' ') + 1;
    [...word].forEach((letter, n) => {
      const cell = document.createElement('i');
      cell.dataset.letter = letter;
      if (n >= start) cell.style.setProperty('--n', n - start);
      layer.append(cell);
    });
    tail.append(layer);
    return layer;
  }
  function prepare() {
    const line = heading.lastChild;
    if (line?.nodeType !== Node.TEXT_NODE || !line.data.trimEnd().endsWith(words[0])) return false;
    const ending = line.splitText(line.data.lastIndexOf(words[0]));
    tail = document.createElement('span');
    tail.className = 'swap';
    ending.replaceWith(tail);
    tail.append(ending);
    shown = write(words[0]);
    usual = width(shown);
    tail.style.setProperty('--width', usual);
    return true;
  }
  // An em width keeps following the fluid type size when the window changes.
  function width(layer) {
    return layer.getBoundingClientRect().width / parseFloat(getComputedStyle(tail).fontSize) + 'em';
  }
  // An ending that would change the number of lines, and move the page, is passed over.
  function fits(size) {
    const current = tail.style.getPropertyValue('--width');
    tail.style.transition = 'none';
    const [wanted, actual] = [usual, size].map(value => {
      tail.style.setProperty('--width', value);
      return heading.offsetHeight;
    });
    tail.style.setProperty('--width', current);
    heading.offsetHeight; // Settle the current width before transitions resume.
    tail.style.transition = '';
    return actual === wanted;
  }
  function swap() {
    if (!tail && !prepare()) return false;
    for (const layer of tail.querySelectorAll('.leaving')) layer.remove();
    for (let step = 1; step < words.length; step++) {
      const candidate = (index + step) % words.length, next = write(words[candidate]), size = width(next);
      if (!fits(size)) { next.remove(); continue; }
      shown.className = 'leaving';
      next.className = 'arriving';
      tail.style.setProperty('--width', size);
      shown = next;
      index = candidate;
      break;
    }
    return true;
  }
  // An empty animation is the clock: it pauses with the page and needs no timer.
  // Give the original ending a moment on its own after the cursors leave.
  const entranceDelay = 1900;
  const assembling = document.documentElement.matches('.priming,.constructing');
  const clock = heading.animate(null, { duration:2900, delay:assembling ? entranceDelay : 0 });
  clock.pause();
  // A replay always starts with the original sentence, even midway through a dissolve.
  document.querySelector('.rebuild')?.addEventListener('click', () => {
    clock.effect.updateTiming({ delay:entranceDelay });
    clock.currentTime = 0;
    if (tail) { tail.replaceWith(words[0]); tail = null; index = 0; }
  }, { capture: true });
  clock.onfinish = () => {
    clock.effect.updateTiming({ delay:0 });
    if (swap()) clock.play();
  };
  return active => {
    if (active && clock.playState === 'paused') clock.play();
    if (!active && clock.playState === 'running') clock.pause();
  };
}
