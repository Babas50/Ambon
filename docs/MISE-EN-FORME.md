# Mise en forme des textes et des chants

Décidé et codé le 23/12/2026, d'après la maquette validée par Sébastien (dossier `maquette-mise-en-forme` des fichiers du projet), puis simplifié le même jour à sa demande, sans nouvelle maquette. Pas encore essayé sous Windows.

## Décisions

- Les modifications sont propres à chaque livret. Les fiches des bibliothèques ne changent jamais depuis l'éditeur.
- On écrit dans le panneau de droite, élargi à 540 px (40 % de la fenêtre au plus). La page au centre se met à jour.
- Une carte par couplet, refrain ou paragraphe : monter, descendre, supprimer. Une carte supprimée reste dans l'éditeur, « Remettre » la ramène.
- Couleurs limitées au noir et au rouge des rubriques. Pas de choix de police.
- La taille est un pourcentage (70 à 150 %) de celle du livret, pour que la mise en page automatique puisse tout réduire ensemble. Sous 10 pt, le bandeau alerte.
- Le rendu est le même dans l'éditeur, l'aperçu, les PDF et les PNG : c'est le même DOM.

## Simplification (décisions de Sébastien, 23/12/2026)

- **Droits et source** : le statut des droits (textes, chants, images) et la source des textes et chants sont supprimés partout. Cela annule la décision figée « statut des droits sur chaque texte, chant et image » et la mention « © » imprimée en dernière page. Raison donnée : il travaille avec des bibliothèques personnelles. Restent : auteurs et cote des chants, imprimés sous le chant, avec leur alerte s'ils manquent ; source, auteur, licence et crédit obligatoire des images. Conversion des données : [ARCHITECTURE.md](ARCHITECTURE.md).
- **Barre allégée** : boutons Ligne vide, Insécable, Espace large, Tout le bloc, Supprimer la sélection, Couper avec marque et Couper ici supprimés, ainsi que les listes Espace avant et Espace après. Même barre dans les fiches et à l'import.
- Les raccourcis Ctrl+Entrée et Ctrl+Maj+Espace restent : le premier est nécessaire aux chants importés sans repère.
- Un espace avant ou après réglé auparavant reste imprimé, pour ne pas changer les livrets existants. Le bouton « Retirer l'espace ajouté » n'apparaît que sur ces passages.
- **« Commencer sur la page suivante »** : le bloc ouvre toujours une page, dans l'éditeur, l'aperçu et les exports. Le blanc laissé avant lui n'est pas signalé comme de la place à gagner. Sans effet si le bloc est déjà en haut d'une page.
- **« Agrandir le texte »** : fenêtre flottante avec la barre et les cartes en grand. Elle se déplace, se redimensionne et suit le bloc choisi. « Fermer » ou Échap ramène le texte dans le panneau.
- Icônes sur Annuler et Rétablir, avec leur libellé.

## Barre

| Réglage | S'applique à |
| --- | --- |
| Gras (Ctrl+G), italique (Ctrl+I), souligné (Ctrl+U), barré, taille, couleur | La sélection ; sans sélection, le mot sous le curseur, sinon ce qui sera tapé ensuite |
| Alignement, retrait (crans de 5 mm), interligne | Le couplet ou paragraphe du curseur |
| Saut de ligne (Entrée) ; au clavier seulement : insécable (Ctrl+Maj+Espace) | La position du curseur |
| ¶ Marques | Affichage dans l'éditeur seulement, jamais imprimé |
| Ctrl+Entrée (sans bouton) | Sépare le couplet en deux au curseur. Sert aux chants sans lignes vides |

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
