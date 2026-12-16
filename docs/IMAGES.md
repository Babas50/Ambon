# Fonds d'images d'Ambon

23 dessins vectoriels (SVG) dans `public/bibliotheque/images/`, décrits dans `manifest.json`.

| Catégorie | Images |
| --- | --- |
| Illustrations (14) | croix glorieuse, colombe, épi de blé, cierge, chrisme alpha oméga, poisson (ichthus), calice et hostie, grappe de raisin, étoile, couronne de l'Avent, livre ouvert, coquille et eau, alliances et croix, rameau d'olivier |
| Filigranes (6) | croix, chrisme, colombe, trois épis, rosace, poisson |
| Ornements (3) | séparateurs fleuron, épis, croix |

## Droits

- **Source** : création originale du projet Ambon. Chaque image est dessinée par le script `scripts/generer_images.py` (formes géométriques et courbes écrites à la main), sans copie d'une œuvre existante.
- **Auteur** : projet Ambon, dessin généré par programme avec l'aide de Claude (IA d'Anthropic).
- **Licence proposée** : CC0 1.0 (domaine public). Aucun crédit n'est obligatoire dans le livret. La paroisse peut choisir une autre licence : il suffit de modifier les constantes en tête du script et de le relancer.
- **Statut des droits** dans Ambon : libre.

Chaque entrée du manifeste porte : identifiant, titre, fichier, thèmes, usage, proportions, auteur, source, licence, lien de la licence, crédit obligatoire, statut des droits, date d'ajout.

## Régénérer

```bash
python3 scripts/generer_images.py
```

## Polices embarquées

EB Garamond (texte du livret) et UnifrakturCook (logo) : SIL Open Font License 1.1, fournies par les paquets @fontsource. Elles sont intégrées aux PDF.
