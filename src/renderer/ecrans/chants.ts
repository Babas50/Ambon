// Bibliothèque des chants.

import type { Livret, StatutDroits } from '../model';
import { nouvelId } from '../model';
import { charger, enregistrer, lire } from '../donnees/depot';
import { MOMENTS, TEMPS, type Chant } from '../donnees/types';
import { cases, champ, dateLisible, entree, h, liste, zoneTexte } from '../ui';
import { base, ecranBibliotheque } from './bibliotheque';

export const OPTIONS_DROITS = [
  ['libre', 'Libre'],
  ['autorise', 'Autorisé'],
  ['attente', 'En attente'],
] as const satisfies readonly (readonly [StatutDroits, string])[];

export function nouveauChant(): Chant {
  return { ...base(), id: nouvelId('chant'), titre: '', refrain: '', couplets: [''], auteurs: '', cote: '', moments: [], temps: [], source: '', droits: 'attente', utilisations: [] };
}

/** Après un export, on note la date dans l'historique de chaque chant du livret (évite les répétitions). */
export async function noterUtilisations(livret: Livret, date: string) {
  for (const b of livret.blocs) {
    if (b.origine?.collection !== 'chants') continue;
    const c = await lire('chants', b.origine.id);
    if (!c || c.utilisations.includes(date)) continue;
    c.utilisations = [...c.utilisations, date].sort();
    await enregistrer('chants', c);
  }
}

const derniere = (c: Chant) => c.utilisations.at(-1) ?? '';

function frequence(c: Chant): string {
  const n = c.utilisations.length;
  return n === 0 ? 'jamais' : n < 3 ? 'rare' : n < 10 ? 'regulier' : 'frequent';
}

export function ecranChants(conteneur: HTMLElement) {
  return ecranBibliotheque<Chant>(conteneur, {
    collection: 'chants',
    titre: 'Bibliothèque des chants',
    libelleAjout: 'Ajouter un chant',
    rechercheIndice: 'Rechercher : titre, paroles, auteur, cote',
    nouvelle: nouveauChant,
    nom: (c) => c.titre,
    detail: (c) => [c.moments.join(', '), c.temps.join(', '), c.cote ? `cote ${c.cote}` : '', derniere(c) ? `utilisé le ${dateLisible(derniere(c))}` : ''].filter(Boolean).join(' · '),
    champsRecherche: (c) => [c.titre, c.refrain, c.couplets, c.auteurs, c.cote],
    filtres: [
      { libelle: 'Moment', options: MOMENTS.map((m) => [m, m] as const), test: (c, v) => c.moments.includes(v) },
      { libelle: 'Temps', options: TEMPS.map((t) => [t, t] as const), test: (c, v) => c.temps.includes(v) || c.temps.includes('Tous temps') },
      {
        libelle: 'Fréquence',
        options: [
          ['jamais', 'Jamais utilisé'],
          ['rare', '1 ou 2 fois'],
          ['regulier', '3 à 9 fois'],
          ['frequent', '10 fois ou plus'],
        ],
        test: (c, v) => frequence(c) === v,
      },
      {
        libelle: 'Dernière utilisation',
        options: [
          ['3', 'Pas depuis 3 mois'],
          ['6', 'Pas depuis 6 mois'],
          ['12', 'Pas depuis 1 an'],
        ],
        test: (c, v) => {
          const limite = new Date();
          limite.setMonth(limite.getMonth() - Number(v));
          return !derniere(c) || derniere(c) < limite.toISOString().slice(0, 10);
        },
      },
      { libelle: 'Droits', options: OPTIONS_DROITS, test: (c, v) => c.droits === v },
    ],
    tris: ['nom', 'utilisation', 'ajout', 'modification'],
    utilisation: derniere,
    valider: (c) => (c.titre.trim() ? undefined : 'Le titre du chant est obligatoire.'),
    formulaire: (c, changer) => {
      const texte = (valeur: string, maj: (v: string) => void, multi = false) => {
        const el = multi ? zoneTexte(valeur) : entree(valeur);
        el.addEventListener('input', () => {
          maj(el.value);
          changer();
        });
        return el;
      };
      const zoneCouplets = h('div', { class: 'couplets' });
      const dessinerCouplets = () => {
        zoneCouplets.replaceChildren(
          ...c.couplets.map((cp, i) =>
            h(
              'div',
              { class: 'couplet' },
              champ(
                `Couplet ${i + 1}`,
                texte(cp, (v) => (c.couplets[i] = v), true),
              ),
              c.couplets.length > 1
                ? h(
                    'button',
                    {
                      onclick: () => {
                        c.couplets.splice(i, 1);
                        changer();
                        dessinerCouplets();
                      },
                    },
                    'Retirer ce couplet',
                  )
                : '',
            ),
          ),
          h(
            'button',
            {
              onclick: () => {
                c.couplets.push('');
                changer();
                dessinerCouplets();
              },
            },
            '+ Ajouter un couplet',
          ),
        );
      };
      dessinerCouplets();
      const droits = liste(OPTIONS_DROITS, c.droits);
      droits.addEventListener('change', () => {
        c.droits = droits.value as StatutDroits;
        changer();
      });
      return [
        champ('Titre', texte(c.titre, (v) => (c.titre = v))),
        h(
          'div',
          { class: 'ligne-champs' },
          champ('Auteurs, compositeur, éditeur (repris automatiquement dans le livret)', texte(c.auteurs, (v) => (c.auteurs = v))),
          champ('Cote', texte(c.cote, (v) => (c.cote = v))),
        ),
        cases('Moment de la messe', MOMENTS, c.moments, (v) => {
          c.moments = v;
          changer();
        }),
        cases('Temps liturgique', TEMPS, c.temps, (v) => {
          c.temps = v;
          changer();
        }),
        champ(
          'Refrain',
          texte(c.refrain, (v) => (c.refrain = v), true),
        ),
        zoneCouplets,
        h('div', { class: 'ligne-champs' }, champ('Source (recueil, site, paroisse)', texte(c.source, (v) => (c.source = v))), champ('Statut des droits', droits)),
        h(
          'p',
          { class: 'vide' },
          c.utilisations.length
            ? `Utilisé ${c.utilisations.length} fois, dernière fois le ${dateLisible(derniere(c))}. Évitez de reprendre le même chant trop souvent.`
            : 'Jamais utilisé dans un livret exporté.',
        ),
      ];
    },
  });
}

export async function nombreDeChants() {
  return (await charger('chants')).length;
}
