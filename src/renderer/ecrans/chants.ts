// Bibliothèque des chants.

import type { Livret } from '../model';
import { nouvelId } from '../model';
import { charger, enregistrer, lire } from '../donnees/depot';
import { MOMENTS, TEMPS, type Chant } from '../donnees/types';
import { cases, champ, dateLisible, entree, h } from '../ui';
import { ecrireChant, parasDuChant } from '../texte/fiche';
import { base, ecranBibliotheque } from './bibliotheque';
import { TexteFiche } from './texte-fiche';
import { boutonImport } from './import';

export function nouveauChant(): Chant {
  return { ...base(), id: nouvelId('chant'), titre: '', refrain: '', couplets: [''], moments: [], temps: [], utilisations: [] };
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

/** Champs d'un chant, sans le titre ni les paroles : partagés par la fiche et l'écran d'import. */
export function champsChant(c: Chant, changer: () => void): HTMLElement[] {
  return [
    cases('Moment de la messe', MOMENTS, c.moments, (v) => {
      c.moments = v;
      changer();
    }),
    cases('Temps liturgique', TEMPS, c.temps, (v) => {
      c.temps = v;
      changer();
    }),
  ];
}

export function ecranChants(conteneur: HTMLElement) {
  return ecranBibliotheque<Chant>(conteneur, {
    collection: 'chants',
    titre: 'Bibliothèque des chants',
    libelleAjout: 'Ajouter un chant',
    rechercheIndice: 'Rechercher : titre, paroles',
    nouvelle: nouveauChant,
    nom: (c) => c.titre,
    detail: (c) => [c.moments.join(', '), c.temps.join(', '), derniere(c) ? `utilisé le ${dateLisible(derniere(c))}` : ''].filter(Boolean).join(' · '),
    champsRecherche: (c) => [c.titre, c.refrain, c.couplets],
    filtres: [
      { libelle: 'Moment', options: MOMENTS.map((m) => [m, m] as const), test: (c, v) => c.moments.includes(v) },
      { libelle: 'Temps', options: TEMPS.map((t) => [t, t] as const), test: (c, v) => c.temps.includes(v) || c.temps.includes('Tous temps') },
      {
        libelle: 'Fréquence',
        feminin: true,
        options: [
          ['jamais', 'Jamais utilisé'],
          ['rare', '1 ou 2 fois'],
          ['regulier', '3 à 9 fois'],
          ['frequent', '10 fois ou plus'],
        ],
        test: (c, v) => frequence(c) === v,
      },
      {
        libelle: 'Utilisation',
        feminin: true,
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
    ],
    tris: ['nom', 'utilisation', 'ajout', 'modification'],
    utilisation: derniere,
    valider: (c) => (c.titre.trim() ? undefined : 'Le titre du chant est obligatoire.'),
    actionsSupplementaires: ({ quitter, recharger }) => [boutonImport('chants', quitter, recharger)],
    formulaire: (c, changer) => {
      const titre = entree(c.titre);
      titre.addEventListener('input', () => {
        c.titre = titre.value;
        changer();
      });
      const paras = parasDuChant(c);
      const cartes = new TexteFiche('chants', paras.length ? paras : [{ refrain: true, segments: [] }, { segments: [] }], (p) => {
        ecrireChant(c, p);
        changer();
      });
      return [
        champ('Titre', titre),
        ...champsChant(c, changer),
        cartes.element,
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
