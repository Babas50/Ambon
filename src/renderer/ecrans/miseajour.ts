// Mise à jour d'Ambon : proposition, téléchargement avec progression, installation à la fermeture.
// Les échanges avec GitHub se font dans le processus principal (src/main/miseajour.ts).

import { h, informer, modale } from '../ui';

type Verification =
  | { statut: 'pas-maintenant' | 'inactif' }
  | { statut: 'a-jour'; actuelle: string }
  | { statut: 'disponible'; actuelle: string; version: string; notes: string; taille: number; date: string }
  | { statut: 'erreur'; message: string };

interface Progression {
  pourcent: number;
  transferes: number;
  total: number;
}

interface PontMaj {
  version(): Promise<string>;
  verifier(manuel: boolean): Promise<Verification>;
  telecharger(): Promise<{ ok: true } | { ok: false; message: string }>;
  annuler(): Promise<void>;
  ignorer(version: string): Promise<void>;
  reglages(): Promise<{ auto: boolean; active: boolean }>;
  definirAuto(auto: boolean): Promise<void>;
  redemarrer(): Promise<string | null>;
  surProgression(f: (p: Progression) => void): () => void;
}

declare global {
  interface Window {
    /** Pont Electron de mise à jour (preload). Absent dans un navigateur. */
    ambonMaj?: PontMaj;
  }
}

/** Enregistre le travail en cours ; false si l'utilisateur a renoncé. */
type AvantRedemarrage = () => Promise<boolean>;

let avantRedemarrage: AvantRedemarrage = async () => true;
let enCours = false;

const mo = (octets: number) => `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;

export async function versionAmbon(): Promise<string> {
  return (await window.ambonMaj?.version()) ?? 'navigateur';
}

/** Au démarrage : vérification discrète, au plus une fois par jour, sans message si rien de nouveau ou hors ligne. */
export async function verifierAuDemarrage(avant: AvantRedemarrage) {
  avantRedemarrage = avant;
  const pont = window.ambonMaj;
  if (!pont) return;
  const r = await pont.verifier(false);
  if (r.statut === 'disponible') proposer(pont, r);
}

/** Bouton « Rechercher une mise à jour » : toujours une réponse. */
export async function rechercherMaintenant() {
  const pont = window.ambonMaj;
  if (!pont) return informer('Mise à jour', 'La mise à jour n’est possible que dans l’application installée.');
  if (enCours) return;
  const r = await pont.verifier(true);
  switch (r.statut) {
    case 'disponible':
      return proposer(pont, r);
    case 'a-jour':
      return informer('Mise à jour', `Ambon est à jour (version ${r.actuelle}).`);
    case 'erreur':
      return informer('Mise à jour impossible', r.message);
    default:
      return informer('Mise à jour', 'La mise à jour n’est possible que dans l’application installée.');
  }
}

/** Case « Rechercher les mises à jour au démarrage » pour la fenêtre À propos. */
export async function reglageAuto(): Promise<HTMLElement | null> {
  const pont = window.ambonMaj;
  if (!pont) return null;
  const { auto, active } = await pont.reglages();
  if (!active) return null;
  const c = h('input', { type: 'checkbox', checked: auto }) as HTMLInputElement;
  c.addEventListener('change', () => void pont.definirAuto(c.checked));
  return h('label', { class: 'reglage-maj' }, c, ' Rechercher les mises à jour au démarrage (une fois par jour)');
}

function proposer(pont: PontMaj, r: Extract<Verification, { statut: 'disponible' }>) {
  const notes = h('div', { class: 'notes-maj' });
  notes.textContent = r.notes || 'Pas de notes pour cette version.';
  modale(
    'Mise à jour disponible',
    [
      h('p', {}, `Ambon ${r.version} est disponible (vous avez la version ${r.actuelle}).${r.taille ? ` Taille : ${mo(r.taille)}.` : ''}`),
      notes,
      h('p', { class: 'aide' }, 'Vos livrets et bibliothèques sont conservés. Une copie de la base est faite juste avant l’installation.'),
    ],
    [
      { texte: 'Ignorer cette version', action: () => void pont.ignorer(r.version) },
      { texte: 'Plus tard', action: () => undefined },
      { texte: 'Télécharger', principal: true, action: () => void telecharger(pont, r.version) },
    ],
    true,
  );
}

async function telecharger(pont: PontMaj, version: string) {
  enCours = true;
  const barre = h('progress', { max: 100, value: 0, class: 'barre-maj' }) as HTMLProgressElement;
  const texte = h('p', {}, 'Téléchargement en cours...');
  let annule = false;
  const fermer = modale(`Téléchargement d’Ambon ${version}`, [texte, barre], [
    {
      texte: 'Annuler',
      action: () => {
        annule = true;
        void pont.annuler();
      },
    },
  ]);
  const arreter = pont.surProgression((p) => {
    barre.value = p.pourcent;
    texte.textContent = `Téléchargement en cours : ${mo(p.transferes)} sur ${mo(p.total)}.`;
  });
  const r = await pont.telecharger();
  arreter();
  fermer();
  enCours = false;
  if (!r.ok) {
    if (!annule) informer('Mise à jour impossible', r.message);
    return;
  }
  modale(
    'Mise à jour prête',
    [h('p', {}, `Ambon ${version} est téléchargé et vérifié. Il sera installé à la fermeture d’Ambon.`)],
    [
      { texte: 'Plus tard', action: () => undefined },
      {
        texte: 'Redémarrer maintenant',
        principal: true,
        action: async () => {
          if (!(await avantRedemarrage())) return false;
          await pont.redemarrer();
        },
      },
    ],
  );
}
