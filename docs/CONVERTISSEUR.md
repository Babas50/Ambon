# Convertir Word en PDF

Statut : **version d'essai** du 24/12/2026, pas encore dans `main`. À fusionner seulement après l'accord de Sébastien.

## Demande

Décidé par Sébastien le 24/12/2026 : un convertisseur Word vers PDF allégé, intégré à Ambon, sans recourir à un autre logiciel.

## Utilisation

1. Écran « Livrets », colonne de gauche, **« Convertir Word en PDF »**.
2. **« Convertir un dossier »** (sous-dossiers compris), « Convertir des fichiers », ou dossier déposé à la souris.
3. La première fois, Ambon propose de préparer son moteur : 376 Mo à télécharger, puis quelques minutes. Ensuite, tout se passe sans Internet.
4. Les PDF sont dans un nouveau dossier **« PDF allégés »**, à côté des originaux, avec un fichier `Bilan.txt`. Une nouvelle conversion crée « PDF allégés (2) » : rien n'est écrasé.

Deux qualités : « PDF allégés » (images à 150 points par pouce) et « Impression » (300, plus lourd).

## Ce qu'Ambon signale

| Remarque | Sens |
|---|---|
| « 2 pages dans Word, 3 dans le PDF » | La mise en page a bougé : à regarder en premier. Word inscrit ce nombre à chaque enregistrement ; d'autres logiciels peuvent l'omettre ou se tromper |
| « police absente de cet ordinateur » | Une autre police l'a remplacée. L'installer dans Windows, puis reconvertir |
| « modifications suivies encore visibles » | Les accepter ou les refuser dans le document, puis reconvertir |
| « ancien format » | Un `.doc` est converti, mais Ambon ne contrôle ni ses polices ni ses pages |
| Échec | Mot de passe, document abîmé, ou plus de 3 minutes sans réponse |

L'absence de remarque ne prouve pas que le PDF est identique au Word.

## Limites de fidélité

- Les documents simples, les colonnes, les tableaux et les images placées dans le texte passent bien dans les essais.
- Plus fragiles : zones de texte, images flottantes, WordArt, SmartArt, colonnes remplies à la ligne près. Un petit écart de largeur peut y pousser une ligne à la page suivante.
- Aucune comparaison avec un vrai Word n'a été faite : il n'y en a pas sur les machines d'essai.

## Moteur

- C'est LibreOffice 26.8.4 (licence libre MPL 2.0), pris chez son éditeur, The Document Foundation. Écrire un moteur de rendu Word propre à Ambon donnerait un résultat nettement moins fidèle.
- Code : `src/main/moteur.ts`. Le fichier est refusé si son empreinte SHA-256 n'est pas celle inscrite dans Ambon.
- `msiexec /a` le déplie dans `%LOCALAPPDATA%\Ambon moteur`. Rien n'est installé dans Windows : ni menu Démarrer, ni association de fichiers, ni droits d'administrateur.
- Il est téléchargé à la demande plutôt que mis dans l'installeur : chaque mise à jour d'Ambon pèserait sinon 376 Mo de plus.
- Il sert aussi aux Archives. Un Word installé reste préféré.
- Désinstaller Ambon le retire (`build/installer.nsh`).
- Changer de version : version, taille, empreinte et adresses dans `MOTEUR`. Ambon retire l'ancienne à la préparation suivante.

## Documents d'origine

Ils sont seulement lus. Le moteur reçoit une copie temporaire, effacée ensuite. Rien ne sort de l'ordinateur.

## Tests

- `xvfb-run -a npm run test:convertisseur` : vraie application sous Linux, documents fabriqués par `scripts/generer_fixtures_conversion.py`, originaux comparés avant et après, moteur avec un faux serveur.
- `npm run test:conversion` : sous Windows, vrai téléchargement et vraie mise en place du moteur. Lancé par GitHub à chaque pull request.
