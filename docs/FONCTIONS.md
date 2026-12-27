# Fonctions d'Ambon

État à la version 0.12.0, avec en plus le retrait des crédits d'images et les images entre deux blocs, qui paraîtront dans la version suivante. Une feuille A4 paysage pliée en deux (4 pages A5), extensible par feuilles de 4 pages après alerte et confirmation.

**Bibliothèques** (base SQLite locale, un seul fichier) :

- Livrets : catégories modifiables, modèles, brouillons et livrets terminés, création à partir d'un modèle ou d'un livret existant sans modifier l'original, recherche par titre, date, paroisse ou chant utilisé, import et export de fichiers .ambon ;
- Chants : paroles (refrain et couplets), moment de la messe, temps liturgique, historique d'utilisation pour éviter les répétitions ;
- Textes : lectures, psaumes, prières, référence biblique, année A, B ou C, temps liturgique ;
- Notes : notes personnelles et extraits, même éditeur que les textes, type, étiquettes, date de création, à insérer dans un livret comme compléments ;
- Import de chants, de textes et de notes depuis Word (.docx) et PDF avec texte : un fichier par fiche ou dossier entier, gras, italique, souligné et retours à la ligne repris, écran de vérification avant enregistrement, doublons et fichiers illisibles signalés ;
- Images : fonds Ambon et images importées, modifiables et supprimables (une image du fonds supprimée peut être remise), filtres par thème, usage, orientation ;
- Archives : anciens livrets Word convertis en PDF allégés par Word ou LibreOffice, ou PDF ajoutés directement, classés par date, voir [docs/ARCHIVES.md](ARCHIVES.md) ;
- Convertir Word en PDF : un dossier de documents Word donne des PDF allégés à côté des originaux, sans logiciel à installer, voir [docs/CONVERTISSEUR.md](CONVERTISSEUR.md) ;
- Paroisse : une seule, avec ses communes et son logo, repris dans les nouveaux livrets ; les livrets déjà faits gardent l'ancien nom et l'ancien logo ;
- partout : recherche sans accents ni majuscules, filtres combinables, favoris, étiquettes, tris, fiche modifiable d'un clic sur sa ligne, cases à cocher pour supprimer plusieurs fiches (annulable), enregistrement en variante ou en remplacement, « Sauvegarder la bibliothèque » et « Importer une sauvegarde » avec détection des doublons ;
- « Sauvegarder tout » : copie de toutes les bibliothèques en un clic.

**Éditeur** :

- blocs titre, texte et chant, sur 1 ou 2 colonnes équilibrées automatiquement ;
- écriture directement dans la page imprimée, zoom jusqu'à 200 %, barre unique, volet repliable (plan, chants, textes, notes, images) ; ancien éditeur accessible pendant une version ;
- mise en forme propre à chaque livret, couplets déplacés ou retirés depuis la marge et récupérables, retour à l'original ;
- images glissées et aimantées : en haut, au milieu ou en bas, à gauche, au centre ou à droite, plus au-dessus, en dessous et filigrane à opacité réglable ;
- image seule entre deux blocs : centrée, sur toute la largeur ou en motif répété ; largeur, hauteur et opacité réglées par valeurs chiffrées ;
- pagination A5 sans jamais rien tronquer : chants coupés en strophes entières avec rappel du refrain, lectures coupées entre deux lignes sans veuve ni orpheline, alerte quand il faut tourner la page pendant un chant ;
- aperçu avant impression : livret plié, feuilles à imprimer, version mail, identique aux exports ;
- mise en page automatique (espaces, puis images, puis texte jusqu'à 9 pt, avertissement sous 10 pt), pistes mesurées pour gagner de la place (« Chercher de la place »), ajout d'une feuille après confirmation, retrait proposé quand elle devient inutile ;
- exports PDF d'impression imposé (recto 4 et 1, verso 2 et 3), PDF léger pour mail, PNG à 300 points par pouce ;
- alertes avant export ;
- « Page suivante » pour qu'un texte ou un chant commence toujours en haut d'une page ;
- fonds de 55 images originales (illustrations, filigranes, ornements) ;
- import d'images personnelles (logo de la paroisse, photos) ; le logo se place en haut à gauche de la première page, à côté du titre ; alerte si une image est trop petite pour l'impression.

Aucun texte liturgique ni chant n'est fourni. Le livret de démonstration (`?demo=1`) ne contient qu'un texte de remplissage neutre.

**Mise à jour** : Ambon vérifie une fois par jour (ou sur demande, bouton « ? ») s'il existe une version plus récente sur GitHub, propose une sauvegarde complète, la télécharge, contrôle son empreinte, puis demande de redémarrer pour terminer. Voir [docs/MISE-A-JOUR.md](MISE-A-JOUR.md).

Import Word et PDF : voir [docs/IMPORT.md](IMPORT.md).
