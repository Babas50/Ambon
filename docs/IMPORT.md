# Import de textes et de chants depuis Word et PDF

Statut : **codé** le 23/12/2026, après le « go » de Sébastien. Pas encore essayé sous Windows ni sur de vrais fichiers de la paroisse. L'import AELF est retiré.

## Décisions

Décidé par Sébastien le 23/12/2026 :

- L'import AELF est abandonné.
- Les textes et chants s'importent depuis des fichiers Word et PDF.
- Sa bibliothèque personnelle est sous Word, avec **un fichier par chant ou par texte**.
- Première version : Word et PDF avec texte sélectionnable. La lecture des PDF scannés et des photos est reportée à une seconde étape.

- « Go » de codage pour l'ensemble : un fichier égale une fiche, import d'un dossier entier, nom du fichier comme titre, découpage sur les lignes vides avec « Couper ici » en repli, relecture avant enregistrement, doublons et fichiers illisibles signalés, droits choisis pour tout le lot.

Les exports ne changent pas : PDF et PNG, pas d'export Word.

## Formats

| Fichier | Première version | Comportement |
|---|---|---|
| Word `.docx` | Oui, format principal | Texte, gras, italique, souligné, retours à la ligne |
| PDF avec texte sélectionnable | Oui | Texte, retours à la ligne ; gras et italique si possible ; pas de souligné |
| PDF scanné | Non, seconde étape | Détecté et refusé avec un message |
| Photo ou scan JPEG | Non, même étape que les PDF scannés | Refusé avec un message ; l'import d'image reste disponible dans la bibliothèque d'images |
| Word ancien `.doc` | Non | « Ouvrez ce fichier dans Word, puis Enregistrer sous, format .docx » |
| `.docm`, `.rtf`, `.odt` | Non | Même message que `.doc` |

Un PDF mêlant pages de texte et pages scannées est importé pour ses pages de texte, avec la liste des pages ignorées. Il est classé « À vérifier ».

## Parcours

1. Dans la bibliothèque des chants ou des textes, bouton **« Importer Word ou PDF »**, avec deux choix : **Fichiers** (un ou plusieurs) ou **Dossier entier**. Le bouton « Importer » actuel (fichier `.json` d'Ambon) devient « Importer une bibliothèque Ambon ».
2. La bibliothèque de départ fixe la nature des fiches : des chants dans l'une, des textes dans l'autre. Ambon ne devine pas. Pour un dossier mélangé, chaque ligne de la liste permet de passer de « Chant » à « Texte ».
3. Dossier entier : sous-dossiers compris (case cochée par défaut), fichiers temporaires de Word (`~$...`) ignorés, autres formats comptés et listés. Le nom du sous-dossier peut devenir une étiquette (case décochée par défaut).
4. **Écran de vérification** : liste des fichiers à gauche, fiche à relire à droite. Rien n'est écrit dans la bibliothèque avant la validation.
5. « Importer les fiches cochées » enregistre les fiches, puis affiche un bilan : ajoutées, remplacées, ignorées, en échec.

## Un fichier, une fiche

C'est le cas principal. Chaque fichier produit une seule fiche, sans tentative de séparation automatique.

**Titre** : le nom du fichier sans extension par défaut, tirets bas remplacés par des espaces. Si la première ligne du document reprend ce nom (sans tenir compte des accents, des majuscules ni de la ponctuation), elle est retirée du contenu pour ne pas imprimer le titre deux fois. Si elle est différente, elle reste dans le contenu et un bouton « Utiliser la première ligne comme titre » la déplace.

**Fichier contenant plusieurs textes** (cas secondaire) : bouton **« Nouvelle fiche ici »** sur une carte. Cette carte et les suivantes forment une seconde fiche issue du même fichier. Pas de découpage automatique en plusieurs fiches : il serait source d'erreurs pour un cas que la bibliothèque actuelle n'a pas.

## Mise en forme

| Élément | Word | PDF |
|---|---|---|
| Gras, italique | Conservés | Déduits du nom de la police ; perdus si ce nom ne l'indique pas |
| Souligné | Conservé s'il est appliqué directement au texte ; perdu s'il vient d'un style Word | Perdu : dans un PDF, c'est un trait dessiné, sans lien avec le texte |
| Retours à la ligne et lignes vides | Conservés | Reconstruits d'après la position des lignes |
| Espaces insécables | Conservés | Conservés s'ils existent dans le fichier |
| Couplets numérotés automatiquement par Word | Numéro réécrit en texte (« 1. ») | Déjà du texte |
| Police, taille, couleur, alignement | Ignorés : la mise en page est celle d'Ambon | Ignorés |
| Images, partitions, tableaux, en-têtes, pieds de page, notes | Images signalées et non importées ; tableaux lus ligne par ligne et classés « À vérifier » ; le reste ignoré | Images signalées ; lignes répétées en haut ou en bas de page proposées au retrait |

Titres et textes mis en gras ou en italique par un style de paragraphe Word : la mise en forme est perdue. Seuls le gras et l'italique appliqués directement, et les styles « Élevé » et « Accentuation », sont repris.

**Dans les fiches** : la version mise en forme (`riche`) est gardée à côté du texte brut (`refrain`, `couplets`, `contenu`), seulement si elle apporte quelque chose. Le texte brut reste la référence pour la recherche et les doublons ; si les deux ne correspondent plus, la mise en forme est ignorée. Les fiches existantes s'ouvrent sans conversion. Le formulaire des fiches utilise la même barre et les mêmes cartes que l'éditeur de livret, avec « Annuler » et « Rétablir ». L'insertion dans un livret reprend la mise en forme, et « Rétablir l'original » la ramène.

## Découpage en cartes

Même présentation que dans l'éditeur : une carte par couplet ou par paragraphe.

1. **Le document contient des lignes vides** : chaque ligne vide sépare deux cartes. Plusieurs lignes vides de suite comptent pour une. C'est le cas le plus fiable.
2. **Chant sans ligne vide** : une ligne qui commence par un numéro (« 1. », « 2) », « 3 - ») ou par une marque de refrain (« R/ », « R. », « Ref. », « Refrain ») ouvre une nouvelle carte. Ces repères servent aussi à l'intérieur d'un groupe de lignes sans ligne vide ; la fiche passe alors « À vérifier ». Sans repère, si des paragraphes Word contiennent des retours simples (Maj+Entrée), chaque paragraphe devient une carte.
3. **Texte Word sans ligne vide** : chaque paragraphe Word devient une carte.
4. **Aucun repère** : une seule carte, classée « À vérifier ».

Corrections à la main, toutes annulables : **« Couper ici »** à l'endroit du curseur, **« Fusionner avec la carte précédente »**, monter, descendre, supprimer.

**Chants** :

- La carte marquée comme refrain devient le refrain. Sans marque, Ambon n'en choisit pas : bouton « C'est le refrain » sur chaque carte.
- Un refrain répété à l'identique après chaque couplet n'est gardé qu'une fois. Un refrain différent reste une carte, avec sa marque « R/ » et sans numéro, et la fiche passe « À vérifier ».
- Les marques « R/ » et les numéros sont retirés des cartes : Ambon les réécrit à l'insertion dans un livret. Un numéro qui ne correspond pas à la place du couplet est gardé, et la fiche passe « À vérifier ».
- **Limite actuelle** : une fiche de chant a un seul refrain, toujours placé en tête. Un chant qui commence par un couplet, ou qui a un pont ou une coda, perd son ordre d'origine. Ces parties sont importées comme des couplets et la fiche passe « À vérifier ».

**PDF** : une fin de ligne n'y est pas forcément voulue par l'auteur. Pour un chant, les lignes sont gardées. Pour un texte, les lignes d'un même paragraphe sont recollées et les mots coupés par un tiret en fin de ligne sont recollés ; la fiche passe « À vérifier » et liste ces mots. Une case « Garder les retours à la ligne » inverse ce choix par fiche. Un changement de page sépare deux cartes d'un chant, avec « À vérifier » si rien ne le confirme. Deux colonnes sont lues l'une après l'autre et la fiche passe « À vérifier ».

## Écran de vérification

**Liste des fichiers**, avec un état par ligne :

| État | Signification | Coché par défaut |
|---|---|---|
| Prêt | Lu et découpé sans doute particulier | Oui |
| À vérifier | Découpage, colonnes, tableau, image ou refrain à contrôler ; la raison est affichée | Non, coché après relecture |
| Doublon | Une fiche semblable existe déjà | Non |
| Échec | Fichier illisible ; la raison est affichée | Impossible à cocher |

**Fiche à relire** : titre, cartes modifiables, aperçu avec la mise en forme d'Ambon, et champs de la fiche (auteurs, cote, moment, temps liturgique pour un chant ; type, référence biblique, année, temps liturgique pour un texte). Seul le titre est obligatoire. Bouton « Ouvrir le fichier d'origine » pour comparer dans Word ou dans le lecteur PDF (dans l'application seulement).

Fermer l'écran avant la validation demande confirmation : les corrections non validées sont perdues.

## Droits

- Statut des droits et source se choisissent une fois pour tout le lot, puis se corrigent fiche par fiche.
- Statut par défaut : **« En attente »**, comme pour toute nouvelle fiche. L'alerte habituelle avant export s'applique.
- Pour un chant sans auteurs ni cote, l'alerte existante s'applique également. L'import ne bloque pas.
- Une source qui contient « © » reste imprimée en dernière page du livret, comme aujourd'hui.

## Doublons

Comparaison avec la bibliothèque et à l'intérieur du lot : même titre, sans tenir compte des accents ni des majuscules, ou même contenu. Pour chaque doublon : **Ignorer** (par défaut), **Enregistrer comme variante**, **Remplacer la fiche**. Un remplacement garde les favoris, les étiquettes et l'historique d'utilisation du chant, ainsi que les champs laissés vides à l'import (auteurs, cote, moment...). Le statut des droits devient celui choisi à l'import. Un doublon à l'intérieur du lot peut être ignoré ou enregistré comme variante.

## Erreurs

Un fichier en échec n'arrête jamais le lot.

| Cas | Message |
|---|---|
| PDF scanné (aucun texte, ou presque, sur toutes les pages) | « Ce PDF est une image : son texte ne peut pas être lu. » |
| PDF ou document Word protégé par un mot de passe | « Fichier protégé : retirez le mot de passe, puis recommencez. » |
| Fichier abîmé ou mal nommé | « Fichier illisible : il est abîmé ou n'est pas un vrai fichier Word ou PDF. » |
| Texte de PDF incohérent (police sans correspondance des caractères) | « Texte illisible dans ce PDF. Essayez de partir du fichier Word d'origine. » |
| Document vide, ou contenant seulement des images | « Aucun texte trouvé dans ce fichier. » |
| Fichier de plus de 50 Mo | « Fichier trop volumineux. » |
| Fichier en ligne non téléchargé (OneDrive) ou ouvert et verrouillé | « Fichier inaccessible : fermez-le ou téléchargez-le, puis recommencez. » |
| Écriture dans la base impossible | Aucune fiche du lot n'est ajoutée ; l'écran de vérification reste ouvert |

## Fichier d'origine

Les fichiers d'origine ne sont jamais modifiés, déplacés ni supprimés. Ambon garde dans la fiche leur nom et la date d'import, pas une copie : la base et ses sauvegardes restent légères. Contrepartie : si le fichier d'origine disparaît, Ambon ne peut pas le rendre.

## PDF scannés et photos : seconde étape

Décision de Sébastien le 23/12/2026 : ils ne sont pas traités dans la première version. Le cahier des charges prévoit la reconnaissance de caractères (OCR) avec relecture ; elle est reportée, pas supprimée.

| | Reporter (retenu) | Dès la première version |
|---|---|---|
| Pour | Première version plus simple ; la bibliothèque est sous Word | Les scans et photos sont utilisables tout de suite |
| Contre | Les scans restent à retaper ou à convertir ailleurs | Relecture complète de chaque texte ; accents, numéros et retours à la ligne peu sûrs ; gras et italique perdus ; installeur plus lourd |

Lancer cette seconde étape demande d'abord un essai sur quelques scans réels : leur qualité détermine le résultat.

## Technique

- **Word** : `mammoth` (1.13.1, licence BSD-2). **PDF** : `pdfjs-dist` (6.5.438, licence Apache-2.0). Lecture entièrement sur le poste, sans connexion.
- Essai du 23/12/2026 sur un document Word et un PDF fabriqués pour l'occasion :
  - par défaut, `mammoth` **supprime les lignes vides et le souligné**. Il faut les options `ignoreEmptyParagraphs: false` et `styleMap: ['u => u']`, sinon le découpage en cartes ne fonctionne pas ;
  - les numéros automatiques de Word arrivent sous forme de liste, sans leur numéro : Ambon doit le réécrire ;
  - `pdf.js` ne donne le nom de la police (« ...-Bold », « ...-Italic ») qu'avec `fontExtraProperties: true`, et ne signale pas le souligné.
- **Sécurité** : `mammoth` ne nettoie pas le contenu des documents. Son résultat n'est jamais affiché tel quel : il est converti vers le format d'Ambon, qui n'accepte que texte, gras, italique, souligné et retours à la ligne. Liens et macros sont écartés.
- `mammoth` est lu par sa structure interne (`transformDocument`), sans passer par son HTML : aucun code du document ne peut arriver à l'écran.
- `pdf.js` travaille dans un fil séparé (`worker`), sans accès au réseau : la CSP n'autorise plus aucun site.
- L'enregistrement du lot se fait en une seule transaction (`enregistrerLot`, `bdd.ts`).
- Les deux bibliothèques sont intégrées à l'interface à la compilation (`devDependencies`) : l'installeur n'embarque pas leurs dossiers complets.
- Code : `src/renderer/import/` (lecture et découpage), `ecrans/import.ts` (choix des fichiers et écran de vérification), `ecrans/cartes-fiche.ts`, `texte/fiche.ts`.
- **OCR** (seconde étape) : `tesseract.js` fonctionne hors ligne avec un fichier de langue français, mais ne lit pas les PDF. Il faut d'abord convertir chaque page en image avec `pdf.js`.

## Retrait de l'import AELF

Fait le 23/12/2026 : bouton, écran, conversion, accès réseau, autorisation `https://api.aelf.org`, tests et fiche d'essai sont retirés. La version 0.5.0 le contient encore.

Gardé : les fiches déjà importées, et l'impression en dernière page des sources qui contiennent « © ». Des textes de la bibliothèque personnelle peuvent aussi porter une mention AELF.

## Tests

`npm run test:import` (captures dans `test-output/import/`), et l'import dans la vraie application avec `npm run test:electron`. Fichiers d'essai fabriqués par `scripts/generer_fixtures_import.py`, sans texte liturgique réel : lignes vides, retours simples, numérotation automatique, styles, insécables, image, tableau, colonnes, scan, PDF protégé, fichiers abîmés, dossier avec sous-dossiers, document contenant du code, échec d'écriture.

**Reste à faire** : essai sous Windows, sur une dizaine de vrais fichiers de Sébastien. Ils restent hors du dépôt, car celui-ci est public. Non essayés : document Word protégé par un mot de passe, PDF à police incohérente, fichier OneDrive non téléchargé.

## Suite

Scans et photos : seconde étape, après essai sur des exemples réels.
