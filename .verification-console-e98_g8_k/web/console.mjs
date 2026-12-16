export function proof() {
  const section = document.querySelector('#console');
  if (!section) return;
  const tabs = [...section.querySelectorAll('[role=tab]')];
  function activate(target) {
    for (const tab of tabs) {
      const selected = tab === target;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = section.querySelector(`#${tab.getAttribute('aria-controls')}`);
      panel.hidden = !selected;
      panel.inert = !selected;
    }
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(tab));
    tab.addEventListener('keydown', event => {
      const destinations = { ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
      if (!Object.hasOwn(destinations, event.key)) return;
      event.preventDefault();
      const next = tabs[destinations[event.key]];
      activate(next);
      next.focus({ preventScroll: true });
    });
  });
}
