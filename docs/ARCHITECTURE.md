# Architecture d'Ambon

## Installation

Installeur NSIS (`Ambon-installation-x.y.z.exe`) construit par GitHub Actions sur Windows. Non signé pour l'instant : SmartScreen avertit au premier lancement. Mises à jour depuis l'application : voir [MISE-A-JOUR.md](MISE-A-JOUR.md).

## Choix de la pile (validé le 16/12/2026)

Electron + TypeScript. Raison : l'écran, le PDF et le PNG sont produits par le même moteur (Chromium). Ce qu'on voit dans l'éditeur est exactement ce qui s'imprime, y compris l'habillage du texte autour des images en colonnes, qui était le risque principal.

Contreparties acceptées : installeur d'environ 100 Mo, mémoire plus élevée qu'une application native.

## Découpage

```
src/main/            Processus principal Electron
  main.ts            Fenêtre, export PDF (printToPDF), export PNG 300 dpi (capture DevTools), accès à la base
  bdd.ts             Base SQLite (node:sqlite intégré à Electron) : une table par bibliothèque, sauvegarde VACUUM INTO
  preload.ts         Pont minimal exposé à l'interface (window.ambon, ambonBdd, ambonImport, ambonArchives, ambonMaj)
  conversion.ts      Word et LibreOffice : documents convertis en PDF (sans dépendance à Electron)
  archives.ts        Anciens livrets : ajout dans la base, ouverture
  miseajour.ts       Mise à jour depuis les versions GitHub (electron-updater), sauvegarde avant installation
src/renderer/        Interface et moteur de mise en page (aucune dépendance à Electron)
  model.ts           Livret, blocs, images, réglages
  texte/riche.ts     Texte mis en forme : modèle, styles, coupures (sans DOM)
  texte/fiche.ts     Texte mis en forme des fiches de chants, de textes et de notes, passage vers un livret
  layout/rendu.ts    Rendu d'un bloc : 1 ou 2 colonnes, images aimantées, filigrane, équilibrage
  layout/pagination.ts  Écoulement des blocs dans les pages A5, règles de coupure, mise en page automatique
  layout/optimisation.ts  Pistes mesurées pour gagner de la place (« Chercher de la place »)
  layout/pages.ts    Pages, numéros, crédits d'images
  export/imposition.ts  Ordre des pages sur les feuilles A4 (piqûre à cheval)
  export/sortie.ts   Préparation des sorties, contrôles avant export, allègement des images
  editor/glisser.ts  Glisser-déposer avec zones aimantées
  library/images.ts  Bibliothèque d'images et métadonnées (source, auteur, licence)
  main.ts            Coquille : en-tête, navigation entre les écrans
  ui.ts              Outils d'interface (éléments, fenêtres, champs)
  donnees/           Types des fiches, dépôt (SQLite dans l'application, stockage local dans un navigateur), recherche
  import/            Lecture des documents Word (mammoth) et PDF (pdf.js), découpage en couplets et paragraphes
  ecrans/            Livrets, éditeur (editeur.ts : état et actions ; ecran-page.ts et edition-page.ts : écriture sur la page, voir EDITEUR.md), barre de mise en forme et texte d'un seul tenant (edition-texte.ts), le même dans les fiches (texte-fiche.ts), fenêtre flottante (fenetre-texte.ts), aperçu avant impression (apercu.ts), chants, textes, notes, images, paroisse, archives, import Word et PDF (import.ts), écran de bibliothèque générique
public/bibliotheque/images/  Fonds d'images originales + manifest.json
scripts/             Génération des images, tests de bout en bout
```

## Principes du moteur de mise en page

- Unités : millimètres en CSS, pixels à 96 dpi pour les mesures. Page A5 148 × 210 mm, marges 11 mm.
- Texte mis en forme : `Bloc.riche` (paragraphes et segments stylés) à côté du texte brut `Bloc.texte`. Voir [MISE-EN-FORME.md](MISE-EN-FORME.md).
- Mesure réelle : chaque fragment de bloc est rendu hors écran et mesuré. Pas d'estimation.
- Deux colonnes : recherche dichotomique du point de coupure qui équilibre les colonnes, entre deux mots pour un texte. Un chant passe d'une colonne à l'autre entre deux strophes seulement (entre deux lignes s'il n'en a qu'une), quitte à avoir des colonnes un peu inégales (décision du 23/12/2026).
- Image sur le côté : flottant CSS. Au milieu ou en bas, une cale invisible de largeur nulle le fait descendre ; sa hauteur est recalculée jusqu'à ce que celle du bloc ne change plus.
- Image au centre sur deux colonnes : positionnée au-dessus de la gouttière, avec deux réserves flottantes symétriques dans chaque colonne. Positions possibles : [MISE-EN-FORME.md](MISE-EN-FORME.md).
- Filigrane : derrière le texte, sans effet sur la hauteur du bloc.
- Pagination : un chant se coupe entre deux strophes (au moins deux de chaque côté s'il en a quatre ou plus) et rappelle son refrain sur la suite ; un texte en une colonne peut se couper entre deux lignes, avec au moins 2 lignes de chaque côté ; en deux colonnes, entre deux paragraphes. Le titre n'est jamais seul en bas de page. Un paragraphe plus haut qu'une page est placé quand même et signalé. Détails : [APERCU-IMPRESSION.md](APERCU-IMPRESSION.md).
- Mise en page automatique : espacement de 100 à 40 %, puis images de 100 à 60 %, puis texte de 11 à 9 pt, par dichotomie (pas de 5 % et 0,25 pt). Si cela ne suffit pas, l'utilisateur confirme l'ajout d'une feuille (+4 pages). L'encart A5 n'est plus proposé (18/12/2026) ; les livrets qui en ont un restent exportables.

## Imposition

Pour N pages (multiple de 4), la feuille s porte au recto [N − 2s | 1 + 2s] et au verso [2 + 2s | N − 1 − 2s]. Pour 4 pages : recto 4 et 1, verso 2 et 3, retournement sur le bord court.

Encart A5 (anciens livrets seulement, plus proposé) : placé au centre du livret dans l'ordre de lecture, imprimé en deux exemplaires sur une feuille A4 à couper.

## Données

- Fichier `ambon.sqlite` dans le profil Windows de l'utilisateur (`%APPDATA%\Ambon`). Une table par bibliothèque ; chaque fiche est un document JSON. Les images importées sont dans la base : un seul fichier à sauvegarder.
- Module `node:sqlite` fourni par Electron : aucune dépendance native à recompiler.
- Recherche : en mémoire, sans accents ni majuscules. Les bibliothèques d'une paroisse (quelques milliers de fiches) tiennent largement en mémoire. Si elles grossissent beaucoup, la base permet de passer à l'index plein texte FTS5 (`remove_diacritics`, testé).
- Schéma 2 (23/12/2026) : au premier démarrage, `BaseAmbon.migrer` retire le statut des droits et la source des chants, des textes et des blocs de livrets, et le statut des droits des images. Avant toute modification, la base est copiée dans `sauvegardes/avant-retrait-droits-<date>.sqlite`, à côté d'elle, et la copie est comparée fiche par fiche. Copie impossible : rien n'est modifié, nouvel essai au démarrage suivant. L'emplacement de la copie est affiché une fois ; elle n'est jamais supprimée par Ambon. Une fiche importée d'une version précédente est nettoyée à l'enregistrement.
- Schéma 3 (23/12/2026) : même conversion, qui retire en plus les auteurs et la cote des chants et des blocs de livrets. Copie d'avant : `sauvegardes/avant-conversion-<date>.sqlite`. Les auteurs et cotes déjà saisis ne sont plus que dans cette copie.
- Archives (24/12/2026) : les fiches sont dans la table `archives`, les PDF dans `archives_pdf`, pour lister sans les charger. Voir [ARCHIVES.md](ARCHIVES.md).
- Paroisse (24/12/2026) : une seule fiche, avec `communes` (liste de noms) et `logo`. L'ancien champ `commune` est lu et découpé sur les virgules ; s'il existe plusieurs anciennes fiches, l'écran demande laquelle garder.
- Copie figée : chaque livret porte `paroisseNom`, `paroisseLogo` et `commune`, écrits à la création. Les livrets plus anciens les reçoivent juste avant la première modification de la paroisse, sans changer leur date de modification. L'image du logo n'est pas dupliquée : une image utilisée par un livret n'est jamais effacée, « Supprimer » la retire seulement de la liste. « Propriétés » d'un livret garde l'ancienne paroisse, sauf choix explicite de l'actuelle ; une copie de livret prend l'actuelle.
- Notes (24/12/2026) : bibliothèque des notes personnelles et des extraits, à insérer dans un livret comme compléments (méditation, mot du célébrant). Table `notes`, créée au démarrage, sans conversion des données existantes. Pas de troisième modèle : une fiche `Texte` est une `Note` plus les champs liturgiques (référence, année, temps), et tout ce qui touche au texte est commun (éditeur, import, mise en forme). Fiche : titre, type (« Note personnelle » ou « Extrait »), contenu, étiquettes, date de création non modifiable. Ni auteur, ni source, ni droits, ni cote. Dans un livret, une note devient un bloc `texte` ordinaire dont `origine.collection` vaut `notes` : son titre s'imprime, sauf s'il est effacé dans le bloc.
- Filtres (24/12/2026) : chaque filtre commence par son choix neutre, « Moment : tous », « Étiquette : toutes » (`choixTous`, `recherche.ts`). Le filtre par étiquette reste visible même sans étiquette.
- Sauvegarde : « Sauvegarder tout » produit une copie cohérente de la base (`VACUUM INTO`).

## Prochaines étapes prévues

1. Restauration d'une sauvegarde depuis l'application.
2. Import des JPEG et PDF scannés (Tesseract hors ligne) : seconde étape, voir [IMPORT.md](IMPORT.md).
3. Version gros caractères.
4. Installeur signé.

## Points de vigilance

- Césure automatique : dépend des dictionnaires de Chromium, absents hors ligne dans Electron sous Linux. À vérifier sous Windows ; sinon, intégrer un dictionnaire français (Hyphenopoly, licence MIT).
- Mise en page automatique : environ 2 s sur un livret chargé. Un cache des mesures est prévu si cela gêne.

## Listes des chants, textes et notes (27/12/2026)

- Pas de bouton « Modifier » : un clic sur la ligne ouvre la fiche, entièrement modifiable. Le texte est à gauche, le classement (moments, temps, étiquettes) à droite.
- Suppression par cases à cocher, même pour une seule fiche. Une fiche masquée par un filtre est décochée : on ne supprime que ce qu'on voit.
- « Annuler la suppression » remet les fiches, tant que l'écran de la bibliothèque reste ouvert.
