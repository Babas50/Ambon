# Archives des anciens livrets

Statut : **codé** le 24/12/2026, après le « go » de Sébastien. Pas encore essayé sous Windows avec un vrai Word.

## Décisions

Décidé par Sébastien le 24/12/2026 :

- Le but est de **conserver** les anciens livrets Word et de les retrouver, pas de les réutiliser.
- Ils sont convertis en PDF allégé, rangés avec un titre et une date, et s'ouvrent d'un clic.
- Les Word d'origine restent où ils sont, intacts.

Choix faits au codage, modifiables :

- Les anciens `.doc` sont acceptés comme les `.docx`.
- Les PDF sont rangés **dans la base**, pas dans un dossier à part : « Sauvegarder tout » les emporte. Contrepartie : la base et ses copies d'avant mise à jour grossissent d'autant.
- Rien n'est deviné : sans date complète (jour, mois, année), l'archive reste « sans date ».

## Parcours

1. Écran d'accueil (Livrets), bouton **« Archives »** dans la colonne de gauche.
2. « Ajouter un dossier » (sous-dossiers compris), « Ajouter des fichiers », ou dossier déposé à la souris.
3. Ambon annonce ce qu'il va faire : documents à convertir, PDF rangés tels quels, fichiers ignorés. Rien ne commence avant « Ajouter ».
4. Les fichiers sont traités un par un. « Arrêter après ce fichier » garde ce qui est fait ; ajouter de nouveau le même dossier reprend la suite.
5. Bilan : ajoutés, déjà présents, sans date, dates à vérifier, échecs avec leur raison.

Dans la liste : recherche, filtre « Année : toutes », tri ; « Ouvrir », « Modifier » (titre et date), « Supprimer » (l'archive seulement, jamais le fichier d'origine).

## Règles

| Sujet | Règle |
|---|---|
| Titre | Nom du fichier, tirets bas remplacés par des espaces |
| Date | Dans le nom du fichier (« 25 décembre 2018 », « 2018-12-25 », « 25.12.2018 », « 25-12-18 »), sinon première date complète des 40 premières lignes (`.docx` et PDF) |
| « Date à vérifier » | Date lue dans le document, ou année à deux chiffres. Enregistrer « Modifier » lève la mention |
| Année du filtre | Celle de la date, sinon une année écrite dans le titre ou le nom du dossier |
| Doublon | Même contenu exact (SHA-256 du fichier d'origine). Deux livrets de même nom et de contenus différents sont gardés tous les deux |
| Même livret en Word et en PDF, même dossier et même nom | Seul le PDF est ajouté |
| Aucun convertisseur | Message qui renvoie au moteur d'Ambon (docs/CONVERTISSEUR.md), et ajout des PDF seuls possible |
| Limite | 200 Mo par fichier |

## Conversion

Code : `src/main/conversion.ts` (sans dépendance à Electron), `src/main/archives.ts` (base, ouverture), `src/renderer/ecrans/archives.ts` (interface), `src/renderer/donnees/dates.ts`.

- **Word d'abord**, s'il est installé : il rend ses propres documents plus fidèlement. Sinon, ou s'il échoue sur un fichier, **LibreOffice** : le moteur mis en place par Ambon (docs/CONVERTISSEUR.md), ou celui du poste.
- **Word** est piloté par PowerShell, sans fenêtre, alertes et macros désactivées, un seul Word pour tout le lot. PDF « taille minimale » (`wdExportOptimizeForOnScreen`), sans les marques de révision.
- **LibreOffice** : `soffice --headless`, avec un profil à part pour marcher même s'il est déjà ouvert. Images à 150 points par pouce, JPEG 75.
- Le logiciel ne reçoit qu'une **copie temporaire**, effacée ensuite. Un fichier qui ne répond pas en 3 minutes est abandonné.
- Seul le Word démarré par Ambon peut être fermé de force, jamais celui de l'utilisateur. Un document que l'utilisateur ouvrirait dedans pendant la conversion le garde ouvert.
- Un PDF ajouté directement n'est pas recompressé.

« Ouvrir » écrit une copie du PDF dans le dossier temporaire et la confie au lecteur habituel ; ces copies sont effacées au démarrage suivant. Des annotations faites dans le lecteur ne reviennent donc pas dans Ambon.

## Limites

- **Fidélité** : une police absente du poste est remplacée, et la mise en page peut bouger. LibreOffice peut décaler un livret fait dans Word. Comparer quelques PDF à leur Word d'origine.
- Un document protégé par un mot de passe n'est pas converti.

## Tests

- `npm run test:conversion` : LibreOffice, et sous Windows le script de Word avec un faux Word. Lancé par GitHub sous Windows à chaque pull request.
- `xvfb-run -a npm run test:archives` : vraie application sous Linux, dossier complet, dépôt à la souris, ouverture, sauvegarde.

**Reste à faire** : essai sous Windows avec un vrai Word, sur de vrais livrets.
