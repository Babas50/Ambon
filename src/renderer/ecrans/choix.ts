// Choix d'un chant ou d'un texte de la bibliothèque pour remplir un bloc du livret.

import type { Bloc } from '../model';
import { charger } from '../donnees/depot';
import { correspond, trier } from '../donnees/recherche';
import type { Chant, Texte } from '../donnees/types';
import { dateLisible, h, modale } from '../ui';

export function texteDuChant(c: Chant): string {
  const morceaux: string[] = [];
  if (c.refrain.trim()) morceaux.push(`R/ ${c.refrain.trim()}`);
  c.couplets.filter((x) => x.trim()).forEach((x, i) => morceaux.push(/^\d+[.)]/.test(x.trim()) ? x.trim() : `${i + 1}. ${x.trim()}`));
  return morceaux.join('\n\n');
}

export function chantVersBloc(c: Chant): Partial<Bloc> {
  return { titre: c.titre, texte: texteDuChant(c), riche: undefined, original: undefined, auteurs: c.auteurs, cote: c.cote, source: c.source, droits: c.droits, origine: { collection: 'chants', id: c.id } };
}

export function texteVersBloc(t: Texte): Partial<Bloc> {
  const titre = t.reference ? `${t.titre} (${t.reference})` : t.titre;
  return { titre, texte: t.contenu, riche: undefined, original: undefined, source: t.source, droits: t.droits, origine: { collection: 'textes', id: t.id } };
}

export async function choisirDansBibliotheque(collection: 'chants' | 'textes', surChoix: (valeurs: Partial<Bloc>) => void) {
  const fiches = collection === 'chants' ? await charger('chants') : await charger('textes');
  const recherche = h('input', { type: 'search', placeholder: collection === 'chants' ? 'Titre, paroles, auteur, cote' : 'Titre, contenu, référence', 'aria-label': 'Rechercher' }) as HTMLInputElement;
  const resultats = h('ul', { class: 'liste-choix' });
  let fermer = () => undefined as void;
  const afficher = () => {
    resultats.replaceChildren();
    const trouves = trier(
      fiches.filter((f) =>
        collection === 'chants'
          ? correspond(recherche.value, (f as Chant).titre, (f as Chant).refrain, (f as Chant).couplets, (f as Chant).auteurs, (f as Chant).cote)
          : correspond(recherche.value, (f as Texte).titre, (f as Texte).contenu, (f as Texte).reference),
      ),
      'nom',
      { nom: (f) => f.titre, ajout: (f) => f.cree, modification: (f) => f.modifie },
    );
    if (!trouves.length) resultats.append(h('li', { class: 'vide' }, fiches.length ? 'Aucun résultat.' : 'La bibliothèque est vide. Ajoutez des fiches depuis l’onglet correspondant.'));
    for (const f of trouves.slice(0, 200)) {
      const detail =
        collection === 'chants'
          ? [(f as Chant).moments.join(', '), (f as Chant).cote, (f as Chant).utilisations.length ? `dernière utilisation : ${dateLisible((f as Chant).utilisations.at(-1)!)}` : 'jamais utilisé'].filter(Boolean).join(' · ')
          : [(f as Texte).type, (f as Texte).reference, (f as Texte).annee ? `année ${(f as Texte).annee}` : ''].filter(Boolean).join(' · ');
      resultats.append(
        h(
          'li',
          {},
          h(
            'button',
            {
              class: 'ligne-choix',
              onclick: () => {
                surChoix(collection === 'chants' ? chantVersBloc(f as Chant) : texteVersBloc(f as Texte));
                fermer();
              },
            },
            h('b', {}, f.titre || '(sans titre)'),
            h('small', {}, detail),
          ),
        ),
      );
    }
  };
  recherche.addEventListener('input', afficher);
  afficher();
  fermer = modale(collection === 'chants' ? 'Choisir un chant' : 'Choisir un texte', [recherche, resultats], [{ texte: 'Annuler', action: () => undefined }], true);
}
