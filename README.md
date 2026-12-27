# Ambon

Logiciel Windows 11 pour composer, conserver et imprimer des livrets de messe : une feuille A4 paysage pliée en deux, soit 4 pages A5, extensible par feuilles de 4 pages. Electron et TypeScript, données dans une base SQLite locale.

Version actuelle : 0.13.0. Ce qu'elle fait : [docs/FONCTIONS.md](docs/FONCTIONS.md).

## Installer Ambon

Télécharger `Ambon-installation-x.y.z.exe` dans l'onglet [Releases](https://github.com/Babas50/Ambon/releases/latest). L'installeur n'est pas signé : si Windows affiche un avertissement, cliquer sur « Informations complémentaires », puis « Exécuter quand même ». Les mises à jour sont ensuite proposées dans Ambon.

## Reprendre le développement (Windows, PowerShell)

Prérequis : [Git](https://git-scm.com/downloads/win), [Node.js](https://nodejs.org) 22 ou plus récent, et [Claude Code](https://code.claude.com/docs/en/setup).

```powershell
git clone https://github.com/Babas50/Ambon.git   # la première fois
cd Ambon
git pull                                          # les fois suivantes
npm.cmd install
claude                                            # ouvre Claude Code, qui lit CLAUDE.md
```

Lancer Ambon depuis le code, **avec une base d'essai** :

```powershell
$env:AMBON_BASE = "$env:TEMP\ambon-essai.sqlite"
npm.cmd start
```

> **Attention :** sans la ligne `AMBON_BASE`, le code en cours de développement ouvre la même base que l'Ambon installé (`%APPDATA%\Ambon\ambon.sqlite`), donc vos vrais livrets. La ligne vaut pour la fenêtre PowerShell ouverte, à retaper dans une nouvelle.

## Tester

Playwright n'est pas dans `package.json`. À installer une fois, et de nouveau après chaque `npm install` :

```powershell
npm.cmd install --no-save playwright
npx.cmd playwright install chromium
npm.cmd run test:page
```

Les autres tests (`test:proto`, `test:biblio`, `test:edition`, `test:import`, `test:electron`, `test:maj`, `test:archives`, `test:conversion`, `test:convertisseur`) se lancent de la même façon. Ils ont été utilisés sous Linux ; seul `test:conversion` tourne aussi sous Windows, sur GitHub. Un échec sur votre PC peut donc venir du test lui-même.

## Publier une version

1. Changer `version` dans `package.json` et fusionner dans `main`.
2. Dans l'onglet Releases, créer l'étiquette du même numéro (`v0.12.1` par exemple) et publier. GitHub construit l'installeur et le joint en quelques minutes.

Une version publiée est proposée à tous les postes équipés. Détails : [docs/MISE-A-JOUR.md](docs/MISE-A-JOUR.md).

## Reste à faire

- Essayer sous Windows la 0.13.0 : barre fixe, cases à cocher, défilement, images entre deux blocs et impression de la frise.
- Retirer l'ancien éditeur, gardé en secours : [docs/EDITEUR.md](docs/EDITEUR.md).
- Restaurer une sauvegarde depuis l'application.
- Importer les scans et les photos (reconnaissance de caractères).
- Version gros caractères.
- Signer l'installeur.

## Se repérer

- Règles du projet et décisions figées : [CLAUDE.md](CLAUDE.md)
- Organisation du code et des données : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Un document par sujet dans [docs/](docs/)
- Le cahier des charges et les maquettes ne sont pas dans ce dépôt.
