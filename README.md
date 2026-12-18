# zerolux-foundry

Site de présentation de [zerolux-foundry](https://github.com/arnocho/zerolux-foundry). La démonstration montre comment une demande GitHub devient une fonctionnalité : la relecture refuse une première version, le ticket repart en correction, puis le code approuvé est fusionné. Elle illustre le produit avec des données fictives.

La section « Ce site est livré par Foundry » s’appuie au contraire sur l’historique public de ce dépôt. `web/making.mjs` y rejoue la construction de l’accueil avec quatre vrais tickets. Les heures d’ouverture et de fusion sont écrites dans ce fichier. La petite page est redessinée en HTML, seule sa brume est une image (`web/making/`). L’animation se joue une fois, s’arrête hors de l’écran et se met en pause. Sans JavaScript ou avec un mouvement réduit, la page terminée reste affichée.

La section des intégrations distingue ce qui existe (GitHub, trait plein) de ce qui est en préparation (traits pointillés). Les logos de `web/logos/` appartiennent à leurs propriétaires.

La maquette de référence est dans `design/`. Seul le contenu de `web/` est destiné à être servi. Les polices Geist et Geist Mono sont distribuées avec leur [licence OFL](web/fonts/Geist-LICENSE.txt).

Le dernier mot du titre se dissout puis laisse la place à un autre ; la phrase d’origine reste dans la page pour les lecteurs d’écran, la copie et l’impression. La brume de l’accueil suit légèrement la souris, qui la brasse aussi comme un fluide (WebGL, sans calcul une fois l’air retombé ; sans WebGL, seul le léger suivi reste). La brume est là dès le premier affichage : `web/mist.css` contient son image au repos, et les deux couches calculées apparaissent ensuite par-dessus la même image, sans changement visible. `scripts/mist-poster.mjs` redessine cette image quand la texture, les couches ou leur pose de départ changent. Le bas de page reprend ses deux couches à la première apparition, sans recalculer la texture. Le bouton de la démo fait défiler la page jusqu’à sa section. Si le navigateur demande une réduction des animations, le titre et la brume restent fixes et la navigation est immédiate.

Un lien partagé vers l’accueil ou la documentation affiche `web/social-preview.webp`, la même image que sur le dépôt du moteur. Les balises sont dans l’en-tête des deux pages. Leur adresse est complète, car les réseaux vont chercher l’image eux-mêmes.

Depuis la racine, servir le site avec `python3 -m http.server 8000 --bind 127.0.0.1 --directory web`, puis ouvrir `http://127.0.0.1:8000`. Aucun service externe ni stockage n’est nécessaire.

Vérifications hors ligne, avec Node 26, Python 3 et Chromium déjà disponibles, sans installation :

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests
```

L’animation de l’accueil et les intégrations se vérifient seules avec `node --test tests/making.test.mjs`. Les PNG sont capturés et vérifiés en mémoire. Chaque navigateur utilise un répertoire temporaire unique, nettoyé en `finally`, même après un échec. Aucun artefact n’est conservé : `git status --porcelain` doit rester vide après les suites sur un checkout propre.

À 320, 768 et 1440 px, vérifier la construction de l’accueil ticket par ticket, la pause, la reprise et les statuts des intégrations. Les suites couvrent aussi les liens, le sous-répertoire, le mouvement réduit, la confidentialité et les interactions existantes.

## Console à essayer

`web/console/` contient la console de Foundry avec des tickets fictifs. Tout s’exécute dans le navigateur et aucun appel ne part vers un serveur. Seuls le thème et les réglages d’affichage restent dans le navigateur. Ce dossier est généré. Pour le refaire depuis un checkout voisin de la console :

```sh
node console-demo/build.mjs ../zerolux-foundry/console
```
