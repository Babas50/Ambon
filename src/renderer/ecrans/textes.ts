// Bibliothèque des textes liturgiques (lectures, psaumes, prières).
// Import des lectures de la messe depuis l'AELF (API publique, sans compte).

import type { StatutDroits } from '../model';
import { nouvelId } from '../model';
import { TEMPS, TYPES_TEXTE, type Texte } from '../donnees/types';
import { cases, champ, entree, h, informer, liste, zoneTexte } from '../ui';
import { ouvrirImportAelf } from './aelf';
import { base, ecranBibliotheque } from './bibliotheque';
import { OPTIONS_DROITS } from './chants';

/** Interrupteur du module AELF (activé le 18/12/2026 à la demande de la paroisse). */
export const AELF_ACTIVE = true;

export function nouveauTexte(): Texte {
  return { ...base(), id: nouvelId('texte'), titre: '', type: 'Lecture', contenu: '', reference: '', annee: '', temps: [], source: '', droits: 'attente' };
}

const LIBELLES_DROITS: Record<StatutDroits, string> = { libre: 'Libre', autorise: 'Autorisé', attente: 'En attente' };

export function ecranTextes(conteneur: HTMLElement) {
  return ecranBibliotheque<Texte>(conteneur, {
    collection: 'textes',
    titre: 'Bibliothèque des textes',
    libelleAjout: 'Ajouter un texte',
    rechercheIndice: 'Rechercher : titre, contenu, référence biblique',
    nouvelle: nouveauTexte,
    nom: (t) => t.titre,
    detail: (t) => [LIBELLES_DROITS[t.droits], t.type, t.reference, t.annee ? `année ${t.annee}` : '', t.temps.join(', ')].filter(Boolean).join(' · '),
    champsRecherche: (t) => [t.titre, t.contenu, t.reference, t.source],
    filtres: [
      { libelle: 'Type', options: TYPES_TEXTE.map((x) => [x, x] as const), test: (t, v) => t.type === v },
      {
        libelle: 'Année',
        options: [
          ['A', 'Année A'],
          ['B', 'Année B'],
          ['C', 'Année C'],
        ],
        test: (t, v) => !t.annee || t.annee === v,
      },
      { libelle: 'Temps', options: TEMPS.map((x) => [x, x] as const), test: (t, v) => t.temps.includes(v) || t.temps.includes('Tous temps') },
      { libelle: 'Droits', options: OPTIONS_DROITS, test: (t, v) => t.droits === v },
    ],
    tris: ['nom', 'ajout', 'modification'],
    valider: (t) => (t.titre.trim() ? undefined : 'Le titre du texte est obligatoire.'),
    actionsSupplementaires: ({ recharger, fiches }) => [
      h(
        'button',
        {
          disabled: !AELF_ACTIVE,
          title: 'Lectures de la messe d’un jour donné, depuis aelf.org (connexion internet nécessaire)',
          onclick: () => (AELF_ACTIVE ? ouvrirImportAelf(fiches, recharger) : informer('Import AELF', 'Module AELF désactivé.')),
        },
        'Importer depuis l’AELF',
      ),
    ],
    formulaire: (t, changer) => {
      const texte = (valeur: string, maj: (v: string) => void, multi = false) => {
        const el = multi ? zoneTexte(valeur, { class: 'grand' }) : entree(valeur);
        el.addEventListener('input', () => {
          maj(el.value);
          changer();
        });
        return el;
      };
      const select = (options: readonly (readonly [string, string])[], valeur: string, maj: (v: string) => void) => {
        const s = liste(options, valeur);
        s.addEventListener('change', () => {
          maj(s.value);
          changer();
        });
        return s;
      };
      return [
        champ('Titre', texte(t.titre, (v) => (t.titre = v))),
        h(
          'div',
          { class: 'ligne-champs' },
          champ(
            'Type',
            select(
              TYPES_TEXTE.map((x) => [x, x] as const),
              t.type,
              (v) => (t.type = v),
            ),
          ),
          champ('Référence biblique', texte(t.reference, (v) => (t.reference = v))),
          champ(
            'Année liturgique',
            select(
              [
                ['', 'Toutes'],
                ['A', 'A'],
                ['B', 'B'],
                ['C', 'C'],
              ],
              t.annee,
              (v) => (t.annee = v as Texte['annee']),
            ),
          ),
        ),
        cases('Temps liturgique', TEMPS, t.temps, (v) => {
          t.temps = v;
          changer();
        }),
        h(
          'div',
          { class: 'ligne-champs' },
          champ('Source', texte(t.source, (v) => (t.source = v))),
          champ(
            'Statut des droits',
            select(OPTIONS_DROITS, t.droits, (v) => (t.droits = v as StatutDroits)),
          ),
        ),
        h('p', { class: 'vide' }, 'Posséder un fichier ne donne pas le droit de l’imprimer : un texte « en attente » déclenche une alerte avant l’export.'),
        champ(
          'Texte (ligne vide entre paragraphes)',
          texte(t.contenu, (v) => (t.contenu = v), true),
        ),
      ];
    },
  });
}
