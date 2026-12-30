# Écrire sur la page

Codé le 27/12/2026 après le « go » de Sébastien sur la maquette (dossier `editeur-wysiwyg` des fichiers du projet). Version 0.13.0 essayée sous Windows et approuvée par Sébastien le 27/12/2026.

## Décisions (27/12/2026)

- **On écrit dans la page elle-même.** Le panneau de droite et la fenêtre flottante du 23/12/2026 disparaissent. Pour voir plus gros : zoom de la page, de « Page entière » à 200 %.
- **Barre fixe sur deux rangées** : « Texte » (mise en forme) et « Bloc » (colonnes, page suivante, ordre, copie, suppression, titre, « Rétablir l'original », logo). Mêmes boutons à la même place pour tous les blocs : un réglage sans objet est éteint, jamais retiré. Ce qui varie est en bout de rangée. Quand une image est choisie, la seconde rangée montre ses réglages. Les images du bloc y ont une vignette : c'est le seul accès à un filigrane, placé derrière le texte.
- **Retirés** : le menu « Plus » (tout est visible) et « Ordre libre », qui n'autorisait qu'une suggestion d'échange de blocs. Un ancien livret où la case était cochée s'ouvre normalement.
- **Volet de gauche repliable** : plan du livret, chants, textes, notes, images. Un clic sur un chant l'insère après le bloc sélectionné, là où un trait doré le montre. Si le bloc sélectionné est vide et de même nature, il est rempli.
- **Marge** : ↑ ↓ ✕ à côté du passage où est le curseur, dans la marge de droite pour la seconde colonne. « Remettre » est au pied de l'écran.
- **Défilement vertical seulement.** Deux pages de front si la fenêtre est assez large, sinon une seule, la suite dessous. Le zoom ne dépasse jamais la largeur visible : le pied d'écran donne alors le zoom réel. L'aperçu avant impression n'est pas concerné.
- Le texte passe d'une page à l'autre pendant la frappe. Une page en trop est cernée de rouge, et le pied d'écran dit de combien le livret dépasse.
- **Bandeau** : au bas de l'écran, seulement s'il y a une alerte ou un réglage à signaler. « Chercher de la place » est au pied de l'écran.
- **Ancien éditeur** gardé en secours pendant une version : bouton « Ancien éditeur » en haut. Le choix est gardé sur le poste.

## Titre du livret : courbure, relief et dégradé (27/12/2026)

Codé après le « go » de Sébastien. Pas encore essayé sous Windows.

- Trois réglages en bout de rangée « Bloc », éteints hors du titre : « Courbure » (0 à 180°), « Relief », « Dégradé » (or et bordeaux, bleu, gris). Tous désactivés par défaut.
- Décision : les dégradés sont une exception, pour ce seul titre, à la limite du noir et du rouge des rubriques (23/12/2026).
- Maj+Entrée ouvre une deuxième ligne ; en courbe, les lignes sont des arcs concentriques. Le sous-titre reste droit.
- Pendant la frappe, le titre s'écrit à plat ; le dessin revient quand le curseur le quitte.
- Un titre trop large pour la page reste sans effet, et le pied d'écran le dit.
- L'ancien éditeur affiche le titre sur une ligne : l'y modifier retire le retour à la ligne.
- Code : `layout/titre.ts`, une lettre par élément SVG, identique à l'écran et dans les exports.

## Réflexes de traitement de texte (27/12/2026)

Codé après le « go » de Sébastien. Pas encore essayé sous Windows.

- Ctrl+P ouvre l'aperçu avant impression. Ctrl+S enregistre sans attendre et le confirme. Les deux valent dans l'éditeur de livret.
- Clic droit dans un texte, sur la page ou dans une fiche : « Couper », « Copier », « Coller ». Comme au clavier, seul le texte brut passe.

## Clavier

- Entrée : à la ligne. Deux fois : nouveau couplet ou paragraphe. Laissé vide, il disparaît.
- Entrée au début d'un passage : une place s'ouvre avant lui.
- Entrée dans un titre : passe au sous-titre ou au texte.
- Maj+Entrée dans le titre du livret : deuxième ligne.
- Ctrl+A : tout le texte du bloc, pas tout le livret. Une sélection à la souris s'arrête aussi à son bloc.
- Suppr retire l'image choisie, Échap revient au texte.
- Image entre deux blocs, frise et réglages chiffrés (27/12/2026) : voir [IMAGES.md](IMAGES.md).
- Raccourcis de mise en forme : [MISE-EN-FORME.md](MISE-EN-FORME.md).

## Fonctionnement

- **Le navigateur n'écrit pas dans la page.** Un paragraphe coupé entre deux colonnes ou deux pages y est en deux morceaux. Chaque frappe est interceptée, appliquée au modèle, puis les pages sont refaites et le curseur replacé (`edition-page.ts`). Mesuré sous Linux : environ 15 ms par touche sur le livret de démonstration.
- `EditionPage` hérite d'`EditionTexte` : mêmes opérations et même barre que dans les fiches.
- Chaque morceau porte `data-p` (paragraphe imprimé) et `data-debut` (premier caractère du morceau), posés par `layout/rendu.ts`.
- **Accents composés** (touche morte ^) : le navigateur les affiche, puis le modèle les écrit une fois composés. Les pages ne sont pas refaites entre-temps.
- **Espace d'une coupure** : elle n'est pas affichée. Le curseur du modèle fait donc foi tant que la sélection n'a pas bougé.
- **Ce que l'impression n'a pas** (`.fantome-saisie`) : passage ou titre encore vide, ajouté après la pagination, le temps d'une première lettre. La page peut alors dépasser d'une ligne à l'écran.
- **Marques ¶** : dessinées par-dessus la page. Dans le texte, elles changeraient les coupures de lignes.
- `ecran-page.ts` contient l'écran ; l'état du livret et les actions restent dans `editeur.ts`.

## À retirer avec l'ancien éditeur

`rendrePanneau`, `suivreEdition` et leurs réglages dans `editeur.ts`, `fenetre-texte.ts`, les styles associés, la clé `ambon.editeur`, et le choix de l'ancien éditeur dans les tests `proto`, `edition`, `biblio` et `import`, à porter sur la page.

## Tests

`npm run test:page` : frappe, coupures entre pages et colonnes, couplets, titres, accents, collage, images, volet, débordement, retour à l'ancien éditeur. Il vérifie aussi que chaque ligne à l'écran est à la même place que dans l'export, à 1 px près, à 100 et 150 %, avec et sans les marques.
