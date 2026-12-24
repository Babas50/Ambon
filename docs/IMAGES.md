# Fonds d'images d'Ambon

55 dessins vectoriels (SVG) dans `public/bibliotheque/images/`, décrits dans `manifest.json`.

| Catégorie | Images |
| --- | --- |
| Illustrations (37) | croix glorieuse, colombe, épi de blé, cierge, chrisme alpha oméga, poisson (ichthus), calice et hostie, grappe de raisin, étoile, couronne de l'Avent, livre ouvert, coquille et eau, alliances et croix, rameau d'olivier, agneau pascal, ancre, mains jointes, palme, flammes de l'Esprit, pains et poissons, ostensoir, lys, cloche, couronne d'épines, croix de Jérusalem, monogramme de Marie, Sacré-Cœur, église, barque, clés de saint Pierre, tables de la Loi, nœud de la Trinité, croix celtique, lampe à huile, crèche, soleil levant, encensoir |
| Filigranes (11) | croix, chrisme, colombe, trois épis, rosace, poisson, agneau pascal, ostensoir, flammes de l'Esprit, croix de Jérusalem, couronne d'épines |
| Ornements (7) | séparateurs fleuron, épis, croix, vagues, étoiles, vigne, colombe |

32 images ajoutées le 23/12/2026 à la demande de Sébastien, dans le même style (trait noir ; filigranes éclaircis à l'usage).

Dans la bibliothèque, le titre, les thèmes et l'usage d'une image du fonds se modifient. « Supprimer » la retire de la liste sans l'effacer : les livrets qui l'utilisent la gardent, et « Remettre les images supprimées » la ramène. Depuis le 24/12/2026, il en va de même d'une image importée utilisée par un livret ; une image importée que rien n'utilise est effacée.

## Droits

- **Source** : création originale du projet Ambon. Chaque image est dessinée par le script `scripts/generer_images.py` (formes géométriques et courbes écrites à la main), sans copie d'une œuvre existante.
- **Auteur** : projet Ambon, dessin généré par programme avec l'aide de Claude (IA d'Anthropic).
- **Licence proposée** : CC0 1.0 (domaine public). Aucun crédit n'est obligatoire dans le livret. La paroisse peut choisir une autre licence : il suffit de modifier les constantes en tête du script et de le relancer.

Chaque entrée du manifeste porte : identifiant, titre, fichier, thèmes, usage, proportions, auteur, source, licence, lien de la licence, crédit obligatoire, date d'ajout.

## Régénérer

```bash
python3 scripts/generer_images.py
```

## Polices embarquées

EB Garamond (texte du livret) et UnifrakturCook (logo) : SIL Open Font License 1.1, fournies par les paquets @fontsource. Elles sont intégrées aux PDF.
