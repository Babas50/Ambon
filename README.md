# Ambon

Éditeur de livrets de messe pour Windows 11 : une feuille A4 paysage pliée en deux (4 pages A5), extensible par feuilles de 4 pages après alerte et confirmation.

Référence fonctionnelle : le cahier des charges et les maquettes du projet. Toute décision nouvelle y est reportée.

## État : version 0.11

**Bibliothèques** (base SQLite locale, un seul fichier) :

- Livrets : catégories modifiables, modèles, brouillons et livrets terminés, création à partir d'un modèle ou d'un livret existant sans modifier l'original, recherche par titre, date, paroisse ou chant utilisé, import et export de fichiers .ambon ;
- Chants : paroles (refrain et couplets), moment de la messe, temps liturgique, historique d'utilisation pour éviter les répétitions ;
- Textes : lectures, psaumes, prières, référence biblique, année A, B ou C, temps liturgique ;
- Notes : notes personnelles et extraits, même éditeur que les textes, type, étiquettes, date de création, à insérer dans un livret comme compléments ;
- Import de chants, de textes et de notes depuis Word (.docx) et PDF avec texte : un fichier par fiche ou dossier entier, gras, italique, souligné et retours à la ligne repris, écran de vérification avant enregistrement, doublons et fichiers illisibles signalés ;
- Images : fonds Ambon et images importées, modifiables et supprimables (une image du fonds supprimée peut être remise), filtres par thème, usage, orientation, licence ;
- Archives : anciens livrets Word convertis en PDF allégés par Word ou LibreOffice, ou PDF ajoutés directement, classés par date, voir [docs/ARCHIVES.md](docs/ARCHIVES.md) ;
- Convertir Word en PDF : un dossier de documents Word donne des PDF allégés à côté des originaux, sans logiciel à installer, voir [docs/CONVERTISSEUR.md](docs/CONVERTISSEUR.md) ;
- Paroisse : une seule, avec ses communes et son logo, repris dans les nouveaux livrets ; les livrets déjà faits gardent l'ancien nom et l'ancien logo ;
- partout : recherche sans accents ni majuscules, filtres combinables, favoris, étiquettes, tris, fiche modifiable d'un clic sur sa ligne, cases à cocher pour supprimer plusieurs fiches (annulable), enregistrement en variante ou en remplacement, « Sauvegarder la bibliothèque » et « Importer une sauvegarde » avec détection des doublons ;
- « Sauvegarder tout » : copie de toutes les bibliothèques en un clic.

**Éditeur** :

- blocs titre, texte et chant, sur 1 ou 2 colonnes équilibrées automatiquement ;
- écriture directement dans la page imprimée, zoom jusqu'à 200 %, barre unique, volet repliable (plan, chants, textes, notes, images) ; ancien éditeur accessible pendant une version ;
- mise en forme propre à chaque livret, couplets déplacés ou retirés depuis la marge et récupérables, retour à l'original ;
- images glissées et aimantées : en haut, au milieu ou en bas, à gauche, au centre ou à droite, plus au-dessus, en dessous et filigrane à opacité réglable ;
- pagination A5 sans jamais rien tronquer : chants coupés en strophes entières avec rappel du refrain, lectures coupées entre deux lignes sans veuve ni orpheline, alerte quand il faut tourner la page pendant un chant ;
- aperçu avant impression : livret plié, feuilles à imprimer, version mail, identique aux exports ;
- mise en page automatique (espaces, puis images, puis texte jusqu'à 9 pt, avertissement sous 10 pt), pistes mesurées pour gagner de la place (« Chercher de la place »), ajout d'une feuille après confirmation, retrait proposé quand elle devient inutile ;
- exports PDF d'impression imposé (recto 4 et 1, verso 2 et 3), PDF léger pour mail, PNG à 300 points par pouce ;
- alertes avant export ;
- « Page suivante » pour qu'un texte ou un chant commence toujours en haut d'une page ;
- fonds de 55 images originales (illustrations, filigranes, ornements) avec source, auteur et licence ;
- import d'images personnelles (logo de la paroisse, photos) avec source, auteur et licence ; le logo se place en haut à gauche de la première page, à côté du titre ; alerte si une image est trop petite pour l'impression.

Aucun texte liturgique ni chant n'est fourni. Le livret de démonstration (`?demo=1`) ne contient qu'un texte de remplissage neutre.

**Mise à jour** : Ambon vérifie une fois par jour (ou sur demande, bouton « ? ») s'il existe une version plus récente sur GitHub, propose une sauvegarde complète, la télécharge, contrôle son empreinte, puis demande de redémarrer pour terminer. Voir [docs/MISE-A-JOUR.md](docs/MISE-A-JOUR.md).

L'import AELF, abandonné le 23/12/2026, est retiré depuis la version 0.6.0. Import Word et PDF : voir [docs/IMPORT.md](docs/IMPORT.md).

Pas encore faits : import des scans et photos avec reconnaissance de caractères, version gros caractères, restauration d'une sauvegarde depuis l'application, installeur signé.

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
npm run test:biblio     # Chromium sans écran : bibliothèques, livret de paroisse, chant inséré, recherche
npm run test:page       # Chromium sans écran : écriture sur la page, coupures, accents, images, volet, fidélité à l'impression
npm run test:edition    # Chromium sans écran : mise en forme des textes, texte d'un seul tenant, fenêtre flottante, annulation, coupures
npm run test:import     # Chromium sans écran : lecture Word et PDF, écran de vérification, doublons, fiches mises en forme
npm run test:conversion # conversion des archives par LibreOffice (à installer), pilotage de Word sous Windows
npm run test:archives   # archives dans la vraie application (Linux : xvfb-run -a ; LibreOffice à installer)
npm run test:maj        # mise à jour : faux serveur de versions, empreinte, sauvegarde (Linux : xvfb-run -a)
npm run test:electron   # vraie application Electron : base SQLite, sauvegarde, PDF impression, PDF mail, PNG (Linux : xvfb-run -a)
```

Les fichiers produits sont dans `test-output/`.

## Installer sous Windows (méthode classique)

L'installeur `Ambon-installation-x.y.z.exe` est construit automatiquement par GitHub sur une machine Windows, à chaque modification :

1. Onglet **Actions** du dépôt, exécution « Installeur Windows » la plus récente, rubrique **Artifacts** : télécharger `Ambon-installeur-windows` (archive zip contenant le .exe).
2. Pour une version officielle, mettre à jour `version` dans `package.json`, puis créer l'étiquette correspondante (`v0.3.0` par exemple), par `git push origin v0.3.0` ou dans l'onglet **Releases** : quelques minutes plus tard, l'installeur, `latest.yml` et `.blockmap` sont joints à la release, et les postes équipés le proposent d'eux-mêmes.

L'installeur n'est pas encore signé : au premier lancement, Windows SmartScreen affiche « Windows a protégé votre ordinateur ». Cliquer sur **Informations complémentaires**, puis **Exécuter quand même**. Un certificat de signature de code supprimera cet avertissement.

Construction manuelle, sous Windows uniquement : `npm.cmd run dist:win` (résultat dans `out/`).

## Organisation

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/IMAGES.md](docs/IMAGES.md), [docs/MISE-A-JOUR.md](docs/MISE-A-JOUR.md), [docs/APERCU-IMPRESSION.md](docs/APERCU-IMPRESSION.md), [docs/EDITEUR.md](docs/EDITEUR.md), [docs/MISE-EN-FORME.md](docs/MISE-EN-FORME.md), [docs/ARCHIVES.md](docs/ARCHIVES.md) et [docs/IMPORT.md](docs/IMPORT.md).
