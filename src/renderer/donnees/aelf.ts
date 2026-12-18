// Import des lectures de la messe depuis l'AELF (Association épiscopale liturgique pour les pays francophones).
// API publique, sans clé ni compte : https://api.aelf.org/v1/messes/AAAA-MM-JJ/zone
// Dans l'application, la requête passe par le processus principal ; dans un navigateur, par fetch.

import type { StatutDroits } from '../model';
import { nouvelId } from '../model';
import { maintenant } from './depot';
import type { Texte } from './types';

/** Mention imprimée sur la dernière page du livret dès qu'un texte importé de l'AELF y figure. */
export const MENTION_AELF = 'Textes liturgiques © AELF, Paris';

export const ZONES_AELF = [
  ['france', 'France'],
  ['belgique', 'Belgique'],
  ['canada', 'Canada'],
  ['luxembourg', 'Luxembourg'],
  ['suisse', 'Suisse'],
  ['afrique', 'Afrique'],
  ['romain', 'Calendrier romain'],
] as const;

export interface LectureAelf {
  type: string;
  titre: string | null;
  contenu: string | null;
  ref: string | null;
  intro_lue: string | null;
  refrain_psalmique: string | null;
  ref_refrain: string | null;
  verset_evangile: string | null;
  ref_verset: string | null;
}

export interface ReponseMessesAelf {
  informations: {
    date: string;
    annee?: string;
    temps_liturgique?: string;
    jour_liturgique_nom?: string;
    ligne1?: string;
    fete?: string;
  };
  messes: { nom: string; lectures: LectureAelf[] }[];
}

export interface PontAelf {
  messes(date: string, zone: string): Promise<ReponseMessesAelf>;
}

declare global {
  interface Window {
    ambonAelf?: PontAelf;
  }
}

export function urlMessesAelf(date: string, zone: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date invalide.');
  if (!ZONES_AELF.some(([z]) => z === zone)) throw new Error('Zone invalide.');
  return `https://api.aelf.org/v1/messes/${date}/${zone}`;
}

export async function chargerMessesAelf(date: string, zone: string): Promise<ReponseMessesAelf> {
  if (window.ambonAelf) return window.ambonAelf.messes(date, zone);
  const r = await fetch(urlMessesAelf(date, zone), { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`L’AELF a répondu ${r.status}.`);
  return (await r.json()) as ReponseMessesAelf;
}

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—' };

/** HTML de l'AELF vers le texte brut d'Ambon : paragraphes séparés par une ligne vide, retours à la ligne conservés. */
export function htmlVersTexte(html: string | null | undefined): string {
  if (!html) return '';
  const texte = html
    .replace(/\r/g, '')
    .replace(/\n/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITES[n.toLowerCase()] ?? m)
    .replace(/\u00a0/g, ' ');
  return texte
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .split('\n')
        .map((l) => l.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n'),
    )
    .filter(Boolean)
    .join('\n\n');
}

const LIBELLES: Record<string, { titre: string; type: string }> = {
  lecture_1: { titre: 'Première lecture', type: 'Lecture' },
  lecture_2: { titre: 'Deuxième lecture', type: 'Lecture' },
  lecture_3: { titre: 'Troisième lecture', type: 'Lecture' },
  psaume: { titre: 'Psaume', type: 'Psaume' },
  cantique: { titre: 'Cantique', type: 'Psaume' },
  sequence: { titre: 'Séquence', type: 'Autre' },
  epitre: { titre: 'Épître', type: 'Lecture' },
  evangile: { titre: 'Évangile', type: 'Évangile' },
};

function libelle(type: string): { titre: string; type: string } {
  if (LIBELLES[type]) return LIBELLES[type];
  const m = /^lecture_(\d+)$/.exec(type);
  if (m) return { titre: `Lecture ${m[1]}`, type: 'Lecture' };
  return { titre: type.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), type: 'Autre' };
}

const TEMPS_AELF: Record<string, string> = { avent: 'Avent', noel: 'Noël', careme: 'Carême', pascal: 'Pâques', ordinaire: 'Temps ordinaire' };

/** Nom du jour sans la mention du psautier : « 4ème Dimanche de l'Avent ». */
export function nomDuJour(info: ReponseMessesAelf['informations']): string {
  const nom = info.fete || info.jour_liturgique_nom || info.ligne1 || info.date;
  return nom.replace(/\s*\(semaine [IV]+ du Psautier\)\s*/i, '').trim();
}

export interface OptionsImportAelf {
  droits: StatutDroits;
}

/** Une messe de l'AELF vers des fiches de la bibliothèque des textes (acclamation de l'Évangile comprise). */
export function messeVersTextes(rep: ReponseMessesAelf, indexMesse: number, o: OptionsImportAelf): Texte[] {
  const messe = rep.messes[indexMesse];
  if (!messe) return [];
  const info = rep.informations;
  const jour = nomDuJour(info);
  const etiquettes = ['AELF', jour, info.date];
  if (rep.messes.length > 1) etiquettes.push(messe.nom);
  const annee = (['A', 'B', 'C'] as const).find((a) => a === info.annee) ?? '';
  const temps = info.temps_liturgique && TEMPS_AELF[info.temps_liturgique] ? [TEMPS_AELF[info.temps_liturgique]] : [];
  const date = maintenant();
  const fiche = (titre: string, type: string, contenu: string, reference: string): Texte => ({
    id: nouvelId('texte'),
    favori: false,
    etiquettes: [...etiquettes],
    cree: date,
    modifie: date,
    titre,
    type,
    contenu,
    reference,
    annee,
    temps: [...temps],
    source: MENTION_AELF,
    droits: o.droits,
  });

  const textes: Texte[] = [];
  for (const l of messe.lectures) {
    const { titre, type } = libelle(l.type);
    if (l.type === 'evangile' && l.verset_evangile) textes.push(fiche('Acclamation de l’Évangile', 'Autre', htmlVersTexte(l.verset_evangile), l.ref_verset ?? ''));
    const morceaux: string[] = [];
    if (l.intro_lue) morceaux.push(htmlVersTexte(l.intro_lue));
    if (l.refrain_psalmique) {
      const refrain = htmlVersTexte(l.refrain_psalmique).replace(/\n\n/g, '\n');
      if (refrain) morceaux.push(`R/ ${refrain}`);
    }
    const corps = htmlVersTexte(l.contenu);
    if (corps) morceaux.push(corps);
    if (!morceaux.length) continue;
    textes.push(fiche(titre, type, morceaux.join('\n\n'), l.ref ?? ''));
  }
  return textes;
}
