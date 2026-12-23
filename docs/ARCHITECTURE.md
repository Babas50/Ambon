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
  preload.ts         Pont minimal exposé à l'interface (window.ambon, ambonBdd, ambonMaj)
  miseajour.ts       Mise à jour depuis les versions GitHub (electron-updater), sauvegarde avant installation
src/renderer/        Interface et moteur de mise en page (aucune dépendance à Electron)
  model.ts           Livret, blocs, images, statut des droits, réglages
  texte/riche.ts     Texte mis en forme : modèle, styles, coupures (sans DOM)
  layout/rendu.ts    Rendu d'un bloc : 1 ou 2 colonnes, images aimantées, filigrane, équilibrage
  layout/pagination.ts  Écoulement des blocs dans les pages A5, règles de coupure, mise en page automatique
  layout/optimisation.ts  Pistes mesurées pour gagner de la place (« Chercher de la place »)
  layout/pages.ts    Pages, numéros, crédits d'images
  export/imposition.ts  Ordre des pages sur les feuilles A4 (piqûre à cheval)
  export/sortie.ts   Préparation des sorties, contrôles avant export, allègement des images
  editor/glisser.ts  Glisser-déposer avec zones aimantées
  library/images.ts  Bibliothèque d'images et métadonnées de droits
  main.ts            Coquille : en-tête, navigation entre les écrans
  ui.ts              Outils d'interface (éléments, fenêtres, champs)
  donnees/           Types des fiches, dépôt (SQLite dans l'application, stockage local dans un navigateur), recherche,
                     aelf.ts : conversion des lectures AELF en fiches de textes
  ecrans/            Livrets, éditeur, barre de mise en forme et cartes de texte (edition-texte.ts), aperçu avant impression (apercu.ts), chants, textes, images, paroisses, écran de bibliothèque générique
public/bibliotheque/images/  Fonds d'images originales + manifest.json
scripts/             Génération des images, tests de bout en bout
```

## Principes du moteur de mise en page

- Unités : millimètres en CSS, pixels à 96 dpi pour les mesures. Page A5 148 × 210 mm, marges 11 mm.
- Texte mis en forme : `Bloc.riche` (paragraphes et segments stylés) à côté du texte brut `Bloc.texte`. Voir [MISE-EN-FORME.md](MISE-EN-FORME.md).
- Mesure réelle : chaque fragment de bloc est rendu hors écran et mesuré. Pas d'estimation.
- Deux colonnes : recherche dichotomique du point de coupure qui équilibre les colonnes, entre deux mots pour un texte. Un chant passe d'une colonne à l'autre entre deux strophes seulement (entre deux lignes s'il n'en a qu'une), quitte à avoir des colonnes un peu inégales (décision du 23/12/2026).
- Image au centre : positionnée au-dessus de la gouttière, avec deux réserves flottantes symétriques dans chaque colonne.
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
- Sauvegarde : « Sauvegarder tout » produit une copie cohérente de la base (`VACUUM INTO`).

## Prochaines étapes prévues

1. Restauration d'une sauvegarde depuis l'application.
2. Import Word (mammoth) et PDF avec texte (pdf.js), avec relecture : spécifié, non codé, voir [IMPORT.md](IMPORT.md). JPEG et PDF scannés (Tesseract hors ligne) : seconde étape.
3. Version gros caractères.
4. Installeur signé.

## Import AELF (activé le 18/12/2026, abandonné le 23/12/2026)

Sébastien a abandonné cet import au profit de sa bibliothèque personnelle. Le code décrit ici est encore présent dans la version 0.4.0 ; son retrait est décrit dans [IMPORT.md](IMPORT.md).

- Source : API publique `https://api.aelf.org/v1/messes/AAAA-MM-JJ/zone`, sans clé ni compte. Vérifiée le 18/12/2026.
- Dans l'application, la requête part du processus principal (`aelf:messes`, `net.fetch`) : pas de dépendance aux règles CORS du site. Dans un navigateur (développement, tests), `fetch` direct, autorisé par la CSP (`connect-src https://api.aelf.org`).
- Chaque lecture devient une fiche de la bibliothèque des textes : Première lecture, Psaume (refrain en tête, préfixé R/), Deuxième lecture, Acclamation de l'Évangile, Évangile. Type, référence, année A/B/C, temps liturgique et étiquettes (AELF, nom du jour, date) sont remplis. Le HTML de l'AELF est converti en texte brut : paragraphes séparés par une ligne vide, retours à la ligne conservés.
- Droits : source « Textes liturgiques © AELF, Paris » sur chaque fiche ; statut des droits choisi à l'import par la paroisse (« En attente » par défaut, mémorisé ensuite). Un statut « En attente » déclenche l'alerte habituelle avant export. La mention est imprimée en dernière page du livret dès qu'un bloc de texte porte une source avec ©.
- Doublons : une lecture déjà importée pour la même date (même titre, même référence) est ignorée.
- Interrupteur : `AELF_ACTIVE` dans `ecrans/textes.ts`.

## Points de vigilance

- Césure automatique : dépend des dictionnaires de Chromium, absents hors ligne dans Electron sous Linux. À vérifier sous Windows ; sinon, intégrer un dictionnaire français (Hyphenopoly, licence MIT).
- Mise en page automatique : environ 2 s sur un livret chargé. Un cache des mesures est prévu si cela gêne.
