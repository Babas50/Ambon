// Choix d'un chant, d'un texte ou d'une note de la bibliothèque pour remplir un bloc du livret.

import type { Bloc } from '../model';
import { charger } from '../donnees/depot';
import { correspond, trier } from '../donnees/recherche';
import type { Chant, Note, Texte } from '../donnees/types';
import { chantPourLivret, richeDuTexte } from '../texte/fiche';
import { dateLisible, h, modale } from '../ui';

export function chantVersBloc(c: Chant): Partial<Bloc> {
  return { titre: c.titre, ...chantPourLivret(c), original: undefined, richeOriginal: undefined, origine: { collection: 'chants', id: c.id } };
}

export function texteVersBloc(t: Texte): Partial<Bloc> {
  const titre = t.reference ? `${t.titre} (${t.reference})` : t.titre;
  return { titre, texte: t.contenu, riche: richeDuTexte(t), original: undefined, richeOriginal: undefined, origine: { collection: 'textes', id: t.id } };
}

/** Une note devient un bloc de texte ordinaire : même mise en forme, mêmes exports. */
export function noteVersBloc(n: Note): Partial<Bloc> {
  return { titre: n.titre, texte: n.contenu, riche: richeDuTexte(n), original: undefined, richeOriginal: undefined, origine: { collection: 'notes', id: n.id } };
}

interface Choix<T> {
  titre: string;
  indice: string;
  champs: (f: T) => (string | string[])[];
  detail: (f: T) => string;
  versBloc: (f: T) => Partial<Bloc>;
}

const CHOIX: { chants: Choix<Chant>; textes: Choix<Texte>; notes: Choix<Note> } = {
  chants: {
    titre: 'Choisir un chant',
    indice: 'Titre, paroles',
    champs: (c) => [c.titre, c.refrain, c.couplets],
    detail: (c) => [c.moments.join(', '), c.utilisations.length ? `dernière utilisation : ${dateLisible(c.utilisations.at(-1)!)}` : 'jamais utilisé'].filter(Boolean).join(' · '),
    versBloc: chantVersBloc,
  },
  textes: {
    titre: 'Choisir un texte',
    indice: 'Titre, contenu, référence',
    champs: (t) => [t.titre, t.contenu, t.reference],
    detail: (t) => [t.type, t.reference, t.annee ? `année ${t.annee}` : ''].filter(Boolean).join(' · '),
    versBloc: texteVersBloc,
  },
  notes: {
    titre: 'Choisir une note',
    indice: 'Titre, contenu, étiquette',
    champs: (n) => [n.titre, n.contenu, n.etiquettes],
    detail: (n) => [n.type, n.etiquettes.join(', ')].filter(Boolean).join(' · '),
    versBloc: noteVersBloc,
  },
};

/** Recherche et résultats d'une collection. Sert à la fenêtre de choix et au volet de l'éditeur. */
export async function listeDeChoix(collection: keyof typeof CHOIX, surChoix: (valeurs: Partial<Bloc>) => void) {
  const cfg = CHOIX[collection] as Choix<Chant | Texte | Note>;
  const fiches: (Chant | Texte | Note)[] = await charger(collection);
  const recherche = h('input', { type: 'search', placeholder: cfg.indice, 'aria-label': 'Rechercher' }) as HTMLInputElement;
  const resultats = h('ul', { class: 'liste-choix' });
  const afficher = () => {
    resultats.replaceChildren();
    const trouves = trier(
      fiches.filter((f) => correspond(recherche.value, ...cfg.champs(f))),
      'nom',
      { nom: (f) => f.titre, ajout: (f) => f.cree, modification: (f) => f.modifie },
    );
    if (!trouves.length) resultats.append(h('li', { class: 'vide' }, fiches.length ? 'Aucun résultat.' : 'La bibliothèque est vide. Ajoutez des fiches depuis l’onglet correspondant.'));
    for (const f of trouves.slice(0, 200))
      resultats.append(
        h('li', {}, h('button', { class: 'ligne-choix', onclick: () => surChoix(cfg.versBloc(f)) }, h('b', {}, f.titre || '(sans titre)'), h('small', {}, cfg.detail(f)))),
      );
  };
  recherche.addEventListener('input', afficher);
  afficher();
  return { titre: cfg.titre, recherche, resultats };
}

export async function choisirDansBibliotheque(collection: keyof typeof CHOIX, surChoix: (valeurs: Partial<Bloc>) => void) {
  let fermer = () => undefined as void;
  const { titre, recherche, resultats } = await listeDeChoix(collection, (valeurs) => {
    surChoix(valeurs);
    fermer();
  });
  fermer = modale(titre, [recherche, resultats], [{ texte: 'Annuler', action: () => undefined }], true);
}
