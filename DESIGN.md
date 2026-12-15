# Référence visuelle

Le dossier design contient les sources de la maquette approuvée. Il reste en lecture seule. La version livrée est un site statique indépendant dans web/. Reprendre fidèlement les textes, la composition, le Z et les interactions, avec les corrections nécessaires pour l’accessibilité et l’affichage mobile. Les démos sont locales et illustratives.

- page.html donne l’ordre, les symboles SVG, le bandeau et les sections. STORY_MARKUP et PROOF_MARKUP indiquent les emplacements de scene.html et proof.html. STYLE, ART et APP sont les anciens repères d’assemblage.
- page.css couvre le site et le fondu du héros. scene.css complète la démo et la console. Utiliser les fichiers WOFF2 dans web/fonts/, avec des chemins relatifs.
- art.js dessine la brume. app.js regroupe les comportements de la maquette. En production, séparer les responsabilités et protéger les fonctionnalités optionnelles.
- Ne pas exposer les fichiers de conception dans le site. Pas de connexion à une instance du moteur, de données personnelles, de requête externe automatique ou de dépendance à installer.

## Vérification hors ligne

Depuis la racine, Node 26 et Python 3 exécutent les suites sans installation.

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests
```

Les vérifications isolées disposent de web/, tests/ et scripts/ uniquement. Les tests doivent vérifier le rendu ou un comportement public et ne jamais dépendre de design/. Les contrôles existants restent intacts. Ajouter les nouveaux tests dans des fichiers distincts. Limiter chaque modification à son périmètre et à 300 lignes changées hors tests. Le site doit être utilisable avec un hébergement dans un sous-répertoire.
