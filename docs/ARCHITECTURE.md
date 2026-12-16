# Architecture d'Ambon

## Choix de la pile (validé le 16/12/2026)

Electron + TypeScript. Raison : l'écran, le PDF et le PNG sont produits par le même moteur (Chromium). Ce qu'on voit dans l'éditeur est exactement ce qui s'imprime, y compris l'habillage du texte autour des images en colonnes, qui était le risque principal.

Contreparties acceptées : installeur d'environ 100 Mo, mémoire plus élevée qu'une application native.

## Découpage

```
src/main/            Processus principal Electron
  main.ts            Fenêtre, export PDF (printToPDF), export PNG 300 dpi (capture DevTools)
  preload.ts         Pont minimal exposé à l'interface (window.ambon)
src/renderer/        Interface et moteur de mise en page (aucune dépendance à Electron)
  model.ts           Livret, blocs, images, statut des droits, réglages
  layout/rendu.ts    Rendu d'un bloc : 1 ou 2 colonnes, images aimantées, filigrane, équilibrage
  layout/pagination.ts  Écoulement des blocs dans les pages A5, coupure entre paragraphes, mise en page automatique
  layout/pages.ts    Pages, numéros, crédits d'images
  export/imposition.ts  Ordre des pages sur les feuilles A4 (piqûre à cheval)
  export/sortie.ts   Préparation des sorties, contrôles avant export, allègement des images
  editor/glisser.ts  Glisser-déposer avec zones aimantées
  library/images.ts  Bibliothèque d'images et métadonnées de droits
  main.ts            Éditeur (prototype)
public/bibliotheque/images/  Fonds d'images originales + manifest.json
scripts/             Génération des images, tests de bout en bout
```

## Principes du moteur de mise en page

- Unités : millimètres en CSS, pixels à 96 dpi pour les mesures. Page A5 148 × 210 mm, marges 11 mm.
- Mesure réelle : chaque fragment de bloc est rendu hors écran et mesuré. Pas d'estimation.
- Deux colonnes : texte découpé en mots, recherche dichotomique du point de coupure qui équilibre les colonnes. Les retours à la ligne (couplets) sont conservés.
- Image au centre : positionnée au-dessus de la gouttière, avec deux réserves flottantes symétriques dans chaque colonne.
- Filigrane : derrière le texte, sans effet sur la hauteur du bloc.
- Pagination : un bloc trop long se coupe entre deux paragraphes, jamais au milieu. Le titre suit son premier paragraphe. Un paragraphe plus haut qu'une page est placé quand même et signalé.
- Mise en page automatique : espacement de 100 à 40 %, puis images de 100 à 60 %, puis texte de 11 à 9 pt. Si cela ne suffit pas, l'utilisateur confirme l'ajout d'une feuille (+4 pages) ou d'un encart A5 (+2 pages).

## Imposition

Pour N pages (multiple de 4), la feuille s porte au recto [N − 2s | 1 + 2s] et au verso [2 + 2s | N − 1 − 2s]. Pour 4 pages : recto 4 et 1, verso 2 et 3, retournement sur le bord court.

Encart A5 (hypothèse à confirmer) : placé au centre du livret dans l'ordre de lecture, imprimé en deux exemplaires sur une feuille A4 à couper.

## Prochaines étapes prévues

1. Stockage SQLite (better-sqlite3) : bibliothèques chants, textes, images, paroisses, livrets ; recherche sans accents ni majuscules (FTS5, `remove_diacritics`).
2. Écrans Livrets, Chants, Textes, Images, Paroisses selon les maquettes.
3. Import : Word (mammoth), PDF (pdf.js), JPEG et PDF scannés (Tesseract hors ligne), avec relecture.
4. Module AELF : présent dans le code, désactivé tant que le droit n'est pas obtenu.
5. Sauvegarde de toutes les bibliothèques en un clic (archive zip), version gros caractères.
6. Installeur signé.

## Points de vigilance

- Césure automatique : dépend des dictionnaires de Chromium, absents hors ligne dans Electron sous Linux. À vérifier sous Windows ; sinon, intégrer un dictionnaire français (Hyphenopoly, licence MIT).
- Mise en page automatique : environ 2 s sur un livret chargé. Un cache des mesures est prévu si cela gêne.
