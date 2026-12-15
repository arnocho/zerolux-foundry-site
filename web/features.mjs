export function features() {
  const section = document.querySelector('#fonctionnalites');
  if (!section) return;
  const choices = [...section.querySelectorAll('.choices button')];
  choices.forEach(button => {
    button.addEventListener('click', () => {
      choices.forEach(choice => {
        const selected = choice === button;
        choice.setAttribute('aria-expanded', String(selected));
        for (const id of choice.getAttribute('aria-controls').split(/\s+/)) {
          section.querySelector(`#${id}`).hidden = !selected;
        }
      });
    });
  });
  const hold = section.querySelector('#hold'), state = section.querySelector('#qstate');
  if (!hold || !state) return;
  let held = true;
  hold.addEventListener('click', () => {
    held = !held;
    state.textContent = held ? 'En attente' : 'Prêt';
    state.classList.toggle('ready', !held);
    hold.querySelector('.hold-label').textContent = `${held ? 'Reprendre' : 'Suspendre'} l’inscription`;
  });
}
