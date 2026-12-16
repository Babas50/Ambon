# Ambon

Éditeur de livrets de messe pour Windows 11 : une feuille A4 paysage pliée en deux (4 pages A5), extensible par feuilles de 4 pages ou par un encart A5, après alerte et confirmation.

Référence fonctionnelle : le cahier des charges et les maquettes du projet. Toute décision nouvelle y est reportée.

## État : prototype du risque principal

Ce premier jalon éprouve ce qui pouvait faire échouer le projet :

- blocs titre, texte et chant, sur 1 ou 2 colonnes équilibrées automatiquement ;
- images glissées et aimantées : gauche, droite, centre entre les colonnes, au-dessus, en dessous, filigrane à opacité réglable ;
- pagination A5 sans jamais couper de texte, alerte de débordement, mise en page automatique (espaces, puis images, puis texte jusqu'à 9 pt), ajout d'une feuille ou d'un encart après confirmation ;
- exports PDF d'impression imposé (recto 4 et 1, verso 2 et 3), PDF léger pour mail, PNG à 300 points par pouce ;
- statut des droits sur chaque texte et chant, mention automatique des auteurs et de la cote, alertes avant export ;
- fonds de 23 images originales (illustrations, filigranes, ornements) avec source, auteur et licence.

Aucun texte liturgique ni chant n'est fourni. Le livret de démonstration (`?demo=1`) ne contient qu'un texte de remplissage neutre.

Pas encore faits : bibliothèques (chants, textes, paroisses, livrets) en base SQLite, import Word/PDF/JPEG, module AELF (prévu, désactivé), installeur signé.

## Lancer

Prérequis : Node.js 22 ou plus récent.

Sous Windows, si PowerShell refuse `npm` (« l'exécution de scripts est désactivée sur ce système »), tapez `npm.cmd` à la place : `npm.cmd install`, `npm.cmd run demo`. Autre solution : utiliser l'invite de commandes (cmd) au lieu de PowerShell.

```bash
npm install
npm start          # compile et ouvre l'application
npm run demo       # idem, avec le livret de démonstration
npm run dev        # interface seule dans un navigateur (http://localhost:5173/?demo=1)
```

## Tester

```bash
npm run test:proto      # Chromium sans écran : colonnes, glisser-déposer, débordement, exports
npm run test:electron   # vraie application Electron : PDF impression, PDF mail, PNG (Linux : xvfb-run -a)
```

Les fichiers produits sont dans `test-output/`.

## Construire l'installeur Windows

```bash
npm run dist:win        # installeur NSIS dans out/ (à lancer sous Windows)
```

L'installeur n'est pas encore signé : Windows SmartScreen affichera un avertissement au premier lancement.

## Organisation

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) et [docs/IMAGES.md](docs/IMAGES.md).
