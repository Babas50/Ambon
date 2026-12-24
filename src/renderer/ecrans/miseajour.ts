// Mise à jour d'Ambon : proposition, sauvegarde complète, téléchargement avec progression, redémarrage pour terminer.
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

export interface ActionsMaj {
  /** « Sauvegarder tout », travail en cours compris. Chemin de la copie, ou null si l'utilisateur y a renoncé. */
  sauvegarder: () => Promise<string | null>;
  /** Enregistre le travail en cours ; false si l'utilisateur a renoncé à redémarrer. */
  avantRedemarrage: () => Promise<boolean>;
}

let actions: ActionsMaj;
let enCours = false;
/** Version téléchargée et vérifiée, qui attend le redémarrage. */
let prete: string | null = null;

const mo = (octets: number) => `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;

export async function versionAmbon(): Promise<string> {
  return (await window.ambonMaj?.version()) ?? 'navigateur';
}

/** Au démarrage : vérification discrète, au plus une fois par jour, sans message si rien de nouveau ou hors ligne. */
export async function verifierAuDemarrage(a: ActionsMaj) {
  actions = a;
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
  if (prete) return annoncerRedemarrage(pont, prete);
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
      h('p', { class: 'aide' }, 'Vos livrets et bibliothèques sont conservés. Ambon vous propose d’abord une sauvegarde complète.'),
    ],
    [
      { texte: 'Ignorer cette version', action: () => void pont.ignorer(r.version) },
      { texte: 'Plus tard', action: () => undefined },
      { texte: 'Mettre à jour', principal: true, action: () => proposerSauvegarde(pont, r.version) },
    ],
    true,
  );
}

/** Avant toute mise à jour : sauvegarde complète proposée. Si elle échoue ou est abandonnée, rien n'est téléchargé. */
function proposerSauvegarde(pont: PontMaj, version: string) {
  modale(
    'Sauvegarder avant la mise à jour ?',
    [
      h('p', {}, 'La sauvegarde copie tous vos livrets, chants, textes, images, archives et la fiche de la paroisse dans un seul fichier, à l’endroit de votre choix.'),
      h('p', { class: 'aide' }, 'Recommandé. La mise à jour ne commence que si la sauvegarde a réussi.'),
    ],
    [
      { texte: 'Annuler', action: () => undefined },
      { texte: 'Mettre à jour sans sauvegarder', action: () => void telecharger(pont, version) },
      {
        texte: 'Sauvegarder puis mettre à jour',
        principal: true,
        action: async () => {
          let chemin: string | null;
          try {
            chemin = await actions.sauvegarder();
          } catch (e) {
            console.warn('Sauvegarde impossible', e);
            informer('Sauvegarde impossible', 'La sauvegarde a échoué : la mise à jour n’a pas commencé. Vérifiez la place disponible ou choisissez un autre dossier, puis recommencez.');
            return;
          }
          // Emplacement non choisi : la fenêtre reste ouverte, l'utilisateur décide.
          if (!chemin) return false;
          void telecharger(pont, version, chemin);
        },
      },
    ],
    true,
  );
}

async function telecharger(pont: PontMaj, version: string, sauvegarde?: string) {
  enCours = true;
  const barre = h('progress', { max: 100, value: 0, class: 'barre-maj' }) as HTMLProgressElement;
  const texte = h('p', {}, 'Téléchargement en cours...');
  let annule = false;
  const fermer = modale(`Téléchargement d’Ambon ${version}`, [sauvegarde ? h('p', { class: 'aide' }, `Sauvegarde faite : ${sauvegarde}`) : '', texte, barre], [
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
  prete = version;
  rappeler(pont, version);
  annoncerRedemarrage(pont, version);
}

function annoncerRedemarrage(pont: PontMaj, version: string) {
  modale(
    'Redémarrage nécessaire',
    [
      h('p', {}, `Ambon ${version} est téléchargé et vérifié. Ambon doit redémarrer pour terminer la mise à jour.`),
      h('p', { class: 'aide' }, 'Votre travail en cours est enregistré avant le redémarrage. Si vous choisissez « Plus tard », la mise à jour se termine quand vous fermez Ambon.'),
    ],
    [
      { texte: 'Plus tard', action: () => undefined },
      {
        texte: 'Redémarrer maintenant',
        principal: true,
        action: async () => {
          try {
            if (!(await actions.avantRedemarrage())) return false;
            await pont.redemarrer();
          } catch (e) {
            console.warn('Redémarrage impossible', e);
            informer('Redémarrage annulé', 'Votre travail n’a pas pu être enregistré ou copié : Ambon n’a pas redémarré. Réessayez, ou utilisez « Sauvegarder tout ».');
          }
        },
      },
    ],
  );
}

/** Même si la fenêtre est fermée, un bouton reste dans l'en-tête tant qu'Ambon n'a pas redémarré. */
function rappeler(pont: PontMaj, version: string) {
  if (document.getElementById('btn-redemarrer')) return;
  document.querySelector('.entete .actions')?.prepend(h('button', { id: 'btn-redemarrer', class: 'principal', onclick: () => annoncerRedemarrage(pont, version) }, 'Redémarrer pour terminer la mise à jour'));
}
