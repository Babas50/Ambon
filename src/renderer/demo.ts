// Livret de test pour éprouver la mise en page (adresse ?demo=1).
// Il ne contient AUCUN texte liturgique ni chant : seulement un texte de remplissage neutre.

import type { Livret } from './model';
import { REGLAGES_PAR_DEFAUT } from './model';

const PHRASE = 'Texte de remplissage pour tester la mise en page, sans valeur liturgique.';

function remplissage(paragraphes: number, phrases: number): string {
  return Array.from({ length: paragraphes }, (_, i) =>
    Array.from({ length: phrases }, (_, j) => (j === 0 ? `Paragraphe ${i + 1}. ${PHRASE}` : PHRASE)).join(' '),
  ).join('\n\n');
}

function couplets(n: number): string {
  return Array.from({ length: n }, (_, i) => [`${i + 1}. Ligne un du couplet de test`, 'ligne deux du couplet de test', 'ligne trois du couplet de test', 'ligne quatre du couplet de test.'].join('\n')).join(
    '\n\n',
  );
}

export function livretDemo(): Livret {
  return {
    version: 1,
    id: 'livret_demo',
    titre: 'Test de mise en page',
    pages: 4,
    encart: false,
    reglages: { ...REGLAGES_PAR_DEFAUT },
    blocs: [
      {
        id: 'b_titre',
        type: 'titre',
        titre: 'Messe du [date]',
        sousTitre: 'Paroisse [nom]',
        texte: '',
        colonnes: 1,
        images: [{ id: 'i1', imageId: 'croix-glorieuse', position: 'gauche', largeur: 18, opacite: 1 }],
        source: '',
        droits: 'libre',
      },
      {
        id: 'b_chant',
        type: 'chant',
        titre: 'Chant d’entrée (test)',
        texte: couplets(4),
        colonnes: 2,
        images: [{ id: 'i2', imageId: 'colombe', position: 'centre', largeur: 34, opacite: 1 }],
        source: 'Test',
        droits: 'libre',
        auteurs: 'Auteur de test',
        cote: 'X 00-00',
      },
      {
        id: 'b_lecture',
        type: 'texte',
        titre: 'Première lecture (test)',
        texte: remplissage(3, 3),
        colonnes: 1,
        images: [{ id: 'i3', imageId: 'cierge', position: 'droite', largeur: 26, opacite: 1 }],
        source: 'Test',
        droits: 'libre',
      },
      {
        id: 'b_psaume',
        type: 'texte',
        titre: 'Psaume (test)',
        texte: remplissage(2, 2),
        colonnes: 1,
        images: [],
        source: 'Test',
        droits: 'libre',
      },
      {
        id: 'b_evangile',
        type: 'texte',
        titre: 'Évangile (test)',
        texte: remplissage(5, 3),
        colonnes: 2,
        images: [{ id: 'i4', imageId: 'filigrane-chrisme', position: 'filigrane', largeur: 70, opacite: 0.15 }],
        source: 'Test',
        droits: 'libre',
      },
      {
        id: 'b_envoi',
        type: 'chant',
        titre: 'Chant d’envoi (test)',
        texte: couplets(3),
        colonnes: 1,
        images: [{ id: 'i5', imageId: 'epi-de-ble', position: 'dessous', largeur: 30, opacite: 1 }],
        source: 'Test',
        droits: 'attente',
        auteurs: '',
        cote: '',
      },
    ],
  };
}
