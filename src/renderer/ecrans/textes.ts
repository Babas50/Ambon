// Bibliothèque des textes liturgiques (lectures, psaumes, prières).

import { nouvelId } from '../model';
import { TEMPS, TYPES_TEXTE, type Texte } from '../donnees/types';
import { cases, champ, entree, h, liste } from '../ui';
import { ecrireTexte, parasDuTexte } from '../texte/fiche';
import { base, ecranBibliotheque } from './bibliotheque';
import { TexteFiche } from './texte-fiche';
import { boutonImport } from './import';

export function nouveauTexte(): Texte {
  return { ...base(), id: nouvelId('texte'), titre: '', type: 'Lecture', contenu: '', reference: '', annee: '', temps: [] };
}

/** Champs d'un texte, sans le titre ni le contenu : partagés par la fiche et l'écran d'import. */
export function champsTexte(t: Texte, changer: () => void): HTMLElement[] {
  const texte = (valeur: string, maj: (v: string) => void) => {
    const el = entree(valeur);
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
  const annees = [
    ['', 'Toutes'],
    ['A', 'A'],
    ['B', 'B'],
    ['C', 'C'],
  ] as const;
  return [
    h(
      'div',
      { class: 'ligne-champs' },
      champ('Type', select(TYPES_TEXTE.map((x) => [x, x] as const), t.type, (v) => (t.type = v))),
      champ('Référence biblique', texte(t.reference, (v) => (t.reference = v))),
      champ('Année liturgique', select(annees, t.annee, (v) => (t.annee = v as Texte['annee']))),
    ),
    cases('Temps liturgique', TEMPS, t.temps, (v) => {
      t.temps = v;
      changer();
    }),
  ];
}

export function ecranTextes(conteneur: HTMLElement) {
  return ecranBibliotheque<Texte>(conteneur, {
    collection: 'textes',
    titre: 'Bibliothèque des textes',
    libelleAjout: 'Ajouter un texte',
    rechercheIndice: 'Rechercher : titre, contenu, référence biblique',
    nouvelle: nouveauTexte,
    nom: (t) => t.titre,
    detail: (t) => [t.type, t.reference, t.annee ? `année ${t.annee}` : '', t.temps.join(', ')].filter(Boolean).join(' · '),
    champsRecherche: (t) => [t.titre, t.contenu, t.reference],
    filtres: [
      { libelle: 'Type', options: TYPES_TEXTE.map((x) => [x, x] as const), test: (t, v) => t.type === v },
      {
        libelle: 'Année',
        feminin: true,
        options: [
          ['A', 'Année A'],
          ['B', 'Année B'],
          ['C', 'Année C'],
        ],
        test: (t, v) => !t.annee || t.annee === v,
      },
      { libelle: 'Temps', options: TEMPS.map((x) => [x, x] as const), test: (t, v) => t.temps.includes(v) || t.temps.includes('Tous temps') },
    ],
    tris: ['nom', 'ajout', 'modification'],
    valider: (t) => (t.titre.trim() ? undefined : 'Le titre du texte est obligatoire.'),
    actionsSupplementaires: ({ quitter, recharger }) => [boutonImport('textes', quitter, recharger)],
    formulaire: (t, changer) => {
      const titre = entree(t.titre);
      titre.addEventListener('input', () => {
        t.titre = titre.value;
        changer();
      });
      const cartes = new TexteFiche('textes', parasDuTexte(t), (p) => {
        ecrireTexte(t, p);
        changer();
      });
      return [champ('Titre', titre), ...champsTexte(t, changer), cartes.element];
    },
  });
}
