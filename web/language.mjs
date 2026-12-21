// Classic, parser-blocking script: settle the language before the body can paint.
// Each language has its own address. web/en/ is written by scripts/english.mjs from the
// French pages and from the words below, which the scripts also use for what they insert.
(() => {
  const root = document.documentElement, english = root.lang === 'en';
  const translations = new Map([
    ['zerolux-foundry — Vous écrivez le ticket. Foundry livre le code.', 'zerolux-foundry — You write the issue. Foundry delivers the code.'],
    ['Confiez vos tickets GitHub à des agents IA qui développent en parallèle, testent et relisent le code. Vous décidez de ce qui est publié.', 'Give your GitHub issues to AI agents that develop in parallel, test and review the code. You decide what gets published.'],
    ['Aller au contenu', 'Skip to content'],
    ['Navigation principale', 'Main navigation'],
    ['Démo', 'Demo'],
    ['Fonctionnalités', 'Features'],
    ['GitHub (ouvre un nouvel onglet)', 'GitHub (opens in a new tab)'],
    ['Vous écrivez le ticket.', 'You write the issue.'],
    ['Foundry livre le code.', 'Foundry delivers the code.'],
    ['le code.', 'the code.'],
    ['le correctif.', 'the fix.'],
    ['le bouton.', 'the button.'],
    ['le mode sombre.', 'the feature.'],
    ['le filtre.', 'the filter.'],
    ['Un agent IA écrit le code, un autre le relit.', 'One AI agent writes the code. Another reviews it.'],
    ['Rejouer la création de cette page', 'Replay this page’s build'],
    ['Vous décidez de ce qui est publié sur GitHub.', 'You decide what gets published on GitHub.'],
    ['Voir la démo', 'Watch the demo'],
    ['Avec les outils que vous utilisez déjà', 'With the tools you already use'],
    ['Bientôt', 'Coming soon'],
    ['Du ticket à l’écran.', 'From issue to screen.'],
    ['Exemple animé. Vous demandez un mode sombre sur GitHub. Dans Foundry, un agent écrit le code. Un second agent le relit et le refuse, car l’interrupteur ne répond pas au clavier. Le premier agent corrige, les tests repassent et la relecture approuve. Une fois le code fusionné, l’interrupteur apparaît dans les réglages de l’application.', 'Animated example. You request dark mode on GitHub. In Foundry, an agent writes the code. A second agent reviews it and refuses it, because the switch does not respond to the keyboard. The first agent fixes it, the tests run again and the review approves. Once the code is merged, the switch appears in the application settings.'],
    ['Essayer la console', 'Try the console'],
    ['Un agent développe et un autre relit. Ici la première version est refusée, alors le ticket repart en correction avant la fusion.', 'One agent builds and another reviews. Here the first version is refused, so the issue goes back for a fix before the merge.'],
    ['Corriger l’accès au clavier', 'Fix keyboard access'],
    ['Le clavier n’active pas l’interrupteur', 'The keyboard does not flip the switch'],
    ['refusé', 'refused'],
    ['approuvé', 'approved'],
    ['Rien ne passe sans avoir été testé et relu.', 'Nothing gets through untested or unreviewed.'],
    ['Un agent seul écrit le code puis se donne raison. Foundry confie la relecture à un autre agent.', 'An agent working alone writes the code, then agrees with itself. Foundry hands the review to another agent.'],
    ['Testé', 'Tested'],
    ['Relu', 'Reviewed'],
    ['Fusionné', 'Merged'],
    ['Foundry lance les tests de votre projet. Un projet sans tests n’est jamais approuvé.', 'Foundry runs your project’s tests. A project without tests is never approved.'],
    ['Un nouvel agent compare le commit à votre demande. Il peut le refuser.', 'A fresh agent compares the commit with your request. It can refuse it.'],
    ['Le commit fusionné est celui qui a été approuvé. S’il change, les contrôles recommencent.', 'The merged commit is the one that was approved. If it changes, the checks start again.'],
    ['Ce commit existe.', 'This commit is real.'],
    ['Voir sa pull request', 'See its pull request'],
    ['Voir sa pull request (ouvre un nouvel onglet)', 'See its pull request (opens in a new tab)'],
    ['Ticket', 'Issue'],
    ['(ouvre un nouvel onglet)', '(opens in a new tab)'],
    ['Contrôle', 'Checks'],
    ['Relecture', 'Review'],
    ['Fusion', 'Merge'],
    ['Verdict final', 'Final verdict'],
    ['Fusion GitHub', 'GitHub merge'],
    ['en cours', 'in progress'],
    ['fusionné', 'merged'],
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
    ['Lancez votre premier ticket.', 'Run your first issue.'],
    ['Des guides courts pour installer Foundry, suivre un ticket et garder le contrôle jusqu’à la fusion.', 'Short guides to install Foundry, follow an issue and stay in control through to the merge.'],
    ['Ouvrir la documentation', 'Open the docs'],
    ['Démarrer', 'Get started'],
    ['Vue d’ensemble', 'Overview'],
    ['Démarrage rapide', 'Quick start'],
    ['Préparer un projet', 'Prepare a project'],
    ['Rédiger un bon ticket', 'Write a good issue'],
    ['Utiliser', 'Use'],
    ['Suivre un ticket', 'Follow an issue'],
    ['Relire et publier', 'Review and publish'],
    ['Demander une correction', 'Request a fix'],
    ['Suspendre et reprendre', 'Pause and resume'],
    ['Exploiter', 'Operate'],
    ['Régler les modèles', 'Configure models'],
    ['Sauvegarder', 'Back up'],
    ['Protéger l’installation', 'Secure the installation'],
    ['Résoudre un blocage', 'Troubleshoot'],
    ['Référence', 'Reference'],
    ['Commandes', 'Commands'],
    ['Workflow de livraison', 'Delivery workflow'],
    ['Composants du moteur', 'Engine components'],
    ['Documents du dépôt', 'Repository documents'],
    ['Mettre en pause', 'Pause'],
    ['Reprendre', 'Resume'],
    ['Revoir', 'Replay'],
    ['Intégrations', 'Integrations'],
    ['Bientôt dans vos outils.', 'Coming soon to your tools.'],
    ['Aujourd’hui, Foundry travaille avec GitHub. Les connexions à Jira, Linear, Slack et Teams sont en préparation.', 'Today, Foundry works with GitHub. Connections to Jira, Linear, Slack and Teams are in progress.'],
    ['Vos tickets', 'Your issues'],
    ['Vos échanges', 'Your conversations'],
    ['Disponible', 'Available'],
    ['En préparation', 'In progress'],
    ['Foundry lit vos issues et prépare le commit à publier.', 'Foundry reads your issues and prepares the commit to publish.'],
    ['Vos tickets Jira entreront dans la file.', 'Your Jira tickets will join the queue.'],
    ['Vos tickets Linear entreront dans la file.', 'Your Linear issues will join the queue.'],
    ['Foundry posera ses questions dans votre canal.', 'Foundry will ask its questions in your channel.'],
    ['Foundry posera ses questions dans votre équipe.', 'Foundry will ask its questions in your team.'],
    ['Un autre outil ?', 'Another tool?'],
    ['Dites-nous lequel connecter ensuite.', 'Tell us which one to connect next.'],
    ['Proposer un outil', 'Suggest a tool'],
    ['Un ticket en tête ?', 'Have an issue in mind?'],
    ['Explorer Foundry sur GitHub', 'Explore Foundry on GitHub'],
    ['Explorer Foundry sur GitHub (ouvre un nouvel onglet)', 'Explore Foundry on GitHub (opens in a new tab)'],
    ['Haut de page ↑', 'Back to top ↑'],
      ['Du ticket au commit relu.', 'From a ticket to a reviewed commit.'],
    ['Licence MIT', 'MIT license'],
    ['Signaler un problème', 'Report a problem'],
    ['Docs Foundry', 'Foundry Docs'],
    ['Rechercher', 'Search'],
    ['Rechercher dans la documentation', 'Search the documentation'],
    ['Sur cette page', 'On this page'],
    ['Copier', 'Copy'],
    ['Copier la page', 'Copy page'],
    ['Copié', 'Copied'],
    ['Copie impossible', 'Copy failed'],
    ['Guide précédent et suivant', 'Previous and next guide'],
    ['Précédent', 'Previous'],
    ['Suivant', 'Next'],
    ['Aucun résultat', 'No results'],
    ['1 résultat', '1 result'],
    ['résultats', 'results'],
  ]);
  const text = value => english ? translations.get(value) ?? value : value;
  globalThis.foundryLanguage = Object.freeze({ text });
  // The link to the other language keeps the reader at the same place: same guide, same section.
  addEventListener('click', event => {
    const link = event.target.closest?.('a.lang');
    if (link) link.hash = location.hash;
  }, true);
  if (english) return;

  // A French address opened by an English reader moves to its English twin, on arrival only:
  // a reader coming from another page has chosen, by a link or by the FR switch. The console
  // trial has one way back for both languages, so coming from it still counts as arriving.
  try {
    const twin = root.dataset.english;
    // Robots that read pages keep the address they asked for, and so does a page opened from a disk.
    if (!twin || !/^https?:$/.test(location.protocol)) return;
    if (/bot\b|crawl|spider|slurp|lighthouse|inspectiontool|facebookexternalhit/i.test(navigator.userAgent)) return;
    const from = document.referrer ? new URL(document.referrer) : null;
    if (from?.origin === location.origin && !from.href.startsWith(new URL('console/', location.href).href)) return;
    const languages = navigator.languages;
    const preference = Array.isArray(languages) && languages.length ? languages[0] : navigator.language;
    if (typeof preference !== 'string' || !/^en(?:-|$)/.test(Intl.getCanonicalLocales(preference)[0])) return;
    const address = new URL(twin, location.href);
    address.search = location.search;
    address.hash = location.hash;
    // Nothing French is painted while the English page is on its way.
    root.style.visibility = 'hidden';
    setTimeout(() => { root.style.visibility = ''; }, 4000);
    location.replace(address);
  } catch { /* An unreadable preference or address keeps the French page. */ }
})();
