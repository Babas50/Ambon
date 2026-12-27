# Fonds d'images d'Ambon

55 dessins vectoriels (SVG) dans `public/bibliotheque/images/`, décrits dans `manifest.json`.

| Catégorie | Images |
| --- | --- |
| Illustrations (37) | croix glorieuse, colombe, épi de blé, cierge, chrisme alpha oméga, poisson (ichthus), calice et hostie, grappe de raisin, étoile, couronne de l'Avent, livre ouvert, coquille et eau, alliances et croix, rameau d'olivier, agneau pascal, ancre, mains jointes, palme, flammes de l'Esprit, pains et poissons, ostensoir, lys, cloche, couronne d'épines, croix de Jérusalem, monogramme de Marie, Sacré-Cœur, église, barque, clés de saint Pierre, tables de la Loi, nœud de la Trinité, croix celtique, lampe à huile, crèche, soleil levant, encensoir |
| Filigranes (11) | croix, chrisme, colombe, trois épis, rosace, poisson, agneau pascal, ostensoir, flammes de l'Esprit, croix de Jérusalem, couronne d'épines |
| Ornements (7) | séparateurs fleuron, épis, croix, vagues, étoiles, vigne, colombe |

32 images ajoutées le 23/12/2026 à la demande de Sébastien, dans le même style (trait noir ; filigranes éclaircis à l'usage).

Dans la bibliothèque, le titre, les thèmes et l'usage d'une image du fonds se modifient. « Supprimer » la retire de la liste sans l'effacer : les livrets qui l'utilisent la gardent, et « Remettre les images supprimées » la ramène. Depuis le 24/12/2026, il en va de même d'une image importée utilisée par un livret ; une image importée que rien n'utilise est effacée.

Chaque image est dessinée par le script `scripts/generer_images.py`. Chaque entrée du manifeste porte : identifiant, titre, fichier, thèmes, usage, proportions, date d'ajout.

Depuis le 27/12/2026, les images n'ont plus de source, d'auteur, de licence ni de crédit, et rien ne s'imprime plus à ce titre dans le livret (décision de Sébastien : logiciel et images personnels). Ce qui avait été saisi sur des images importées reste dans la base, sans être lu ni affiché.

## Image seule entre deux blocs (décision de Sébastien du 27/12/2026)

- Une image glissée à la jointure de deux blocs (un trait doré montre la place) devient un bloc à part, sans titre ni texte, centré, à 30 % de la largeur. Il se déplace en le glissant ou par ↑ ↓. Rien ne se place au-dessus du premier bloc.
- Trois placements : « Image centrée », « Toute la largeur » (image panoramique, proportions gardées) et « Motif répété » (frise : hauteur réglable de 4 à 30 mm ; les copies sont agrandies d'un tiers au plus pour remplir la largeur, la hauteur obtenue peut donc différer un peu de la hauteur demandée).
- L'image n'est jamais coupée : si elle ne tient pas en bas de page, elle passe entière à la suivante. Le texte ne l'entoure pas.
- Dans la barre, largeur, hauteur et opacité sont des valeurs chiffrées (− et +, ou saisie), à la place des curseurs.

## Régénérer

```bash
python3 scripts/generer_images.py
```

## Polices embarquées

EB Garamond (texte du livret) et UnifrakturCook (logo) : SIL Open Font License 1.1, fournies par les paquets @fontsource. Elles sont intégrées aux PDF.
