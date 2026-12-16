// Classic, parser-blocking script: choose the language before the body can paint.
(() => {
  let english = false;
  try {
    const languages = navigator.languages;
    const preference = Array.isArray(languages) && languages.length ? languages[0] : navigator.language;
    if (typeof preference === 'string') {
      const canonical = Intl.getCanonicalLocales(preference)[0];
      english = /^en(?:-|$)/.test(canonical);
    }
  } catch { /* An unreadable preference retains the static French page. */ }
  const translations = new Map([
    ['zerolux-foundry — Vous écrivez le ticket. Foundry livre le code.', 'zerolux-foundry — You write the issue. Foundry delivers the code.'],
    ['Confiez vos tickets GitHub à des agents IA qui développent en parallèle, testent et relisent le code. Foundry orchestre la fusion selon vos règles.', 'Give your GitHub issues to AI agents that develop in parallel, test and review the code. Foundry coordinates merges according to your rules.'],
    ['Aller au contenu', 'Skip to content'],
    ['Navigation principale', 'Main navigation'],
    ['Démo', 'Demo'],
    ['Fonctionnalités', 'Features'],
    ['GitHub (ouvre un nouvel onglet)', 'GitHub (opens in a new tab)'],
    ['Vous écrivez le ticket.', 'You write the issue.'],
    ['Foundry livre le code.', 'Foundry delivers the code.'],
    ['Vos agents IA codent, testent et se relisent.', 'Your AI agents code, test and review each other’s work.'],
    ['Foundry fusionne sur GitHub selon vos règles.', 'Foundry merges on GitHub according to your rules.'],
    ['Voir la démo', 'Watch the demo'],
    ['Découvrir Foundry', 'Discover Foundry'],
    ['Avec les outils que vous utilisez déjà', 'With the tools you already use'],
    ['Du ticket à l’écran.', 'From issue to screen.'],
    ['Un agent développe la fonctionnalité, un autre vérifie son travail. Foundry lance les tests et fusionne le code validé.', 'One agent builds the feature, another checks its work. Foundry runs the tests and merges the validated code.'],
    ['Exemple animé. Vous demandez un mode sombre sur GitHub. Foundry fait ajouter un interrupteur dans les réglages de l’application.', 'Animated example. You request dark mode on GitHub. Foundry adds a switch to the application settings.'],
    ['Ticket GitHub', 'GitHub issue'],
    ['Ajouter un mode sombre', 'Add dark mode'],
    ['Exemple de réglages de l’application', 'Example application settings'],
    ['Réglages', 'Settings'],
    ['Mon compte', 'My account'],
    ['Langue', 'Language'],
    ['Français', 'English'],
    ['Mode sombre', 'Dark mode'],
    ['Mode sombre de l’exemple', 'Example dark mode'],
    ['Gardez la main', 'Stay in control'],
    ['sur votre backlog.', 'of your backlog.'],
    ['Avancez en parallèle', 'Work in parallel'],
    ['Chaque ticket a son propre espace de travail. Deux agents peuvent modifier la même application en parallèle. Si un ticket dépend d’un autre, Foundry attend que le premier soit fusionné.', 'Each issue has its own workspace. Two agents can change the same application in parallel. If one issue depends on another, Foundry waits for the first to be merged.'],
    ['Fixez les règles de fusion', 'Set the merge rules'],
    ['Foundry vérifie que le code à fusionner est bien celui qui a été testé et approuvé. Si la branche cible change après approbation, la fusion attend de nouveaux contrôles.', 'Foundry checks that the code being merged is the code that was tested and approved. If the target branch changes after approval, the merge waits for fresh checks.'],
    ['Suspendez un seul ticket', 'Pause a single issue'],
    ['Une décision produit reste à prendre ? Mettez le ticket en attente depuis la console. Les autres continuent. Vous pouvez aussi suspendre tout un projet ou la fonderie entière.', 'Still need to make a product decision? Put the issue on hold from the console. The others keep moving. You can also pause a whole project or the entire foundry.'],
    ['Exemples interactifs des fonctionnalités', 'Interactive feature examples'],
    ['Accès', 'Access'],
    ['Inscription', 'Sign-up'],
    ['Développement', 'Development'],
    ['Tests en cours', 'Testing'],
    ['Compte', 'Account'],
    ['Modifier le profil', 'Edit profile'],
    ['Attend l’inscription', 'Waiting for sign-up'],
    ['Contrôles avant fusion', 'Pre-merge checks'],
    ['Tests indépendants', 'Independent tests'],
    ['Réussis', 'Passed'],
    ['Revue du code', 'Code review'],
    ['Approuvée', 'Approved'],
    ['Branche cible', 'Target branch'],
    ['Modifiée', 'Changed'],
    ['Fusion suspendue avant vérification', 'Merge paused pending checks'],
    ['File de travail', 'Work queue'],
    ['En attente', 'On hold'],
    ['En cours', 'In progress'],
    ['Prêt', 'Ready'],
    ['Reprendre l’inscription', 'Resume sign-up'],
    ['Suspendre l’inscription', 'Pause sign-up'],
    ['Voyez ce qui', 'See what'],
    ['a changé.', 'changed.'],
    ['La console réunit les captures d’écran, les résultats des tests et la revue du code pour chaque modification.', 'The console brings together screenshots, test results and code review for every change.'],
    ['Comparez le rendu avant et après. Si la fusion est bloquée, vous voyez quel contrôle a échoué et pourquoi.', 'Compare the before and after views. If a merge is blocked, you can see which check failed and why.'],
    ['Exemple interactif de la console Foundry', 'Interactive example of the Foundry console'],
    ['Détails de la modification', 'Change details'],
    ['Captures', 'Screenshots'],
    ['Revue', 'Review'],
    ['Réglages avant la modification, en thème clair', 'Settings before the change, in light mode'],
    ['Réglages après la modification, avec l’interrupteur Mode sombre ajouté et activé', 'Settings after the change, with the dark mode switch added and enabled'],
    ['Avant', 'Before'],
    ['Après', 'After'],
    ['Tests du projet', 'Project tests'],
    ['Affichage mobile', 'Mobile layout'],
    ['Validé', 'Validated'],
    ['Code approuvé', 'Code approved'],
    ['Un second agent a relu la version testée. Aucun point bloquant.', 'A second agent reviewed the tested version. No blocking issues.'],
    ['Exemple interactif', 'Interactive example'],
    ['Un ticket en tête ?', 'Have an issue in mind?'],
    ['Explorer Foundry sur GitHub', 'Explore Foundry on GitHub'],
    ['Explorer Foundry sur GitHub (ouvre un nouvel onglet)', 'Explore Foundry on GitHub (opens in a new tab)'],
    ['Haut de page ↑', 'Back to top ↑'],
  ]);
  const text = value => english ? translations.get(value) ?? value : value;
  globalThis.foundryLanguage = Object.freeze({ text });
  if (!english) return;

  // Keep the static French fallback untouched. Hiding starts only once this local
  // script has loaded; no script means no hiding. Reveal atomically after translation.
  const root = document.documentElement;
  const visibility = root.style.visibility;
  root.style.visibility = 'hidden';
  root.lang = 'en';
  document.title = text(document.title);
  const description = document.querySelector('meta[name="description"]');
  if (description) description.content = text(description.content);
  function translate() {
    try {
      const walker = document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement?.closest('script, style')) continue;
        const original = node.data.trim(), translated = text(original);
        if (translated !== original) node.data = node.data.replace(original, translated);
      }
      for (const element of document.querySelectorAll('[aria-label], meta[name="description"]')) {
        const attribute = element.hasAttribute('aria-label') ? 'aria-label' : 'content';
        element.setAttribute(attribute, text(element.getAttribute(attribute)));
      }
    } finally {
      root.style.visibility = visibility;
    }
  }
  document.addEventListener('DOMContentLoaded', translate, { once: true });
})();
