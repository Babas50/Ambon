# Mise à jour d'Ambon depuis l'application

Statut : **proposition, non codée**. Demandée par Sébastien le 18/12/2026. Le codage attend son « go » explicite.

## Besoin

Depuis Ambon sous Windows 11, l'utilisateur peut vérifier s'il existe une version plus récente, la télécharger depuis le dépôt GitHub `Babas50/Ambon` (onglet Releases) et l'installer, sans repasser par le site GitHub.

## Proposition

### 1. Vérification de la dernière version

- Source : la dernière version **publiée** (release) du dépôt. Les brouillons et préversions sont ignorés.
- Moment : au démarrage, au plus une fois par jour, sans bloquer l'ouverture. Plus un bouton « Rechercher une mise à jour » dans le menu « À propos ».
- Réglage : vérification automatique activée par défaut, désactivable.
- Outil prévu : `electron-updater` (même éditeur qu'`electron-builder`, déjà utilisé pour l'installeur), fournisseur GitHub.

### 2. Comparaison de version

- Numérotation `MAJEUR.MINEUR.CORRECTIF` (actuellement 0.2.0), lue dans `package.json` ; l'étiquette Git de la version est `v` + ce numéro.
- Mise à jour proposée seulement si la version publiée est strictement plus récente. Jamais de retour à une version antérieure.

### 3. Confirmation avant téléchargement

- Fenêtre : « Ambon x.y.z est disponible (vous avez a.b.c) », avec les notes de version et la taille.
- Boutons : **Télécharger**, **Plus tard**, **Ignorer cette version**.
- Rien n'est téléchargé sans clic. Barre de progression ensuite, annulable.

### 4. Vérification d'intégrité

- Chaque version publie, à côté de l'installeur, le fichier `latest.yml` produit par `electron-builder` : il contient l'empreinte SHA-512 de l'installeur. Ambon recalcule l'empreinte du fichier téléchargé et refuse de l'installer si elle diffère.
- Limite : cette empreinte vient du même endroit que l'installeur. Elle protège contre un téléchargement corrompu ou tronqué, **pas** contre un compte GitHub piraté. Seule une signature de code (voir Risques) protège contre ce cas.
- Quand l'installeur sera signé : vérification en plus que la signature Windows correspond à l'éditeur attendu (`publisherName`).

### 5. Installation à la fermeture

- Une fois téléchargée et vérifiée : « La mise à jour sera installée à la fermeture d'Ambon », avec un bouton **Redémarrer maintenant**.
- Installation silencieuse par l'installeur NSIS existant, puis relance d'Ambon.
- Jamais d'installation pendant l'édition d'un livret non enregistré : si un livret est modifié, demande d'enregistrement avant de redémarrer.

### 6. Sauvegarde des livrets

- Les données (`%APPDATA%\Ambon\ambon.sqlite`) sont hors du dossier du programme : la mise à jour ne les touche pas.
- Par prudence, juste avant l'installation, copie automatique de la base (`VACUUM INTO`, déjà utilisé par « Sauvegarder tout ») dans `%APPDATA%\Ambon\sauvegardes\avant-maj-a.b.c.sqlite`. On garde les 3 dernières.
- Si une version change la structure de la base : migration au premier lancement, et en cas d'échec, message clair et base d'avant conservée intacte.

### 7. Hors ligne

- Pas de connexion ou GitHub injoignable : aucune alerte au démarrage, Ambon fonctionne normalement. Message seulement si l'utilisateur a cliqué sur « Rechercher une mise à jour ».
- Téléchargement interrompu : fichier partiel supprimé, nouvelle proposition au prochain démarrage.

### 8. Dépôt public ou privé

- Le dépôt `Babas50/Ambon` est **public** (vérifié le 18/12/2026). La mise à jour fonctionne sans aucun identifiant : c'est la solution retenue.
- Si le dépôt devenait privé, il faudrait un jeton GitHub dans l'application, donc lisible par n'importe quel utilisateur : **à exclure**. Alternative dans ce cas : un second dépôt public ne contenant que les installeurs.

## Changements nécessaires (au moment du « go »)

1. Ajouter la dépendance `electron-updater`.
2. Workflow `installeur-windows.yml` : publier dans la release, en plus du `.exe`, les fichiers `latest.yml` et `.blockmap`. Aujourd'hui seul le `.exe` est publié, et aucune release n'existe encore : la première version publiée avec ces fichiers sera le point de départ ; les versions installées avant ne se mettront pas à jour seules.
3. Processus principal : vérification, téléchargement, sauvegarde, installation à la fermeture.
4. Interface : fenêtre de proposition, progression, réglage, entrée « À propos » avec le numéro de version.
5. Tests : version plus récente, identique, plus ancienne ; hors ligne ; empreinte fausse refusée ; sauvegarde créée.

## Risques

- **Installeur non signé.** La mise à jour fonctionne, mais l'authenticité n'est pas garantie (voir point 4), et l'antivirus ou SmartScreen peuvent avertir. Un certificat de signature de code (déjà prévu à l'étape « Installeur signé ») règle les deux. C'est le risque principal.
- **Droits d'écriture.** L'installation est par utilisateur (`perMachine: false`) : dossier dans le profil, pas besoin d'administrateur. Si l'utilisateur a choisi `C:\Program Files` à l'installation, Windows demandera une autorisation administrateur à chaque mise à jour.
- **Publication d'une version défectueuse.** Tous les postes la recevraient. Parade : publier d'abord en préversion (ignorée par les postes), tester, puis passer en version publiée.
- **Limites de GitHub.** Quelques requêtes par jour et par poste : très en dessous des limites d'accès anonyme.
