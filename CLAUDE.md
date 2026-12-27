# Ambon : règles pour Claude Code

Logiciel Windows 11 d'édition de livrets de messe. Démarrage et tests : README.md. Code : docs/ARCHITECTURE.md.

## Travailler avec Sébastien

- Ne pas coder sans un « go » explicite de Sébastien. Proposer d'abord, avec une maquette si l'écran change.
- Répondre en français, verdict d'abord, sans tiret cadratin.
- Reporter toute décision nouvelle, datée, dans le document de `docs/` concerné, et rappeler à Sébastien de la reporter dans le cahier des charges.
- Le cahier des charges et les maquettes sont hors du dépôt. Les demander si un point en dépend. Le cahier est à jour au 27/12/2026 : s'il contredit ensuite `docs/` ou ce fichier, le signaler et suivre la décision la plus récente.

## Décisions figées

Ne pas les rouvrir sans demande de Sébastien.

- Format : A4 paysage plié, 4 pages A5, extensible par feuilles de 4 pages après alerte et confirmation. Jamais de texte tronqué.
- Exports : PDF (impression, et allégé pour mail) et PNG. Pas d'export Word.
- Images placées par positions aimantées, ou seules entre deux blocs (27/12/2026).
- Import de textes, chants et notes depuis Word et PDF avec texte, un fichier par élément. Scans reportés à une seconde étape.
- Logiciel personnel : textes, chants, images et notes sont ceux de Sébastien. Aucune notion de droits, de licence, d'auteur, de source ou de cote, ni lien avec un catalogue ou un service extérieur de textes et de chants. Ne pas en réintroduire (décision du 27/12/2026).
- Logo : « Ambon » en gothique, symbole pupitre à côté du nom.

## Précautions

- Toujours définir `AMBON_BASE` vers un fichier d'essai, dans un dossier existant, avant `npm start` ou `npm run demo`. Sinon l'application ouvre la vraie base de Sébastien et peut la convertir.
- Travailler sur une branche et passer par une pull request.
- Ne pas créer d'étiquette `v*` ni publier de version sans demande : elle est proposée à tous les postes équipés.
- Le dépôt est public : n'y mettre ni livret réel, ni texte, chant, image ou note de Sébastien, ni donnée personnelle.
- Playwright n'est pas déclaré dans `package.json` : voir README.md avant de lancer un test.
