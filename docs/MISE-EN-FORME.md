# Mise en forme des textes et des chants

Décidé et codé le 23/12/2026, d'après la maquette validée par Sébastien (dossier `maquette-mise-en-forme` des fichiers du projet).

## Décisions

- Les modifications sont propres à chaque livret. Les fiches des bibliothèques ne changent jamais depuis l'éditeur.
- On écrit dans le panneau de droite, élargi à 540 px (40 % de la fenêtre au plus). La page au centre se met à jour.
- Une carte par couplet, refrain ou paragraphe : monter, descendre, supprimer. Une carte supprimée reste dans l'éditeur, « Remettre » la ramène.
- Couleurs limitées au noir et au rouge des rubriques. Pas de choix de police.
- La taille est un pourcentage (70 à 150 %) de celle du livret, pour que la mise en page automatique puisse tout réduire ensemble. Sous 10 pt, le bandeau alerte.
- Le statut des droits reste visible sous le texte et n'est pas touché par les modifications.
- Le rendu est le même dans l'éditeur, l'aperçu, les PDF et les PNG : c'est le même DOM.

## Barre

| Réglage | S'applique à |
| --- | --- |
| Gras (Ctrl+G), italique (Ctrl+I), souligné (Ctrl+U), barré, taille, couleur | La sélection ; sans sélection, le mot sous le curseur, sinon ce qui sera tapé ensuite |
| Alignement, retrait (crans de 5 mm), interligne, espace avant et après | Le couplet ou paragraphe du curseur |
| Tout le bloc | Étend les réglages ci-dessus à tout le bloc |
| Ligne vide, saut de ligne (Entrée), insécable (Ctrl+Maj+Espace), espace large | La position du curseur |
| ¶ Marques | Affichage dans l'éditeur seulement, jamais imprimé |
| Supprimer la sélection, Couper avec marque […] | La sélection |
| Couper ici (Ctrl+Entrée) | Sépare le couplet en deux au curseur. Sert aux chants sans lignes vides |

Retour arrière au début d'une carte la réunit à la précédente. Un texte collé avec des lignes vides donne une carte par morceau.
« Rétablir l'original » (sous le texte) revient au texte d'avant la première modification dans ce livret.

## Données

- `Bloc.texte` : texte brut, toujours à jour (couplets retirés exclus). `Bloc.riche` : paragraphes avec segments stylés. `Bloc.original` : texte d'avant la première modification.
- Le format (`Paragraphe`, `Segment` dans `model.ts`) et ses fonctions (`depuisTexte`, `versTexte`, `compacter`... dans `texte/riche.ts`) ne dépendent pas du bloc de livret : l'import de documents et les fiches de bibliothèque les réutilisent (`texte/fiche.ts`).
- `Bloc.richeOriginal` : mise en forme venue de la bibliothèque, ramenée par « Rétablir l'original ».
- Si `riche` ne correspond plus à `texte`, il est ignoré. Les livrets d'avant s'ouvrent donc sans conversion, et une version plus ancienne d'Ambon ouvre les nouveaux livrets sans la mise en forme.
- Les espaces insécables, fines et larges sont conservées jusqu'à l'impression (elles étaient remplacées par des espaces ordinaires avant cette version). Les espaces ordinaires répétées d'un texte importé sont réduites à une ; celles ajoutées à la main sont gardées.

## Tests

`npm run test:edition` (captures dans `test-output/edition/`).
