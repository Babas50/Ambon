# Mise en forme des textes et des chants

Décidé et codé le 23/12/2026, d'après la maquette validée par Sébastien (dossier `maquette-mise-en-forme` des fichiers du projet), puis simplifié le même jour à sa demande, sans nouvelle maquette. Pas encore essayé sous Windows.

**Depuis le 27/12/2026, on écrit dans la page** : [EDITEUR.md](EDITEUR.md). Le panneau de droite et la fenêtre flottante décrits ici sont ceux de l'ancien éditeur, gardé en secours pendant une version. Les règles de mise en forme restent valables partout.

## Décisions

- Les modifications sont propres à chaque livret. Les fiches des bibliothèques ne changent jamais depuis l'éditeur.
- On écrit dans le panneau de droite, élargi à 540 px (40 % de la fenêtre au plus). La page au centre se met à jour.
- Couplets, refrains et paragraphes se montent, se descendent et se suppriment. Un couplet supprimé reste récupérable dans l'éditeur, « Remettre » le ramène. (Première version : une carte par couplet, remplacée par le texte d'un seul tenant, voir plus bas.)
- Couleurs limitées au noir et au rouge des rubriques. Pas de choix de police.
- La taille est un pourcentage (70 à 150 %) de celle du livret, pour que la mise en page automatique puisse tout réduire ensemble. Sous 10 pt, le bandeau alerte.
- Le rendu est le même dans l'éditeur, l'aperçu, les PDF et les PNG : c'est le même DOM.

## Simplification (décisions de Sébastien, 23/12/2026)

- **Droits et source** : le statut des droits (textes, chants, images) et la source des textes et chants sont supprimés partout. Cela annule la décision figée « statut des droits sur chaque texte, chant et image » et la mention « © » imprimée en dernière page. Raison donnée : il travaille avec des bibliothèques personnelles. Restent : source, auteur, licence et crédit obligatoire des images. Conversion des données : [ARCHITECTURE.md](ARCHITECTURE.md).
- **Barre allégée** : boutons Ligne vide, Insécable, Espace large, Tout le bloc, Supprimer la sélection, Couper avec marque et Couper ici supprimés, ainsi que les listes Espace avant et Espace après. Même barre dans les fiches et à l'import.
- Les raccourcis Ctrl+Entrée et Ctrl+Maj+Espace restent : le premier est nécessaire aux chants importés sans repère.
- Un espace avant ou après réglé auparavant reste imprimé, pour ne pas changer les livrets existants. Le bouton « Retirer l'espace ajouté » n'apparaît que sur ces passages.
- **« Commencer sur la page suivante »** : le bloc ouvre toujours une page, dans l'éditeur, l'aperçu et les exports. Le blanc laissé avant lui n'est pas signalé comme de la place à gagner. Sans effet si le bloc est déjà en haut d'une page.
- Icônes sur Annuler et Rétablir, avec leur libellé.

## Texte d'un seul tenant (décisions de Sébastien, 23/12/2026)

- **Une seule zone de texte** par bloc, à la place des cartes. Le nom de chaque couplet ou paragraphe est dans la marge ; ↑ ↓ ✕ y apparaissent pour celui du curseur. On sélectionne, met en forme, copie ou efface à travers plusieurs couplets.
- **Ligne vide = nouveau couplet** ou paragraphe : deux fois Entrée. Une ligne laissée vide au milieu d'un couplet le sépare en deux quand le curseur la quitte.
- **Fenêtre flottante** : la barre en haut, tout le texte en dessous. On l'ouvre par l'icône d'agrandissement dans le coin du texte, ou par un double-clic sur le bloc dans la page. Le bouton séparé « Agrandir le texte » est supprimé. Elle s'ouvre à droite, sur le panneau, pour laisser la page visible ; elle se déplace, se redimensionne et suit le bloc choisi. « Réduire » ou Échap ramène le texte dans le panneau. En bas, un zoom d'affichage (100, 125 ou 150 %, 150 % par défaut, choix gardé) et la mention « Texte agrandi à l'écran, taille imprimée inchangée » (24/12/2026) : 100 % est la taille du panneau, et le livret n'est jamais touché.
- **L'aperçu suit l'édition** (24/12/2026) : la vue va au couplet ou paragraphe du curseur quand il change, ou quand il passe sur une autre page. Elle ne bouge ni à chaque lettre, ni s'il est déjà visible. Si l'on défile à la main, elle attend le prochain changement de passage.
- Les fiches des bibliothèques et l'écran d'import utilisent la même zone, sans la fenêtre flottante.
- **Auteurs et cote des chants supprimés** partout : fiches, import, impression et alerte avant export. Conversion des données : [ARCHITECTURE.md](ARCHITECTURE.md).

## Positions des images (décision de Sébastien, 23/12/2026)

| | Gauche | Centre | Droite |
| --- | --- | --- | --- |
| Haut | en haut à gauche | centre haut | en haut à droite |
| Milieu | au milieu à gauche | centre milieu | au milieu à droite |
| Bas | en bas à gauche | centre bas | en bas à droite |

- S'y ajoutent, comme avant : au-dessus, en dessous, filigrane. Choix par glisser-déposer ou dans la liste « Placement » du panneau.
- Les anciennes positions gauche, droite et centre sont celles du haut : les livrets existants ne changent pas.
- Sur deux colonnes, les positions du centre sont à cheval sur la gouttière. Sur une colonne, le centre haut et le centre bas reviennent à « au-dessus » et « en dessous » ; le centre milieu coupe le texte entre deux lignes, sans texte à côté de l'image.

## Barre

| Réglage | S'applique à |
| --- | --- |
| Gras (Ctrl+G), italique (Ctrl+I), souligné (Ctrl+U), barré, taille, couleur | La sélection ; sans sélection, le mot sous le curseur, sinon ce qui sera tapé ensuite |
| Alignement, retrait (crans de 5 mm), interligne | Le couplet ou paragraphe du curseur, ou tous ceux de la sélection |
| Saut de ligne (Entrée) ; au clavier seulement : insécable (Ctrl+Maj+Espace) | La position du curseur |
| ¶ Marques | Affichage dans l'éditeur seulement, jamais imprimé |
| Ctrl+Entrée (sans bouton) | Sépare le couplet en deux au curseur. Sert aux chants sans lignes vides |

Retour arrière au début d'un couplet le réunit au précédent. Un texte collé avec des lignes vides donne un couplet par morceau.
« Rétablir l'original » (sous le texte) revient au texte d'avant la première modification dans ce livret.

## Données

- `Bloc.texte` : texte brut, toujours à jour (couplets retirés exclus). `Bloc.riche` : paragraphes avec segments stylés. `Bloc.original` : texte d'avant la première modification.
- Le format (`Paragraphe`, `Segment` dans `model.ts`) et ses fonctions (`depuisTexte`, `versTexte`, `compacter`... dans `texte/riche.ts`) ne dépendent pas du bloc de livret : l'import de documents et les fiches de bibliothèque les réutilisent (`texte/fiche.ts`).
- `Bloc.richeOriginal` : mise en forme venue de la bibliothèque, ramenée par « Rétablir l'original ».
- Si `riche` ne correspond plus à `texte`, il est ignoré. Les livrets d'avant s'ouvrent donc sans conversion, et une version plus ancienne d'Ambon ouvre les nouveaux livrets sans la mise en forme.
- Les espaces insécables, fines et larges sont conservées jusqu'à l'impression (elles étaient remplacées par des espaces ordinaires avant cette version). Les espaces ordinaires répétées d'un texte importé sont réduites à une ; celles ajoutées à la main sont gardées.

## Tests

`npm run test:edition` (captures dans `test-output/edition/`).
