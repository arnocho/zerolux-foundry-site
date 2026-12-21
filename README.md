# zerolux-foundry

Site de présentation de [zerolux-foundry](https://github.com/arnocho/zerolux-foundry). La démonstration montre comment une demande GitHub devient une fonctionnalité : la relecture refuse une première version, le ticket repart en correction, puis le code approuvé est fusionné. Elle illustre le produit avec des données fictives.

Le bandeau d’accueil se construit sur place en 4 secondes. Trois curseurs représentent les agents IA Sam, Ada et Lou qui déplacent ses éléments en parallèle. Le bouton « Rejouer la création de cette page » relance la séquence. Les liens directs, la navigation au clavier et les préférences de mouvement réduit donnent accès immédiatement à la page complète.

La section des intégrations distingue ce qui existe (GitHub, trait plein) de ce qui est en préparation (traits pointillés). Les logos de `web/logos/` appartiennent à leurs propriétaires.

Le bandeau reprend le [symbole monochrome de Google Antigravity](https://antigravity.google/press/). Lorsqu’un outil devient disponible, documenter sa configuration, retirer son nom de `planned` dans `scripts/english-words.mjs`, puis lancer `node scripts/english.mjs`. La mention « Bientôt » disparaît dans les deux langues.

La maquette de référence est dans `design/`. Seul le contenu de `web/` est destiné à être servi. Les polices Geist et Geist Mono sont distribuées avec leur [licence OFL](web/fonts/Geist-LICENSE.txt).

Le dernier mot du titre se dissout puis laisse la place à un autre ; la phrase d’origine reste dans la page pour les lecteurs d’écran, la copie et l’impression. La brume de l’accueil suit légèrement la souris, qui la brasse aussi comme un fluide (WebGL, sans calcul une fois l’air retombé ; sans WebGL, seul le léger suivi reste). La brume est là dès le premier affichage : `web/mist.css` contient son image au repos, et les deux couches calculées apparaissent ensuite par-dessus la même image, sans changement visible. `scripts/mist-poster.mjs` redessine cette image quand la texture, les couches ou leur pose de départ changent. Le bas de page reprend ses deux couches à la première apparition, sans recalculer la texture. Le bouton de la démo fait défiler la page jusqu’à sa section. Si le navigateur demande une réduction des animations, le titre et la brume restent fixes et la navigation est immédiate.

Un lien partagé vers l’accueil ou la documentation affiche `web/social-preview.jpg`, la même image que sur le dépôt du moteur, en JPEG parce que tous les réseaux le lisent. Les balises sont dans l’en-tête de chaque page. Leur adresse est complète, car les réseaux vont chercher l’image eux-mêmes.

## Deux langues

Chaque page existe en français et en anglais, à deux adresses : `/` et `/en/`, `/docs.html` et `/en/docs.html`. Les pages françaises sont la source. `node scripts/english.mjs` écrit `web/en/` à partir d’elles : même balisage, textes anglais, adresses un dossier plus bas. Les mots communs viennent de `web/language.mjs`, ceux de la documentation de `scripts/english-words.mjs`. Un texte français sans anglais arrête le script ; `--missing` liste ce qui manque. Après toute modification d’une page française, relancer le script et livrer `web/en/` avec.

Un lien dans l’en-tête et dans le pied de page passe d’une langue à l’autre. À l’arrivée sur une page française, un navigateur réglé en anglais est envoyé une fois vers la page anglaise. Un lecteur qui vient d’une autre page du site garde la langue qu’il a choisie. Rien n’est enregistré dans le navigateur. Chaque page nomme sa jumelle (`hreflang`), et `web/sitemap.xml` liste les quatre adresses.

## Autour des pages

`web/vercel.json` porte les en-têtes de réponse : une politique de contenu qui n’autorise que les fichiers du site, et les protections habituelles. La console garde la politique écrite dans sa propre page. `web/404.html` répond aux adresses inconnues. `web/robots.txt` et `web/sitemap.xml` s’adressent aux moteurs de recherche. `node scripts/icons.mjs` redessine `web/favicon.ico` et `web/apple-touch-icon.png` à partir du Z de l’en-tête.

## Servir et vérifier

Depuis la racine, servir le site avec `node scripts/serve.mjs`, puis ouvrir `http://127.0.0.1:8000`. Ce serveur envoie les mêmes en-têtes que l’hébergeur et la même page pour une adresse inconnue. Aucun service externe ni stockage n’est nécessaire.

Vérifications hors ligne, avec Node 26, Python 3 et Chromium déjà disponibles, sans installation :

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests
```

L’animation de l’accueil et les intégrations se vérifient seules avec `node --test tests/making.test.mjs`. Les PNG sont capturés et vérifiés en mémoire. Chaque navigateur utilise un répertoire temporaire unique, nettoyé en `finally`, même après un échec. Aucun artefact n’est conservé : `git status --porcelain` doit rester vide après les suites sur un checkout propre.

À 320, 768 et 1440 px, vérifier l’assemblage de l’accueil, son interruption, la relecture et les statuts des intégrations. Les suites couvrent aussi les liens, le sous-répertoire, le mouvement réduit, la confidentialité et les interactions existantes.

## Console à essayer

`web/console/` contient la console de Foundry avec des tickets fictifs. Tout s’exécute dans le navigateur et aucun appel ne part vers un serveur. Seuls le thème et les réglages d’affichage restent dans le navigateur. Ce dossier est généré. Pour le refaire depuis un checkout voisin de la console :

```sh
node console-demo/build.mjs ../zerolux-foundry/console
```
