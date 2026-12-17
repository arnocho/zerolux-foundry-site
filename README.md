# zerolux-foundry

Site de présentation de [zerolux-foundry](https://github.com/arnocho/zerolux-foundry). La démonstration montre comment une demande GitHub devient une fonctionnalité. Les interactions de la page illustrent le produit avec des données fictives.

La maquette de référence est dans `design/`. Seul le contenu de `web/` est destiné à être servi. Les polices Geist et Geist Mono sont distribuées avec leur [licence OFL](web/fonts/Geist-LICENSE.txt).

Le dernier mot du titre se dissout puis laisse la place à un autre ; la phrase d’origine reste dans la page pour les lecteurs d’écran, la copie et l’impression. La brume de l’accueil suit légèrement la souris, qui la brasse aussi comme un fluide (WebGL, sans calcul une fois l’air retombé ; sans WebGL, seul le léger suivi reste). Le bas de page reprend ses deux couches à la première apparition, sans recalculer la texture. Les deux boutons d’accueil font défiler la page jusqu’à leur section. Si le navigateur demande une réduction des animations, le titre et la brume restent fixes et la navigation est immédiate.

Depuis la racine, servir le site avec `python3 -m http.server 8000 --bind 127.0.0.1 --directory web`, puis ouvrir `http://127.0.0.1:8000`. Aucun service externe ni stockage n’est nécessaire.

Vérifications hors ligne, avec Node 26, Python 3 et Chromium déjà disponibles, sans installation :

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests
```

La console seule se vérifie avec `node --test tests/console-browser.mjs`. Les PNG sont capturés et vérifiés en mémoire. Chaque navigateur utilise un répertoire temporaire unique, nettoyé en `finally`, même après un échec. Aucun artefact n’est conservé : `git status --porcelain` doit rester vide après les suites sur un checkout propre.

À 320, 768 et 1440 px, vérifier les captures clair/sombre côte à côte, les résultats et l’approbation. Les onglets acceptent clic, Entrée/Espace, flèches cycliques, Home/End et Tab/Maj+Tab ; le panneau actif garde un focus visible sans déplacement. Les suites couvrent aussi les liens, le sous-répertoire, le mouvement réduit, la confidentialité et les interactions existantes.
