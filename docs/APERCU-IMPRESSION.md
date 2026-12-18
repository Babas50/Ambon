# Aperçu avant impression, textes sur deux pages, optimisation des vides

Statut : **codée** (« go » de Sébastien le 18/12/2026 pour les recommandations A à F). Code : `layout/pagination.ts` (coupures, mise en page automatique, remplissage), `layout/optimisation.ts` (pistes pour gagner de la place), `ecrans/apercu.ts` (aperçu), `ecrans/editeur.ts` (bouton, bandeau, fenêtres). Test : `npm run test:proto`.

Écarts entre la proposition et le code, détaillés plus bas sous « Ce qui a été codé » : la préférence pour les doubles pages se limite à une alerte, la coupure entre deux lignes ne s'applique qu'aux textes en une colonne, l'encart n'est plus proposé.

## Besoin

Dans l'éditeur, voir le livret tel qu'il sera imprimé et plié avant d'exporter. Un texte ou un chant peut s'étendre sur deux pages. Les espaces vides sont réduits pour tenir sur 4 pages (une feuille A4 paysage pliée) ; au-delà, une feuille de 4 pages s'ajoute seulement après alerte et confirmation.

## Ce qui existait avant (version 0.3)

Une partie de la demande était déjà en place. La proposition part de là au lieu de tout refaire.

| Fonction | État actuel | Fichier |
|---|---|---|
| Pagination en direct | Chaque modification repagine ; les pages A5 s'affichent l'une sous l'autre avec une jauge de remplissage | `layout/pagination.ts`, `ecrans/editeur.ts` |
| Texte ou chant sur deux pages | Oui : un bloc se coupe **entre deux paragraphes** (une strophe n'est jamais coupée), titre répété « (suite) » | `layout/pagination.ts`, `layout/rendu.ts` |
| Mise en page automatique | Espacement 100 à 40 %, puis images 100 à 60 %, puis texte 11 à 9 pt, uniformément | `layout/pagination.ts` |
| Dépassement | Pages en trop affichées, export bloqué, puis feuille (+4 pages) ou encart (+2 pages) après confirmation | `ecrans/editeur.ts` |
| Exports | PDF imposé (recto 4 et 1, verso 2 et 3), PDF léger dans l'ordre de lecture, PNG ; même pagination que l'écran | `export/sortie.ts`, `export/imposition.ts` |

Ce qui manquait :

1. **Pas de vue « livret plié »** : l'éditeur montre des pages isolées. On ne voit ni les doubles pages (2 et 3 face à face), ni les feuilles recto verso telles qu'elles sortent de l'imprimante.
2. **Les vides viennent surtout de la règle « jamais au milieu d'un paragraphe »** : un long paragraphe de lecture qui ne tient pas part entier à la page suivante et laisse un trou en bas de page. La mise en page automatique compense en réduisant tout le livret, au lieu de traiter ce trou.
3. **La coupure ne tient pas compte du pliage** : couper un chant entre la page 1 et la page 2 oblige l'assemblée à tourner la page en chantant ; entre la page 2 et la page 3, tout reste sous les yeux.
4. **Aucune suggestion** pour gagner de la place autrement qu'en rapetissant tout (passer un chant en deux colonnes, réduire une image précise, etc.).

## Proposition

### 1. Aperçu avant impression

**Accès** : bouton « Aperçu avant impression » dans l'en-tête de l'éditeur, à côté d'« Exporter ». L'aperçu remplace la zone centrale ; un bouton « Retour à l'édition » revient à l'état précédent. Pas d'écran séparé : on garde le livret ouvert, l'historique Annuler et Rétablir, et les panneaux.

**Rendu** : pages construites en mode impression (`paginer(..., impression = true)` puis `construireToutesLesPages`), exactement comme `preparerImpression`. Pas de poignées, pas de cadres de sélection, pas de jauges sur les pages.

**Trois vues**, choisies par onglets en haut de l'aperçu :

| Vue | Ce qu'on voit | Correspond à |
|---|---|---|
| **Livret** (par défaut) | Page 1 seule à droite, puis doubles pages 2 et 3, 4 et 5..., dernière page seule à gauche, comme le livret plié qu'on feuillette | ce que lit l'assemblée |
| **Feuilles à imprimer** | Chaque face A4 paysage : « Feuille 1, recto : pages 4 et 1 », « Feuille 1, verso : pages 2 et 3 », avec la consigne « recto verso, retournement sur le bord court » | PDF d'impression, via `imposer()` |
| **Mail** | Pages A5 une par une, dans l'ordre de lecture | PDF léger et PNG |

**Repères** :

- Ligne de pli en pointillés au milieu de chaque feuille et de chaque double page, **à l'écran seulement**. Pas imprimée : sur papier, elle se verrait si le pli n'est pas parfait.
- Pas de traits de coupe : une feuille A4 pliée n'a ni fond perdu ni massicot. Exception : l'encart A5 (deux exemplaires sur une feuille A4), qui reçoit un repère de coupe au milieu, imprimé, si l'encart est conservé (voir choix C).
- Marges d'impression : contour discret à 11 mm (marge actuelle) pour rappeler la zone que les imprimantes de bureau ne savent pas toujours imprimer.
- Pages en trop (au-delà du nombre de pages du livret) : grisées, barrées « Ne sera pas imprimée ».

**Zoom** : « Ajuster à la fenêtre » par défaut, 100 %, et touches Ctrl + molette.

**Pagination en direct** : l'aperçu se recalcule à chaque modification, avec le même délai que l'éditeur. Il est en lecture seule ; un clic sur un bloc revient à l'édition avec ce bloc sélectionné.

**Bandeau de l'aperçu** : nombre de pages et de feuilles A4 par exemplaire, remplissage de chaque page, alertes déjà calculées par `controlerAvantExport` (droits en attente, auteurs ou cote manquants, images trop petites, débordement), et les boutons d'export.

### 2. Textes et chants sur deux pages : règles de coupure

Règles appliquées par la pagination, dans cet ordre de priorité :

1. **Chant : strophes entières.** Un couplet ou un refrain n'est jamais coupé (règle actuelle conservée).
2. **Chant : au moins deux strophes de chaque côté** de la coupure quand le chant en compte quatre ou plus. Sinon, le chant entier passe à la page suivante. Évite un couplet isolé en haut de page.
3. **Refrain rappelé sur la suite** : le refrain d'un chant est le paragraphe qui commence par « R/ » (format produit à l'insertion depuis la bibliothèque, `ecrans/choix.ts`). Sur la partie après la coupure, Ambon ajoute en tête « R/ » suivi de la première ligne du refrain, en italique. Forme exacte à trancher (choix B).
4. **Lecture et prière : coupure possible à l'intérieur d'un paragraphe, entre deux lignes**, avec au moins 2 lignes en bas de la page et 2 lignes en haut de la suivante (ni veuve ni orpheline). C'est le principal gisement de place. Change la règle actuelle (choix A).
5. **Titre jamais seul en bas de page** : un titre suit toujours au moins deux lignes de son texte (aujourd'hui : son premier paragraphe).
6. **Préférence pour les doubles pages** : quand deux coupures sont possibles, Ambon préfère celle qui tombe entre deux pages face à face (2 et 3, 4 et 5...) plutôt que celle qui oblige à tourner la page. Pour un chant, si la seule coupure possible oblige à tourner la page, l'aperçu le signale (« Chant d'entrée : il faut tourner la page pendant le chant ») sans rien déplacer.
7. Deux colonnes : chaque morceau est équilibré séparément sur sa page (comportement actuel).
8. Paragraphe plus haut qu'une page : placé quand même et signalé (comportement actuel).

### 3. Optimisation des espaces vides

Principe : **rien ne bouge dans l'ordre du livret sans accord**. L'ordre d'une messe est liturgique ; Ambon ne sait pas quels blocs peuvent être déplacés.

**Étape 1, automatique (sans changement visible du contenu)** : les règles de coupure ci-dessus. Les trous dus aux paragraphes non coupés disparaissent en grande partie, avant toute réduction.

**Étape 2, automatique, déclenchée par « Mise en page automatique »** (comportement actuel, affiné) :

- ordre conservé : espacement, puis images, puis taille du texte ;
- pas plus fins (5 % pour l'espacement et les images, 0,25 pt pour le texte) et recherche par dichotomie : on garde **les réglages les plus confortables qui tiennent**, pas seulement les premiers qui tiennent ;
- réglages toujours uniformes sur tout le livret (un même texte à 11 pt page 1 et 9 pt page 3 se remarque) ;
- limite basse du texte : 9 pt actuellement, « à confirmer » dans `model.ts` (choix D).

**Étape 3, suggestions, jamais appliquées sans clic** : bouton « Chercher de la place » dans le bandeau quand le contenu dépasse ou qu'une page a plus de 25 % de vide. Ambon essaie chaque piste sur une copie du livret, repagine, et affiche les pistes utiles triées par gain mesuré :

| Piste | Exemple d'affichage |
|---|---|
| Passer un chant à vers courts en deux colonnes | « Chant d'envoi en 2 colonnes : gain 38 mm » |
| Réduire une image précise | « Colombe à 60 % : gain 12 mm » |
| Passer une image en filigrane | « Croix glorieuse en filigrane : gain 30 mm » |
| Échanger deux blocs **marqués « ordre libre »** | « Échanger Annonces et Prière finale : le livret tient sur 4 pages » |

Chaque piste a un bouton « Appliquer » ; elle passe par l'historique (Annuler la défait). Le marquage « ordre libre » est une case à cocher par bloc, décochée par défaut : sans case cochée, aucun réordonnancement n'est proposé (choix E).

**Étape 4, remplissage harmonieux (option)** : quand tout tient avec de la marge, l'espace restant d'une page peut être réparti entre ses blocs (espacement jusqu'à 150 %) au lieu de rester en bas. Sauf la dernière page, qui garde les crédits en pied. Désactivé par défaut (choix F).

### 4. Dépassement de 4 pages

1. Pages en trop visibles dans l'aperçu (grisées) et bandeau rouge, comme aujourd'hui.
2. Bouton « Mise en page automatique » (étape 2). Si cela suffit : réglages appliqués, annulables.
3. Sinon, fenêtre « Le contenu dépasse 4 pages » qui propose, dans cet ordre :
   - les suggestions de l'étape 3 qui suffisent à tenir, s'il y en a ;
   - « Ajouter une feuille A4 : le livret passe à 8 pages (2 feuilles par exemplaire) » ;
   - l'encart A5 (+2 pages) si le choix C le conserve.
4. Rien n'est ajouté sans clic sur « Confirmer ». Après ajout, les réglages sont recalculés vers le plus confortable (comportement actuel), et l'aperçu montre les nouvelles feuilles.
5. Inversement, si une feuille ajoutée devient inutile (contenu supprimé), le bandeau le signale : « Le contenu tient de nouveau sur 4 pages : retirer la deuxième feuille ? ». Jamais automatique.

### 5. Cohérence avec les exports

- L'aperçu et les trois exports appellent la même fonction de pagination en mode impression, avec les mêmes réglages : mêmes coupures, même numérotation, mêmes crédits en dernière page.
- PDF léger : seules les images matricielles sont recompressées (150 points par pouce) ; leur taille affichée ne change pas, donc la mise en page est identique. La vue « Mail » de l'aperçu montre les images non recompressées ; la différence de netteté n'est pas visible à l'écran.
- PDF d'impression : la vue « Feuilles à imprimer » utilise `imposer()` ; la ligne de pli et les contours de marges sont des éléments d'écran, absents du DOM d'impression.
- Test prévu (dans `scripts/test-prototype.mjs`) : pour le livret de démonstration et un livret qui déborde, comparer la liste des coupures (bloc, paragraphe, ligne) de l'aperçu et du DOM d'export ; vérifier que les règles de veuves et orphelines sont respectées et qu'aucune page en trop n'est exportée.

## Décisions du 18/12/2026

Sébastien a retenu les recommandations : A oui ; B « R/ » et la première ligne ; C encart retiré ; D 9 pt avec avertissement sous 10 pt ; E échanges seulement entre blocs cochés « ordre libre », case décochée par défaut ; F remplissage harmonieux désactivé par défaut. Ces décisions sont à reporter dans le cahier des charges.

Tableau d'origine, pour mémoire :

| | Question | Recommandation | Contrepartie |
|---|---|---|---|
| A | Couper une lecture **au milieu d'un paragraphe**, entre deux lignes (2 lignes minimum de chaque côté) ? | Oui | Une phrase d'Évangile peut être lue à cheval sur deux pages. C'est l'usage des missels ; c'est le levier principal contre les vides. |
| B | Rappel du refrain après une coupure de chant | « R/ » + première ligne | Refrain complet : plus pratique pour chanter, mais coûte 3 à 6 lignes, contraire à l'objectif. Aucun rappel : gain maximal, moins pratique. |
| C | Garder l'**encart A5** (+2 pages) ? Les consignes du projet ne parlent que de feuilles de 4 pages. | À vous de dire ; si personne ne l'utilise, le retirer simplifie l'impression (pas de coupe) | L'encart évite une feuille entière quand il manque peu de place. |
| D | Taille minimale du texte | 9 pt avec avertissement sous 10 pt (« lisibilité réduite pour les personnes âgées ») | 10 pt minimum : plus lisible, mais plus souvent une feuille de plus. |
| E | Réordonnancement proposé seulement pour les blocs cochés « ordre libre » | Oui | Sans cette case, Ambon ne peut pas savoir ce qui est déplaçable dans une messe. |
| F | Remplissage harmonieux des pages (étape 4) | Désactivé par défaut, case dans les réglages | Activé : pages plus « pleines », mais espacements variables d'une page à l'autre. |

## Risques

- **Temps de calcul** : la mise en page automatique prend environ 2 s sur un livret chargé (voir ARCHITECTURE.md). La coupure entre lignes et la recherche de suggestions multiplient les mesures. Parade : cache des mesures par bloc et réglages, suggestions calculées seulement sur clic, pas en continu.
- **Coupure entre lignes en deux colonnes** : il faut couper puis rééquilibrer les colonnes ; mesure plus délicate qu'en une colonne. Si c'est instable, première version limitée aux blocs d'une colonne.
- **Césure des mots** : dépend des dictionnaires de Chromium (point de vigilance existant). Une coupure de page en fin de ligne césurée (« rem- / plissage » sur deux pages) doit être évitée : la ligne précédant la coupure ne doit pas finir par un tiret de césure.
- **Changement de comportement** : avec le choix A, des livrets déjà enregistrés peuvent se paginer autrement à la réouverture. Les réglages enregistrés restent valables ; seules les coupures changent.
- **Cahier des charges** : il n'est pas dans le dépôt. Les décisions prises ici devront y être reportées par Sébastien, ou le cahier ajouté au dépôt pour qu'elles le soient au fil de l'eau.

## Ce qui a été codé

- **Aperçu** : bouton « Aperçu avant impression » (devient « Retour à l'édition ») ; onglets « Livret plié », « Feuilles à imprimer », « Mail » ; zoom « Ajuster à la fenêtre », 50, 75, 100 % et Ctrl + molette ; ligne de pli et contour des marges à l'écran seulement ; pages en trop grisées « Ne sera pas imprimée » ; alertes d'export en tête ; clic sur un bloc : retour à l'édition, bloc sélectionné. Les panneaux latéraux sont masqués pendant l'aperçu.
- **Coupures** : règles 1 à 5, 7 et 8 comme décrites. Coupure entre deux lignes **pour les textes en une colonne seulement** ; en deux colonnes, la coupure reste entre paragraphes (risque signalé plus bas). Un chant de moins de 4 strophes ne se coupe pas, sauf s'il ne tient pas sur une page entière.
- **Doubles pages (règle 6)** : seule l'alerte est codée (« il faut tourner la page pendant le chant », dans le bandeau). Ambon ne déplace rien pour l'éviter : cela recréerait des vides, contraire à l'objectif.
- **Mise en page automatique** : pas de 5 % et 0,25 pt, dichotomie ; plus rapide qu'avant (environ 1,2 s au lieu de 1,9 s sur le livret de test). Avertissement dans le bandeau sous 10 pt.
- **Chercher de la place** : bouton du bandeau quand le contenu dépasse ou qu'une page autre que la dernière est vide à plus de 25 %. Pistes : chant en 2 colonnes, image réduite à 60 % de sa taille, image en filigrane, échange de deux blocs « ordre libre ». Gain affiché en millimètres. Case « Ordre libre » dans le panneau du bloc.
- **Dépassement** : la fenêtre propose d'abord les pistes qui suffisent (suivies d'une mise en page automatique), puis « Ajouter une feuille ». L'encart n'est plus proposé ; un livret qui en a un reste lisible et exportable, et le bandeau propose « Retirer l'encart » quand le contenu tient sans lui. Même chose pour une feuille devenue inutile (« Retirer la dernière feuille »).
- **Remplissage harmonieux** : case « Répartir l'espace restant » dans l'en-tête de l'aperçu, enregistrée avec le livret, appliquée aussi aux exports.
- **Tests ajoutés** (`scripts/test-prototype.mjs`) : trois vues, absence de marques d'édition, aperçu identique à l'export page par page, lecture coupée entre deux lignes avec au moins 2 lignes de chaque côté, chant coupé en strophes entières avec refrain rappelé, alerte « tourner la page », pistes sans modification du livret et sans échange non autorisé, retrait de feuille proposé et non appliqué.

## Découpage suivi

1. Aperçu : trois vues, repères à l'écran, bandeau, retour à l'édition. Aucun changement de pagination. Testable seul.
2. Règles de coupure (A, B, titre, doubles pages, veuves et orphelines) et tests de cohérence avec l'export.
3. Mise en page automatique affinée (pas fins, dichotomie) et limite de police (D).
4. Suggestions « Chercher de la place » et case « ordre libre » (E).
5. Fenêtre de dépassement revue, retrait d'une feuille devenue inutile, remplissage harmonieux (F).
