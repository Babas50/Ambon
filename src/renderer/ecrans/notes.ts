// Bibliothèque des notes personnelles et des extraits, à insérer dans un livret comme compléments (décision du 24/12/2026).

import { nouvelId } from '../model';
import { TYPES_NOTE, type Note } from '../donnees/types';
import { champ, dateLisible, entree, h, liste } from '../ui';
import { ecrireTexte, parasDuTexte } from '../texte/fiche';
import { base, ecranBibliotheque } from './bibliotheque';
import { TexteFiche } from './texte-fiche';
import { boutonImport } from './import';

const TYPES = TYPES_NOTE.map((x) => [x, x] as const);

export function nouvelleNote(): Note {
  return { ...base(), id: nouvelId('note'), titre: '', type: TYPES_NOTE[0], contenu: '' };
}

/** Champs d'une note, sans le titre ni le contenu : partagés par la fiche et l'écran d'import. */
export function champsNote(n: Note, changer: () => void): HTMLElement[] {
  const type = liste(TYPES, n.type);
  type.addEventListener('change', () => {
    n.type = type.value;
    changer();
  });
  return [champ('Type', type)];
}

export function ecranNotes(conteneur: HTMLElement) {
  return ecranBibliotheque<Note>(conteneur, {
    collection: 'notes',
    titre: 'Bibliothèque des notes',
    libelleAjout: 'Ajouter une note',
    rechercheIndice: 'Rechercher : titre, contenu, étiquette',
    nouvelle: nouvelleNote,
    nom: (n) => n.titre,
    detail: (n) => [n.type, n.etiquettes.join(', '), `créée le ${dateLisible(n.cree)}`].filter(Boolean).join(' · '),
    champsRecherche: (n) => [n.titre, n.contenu],
    filtres: [{ libelle: 'Type', options: TYPES, test: (n, v) => n.type === v }],
    tris: ['nom', 'ajout', 'modification'],
    valider: (n) => (n.titre.trim() ? undefined : 'Le titre de la note est obligatoire.'),
    actionsSupplementaires: ({ quitter, recharger }) => [boutonImport('notes', quitter, recharger)],
    formulaire: (n, changer) => {
      const titre = entree(n.titre);
      titre.addEventListener('input', () => {
        n.titre = titre.value;
        changer();
      });
      const cartes = new TexteFiche('notes', parasDuTexte(n), (p) => {
        ecrireTexte(n, p);
        changer();
      });
      const creation = entree(dateLisible(n.cree), { readonly: true });
      return [champ('Titre', titre), h('div', { class: 'ligne-champs' }, ...champsNote(n, changer), champ('Date de création', creation)), cartes.element];
    },
  });
}
