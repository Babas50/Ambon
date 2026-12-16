// Bibliothèque des paroisses : nom, commune, logo.

import { nouvelId } from '../model';
import type { Paroisse } from '../donnees/types';
import type { ImageBibliotheque } from '../library/images';
import { urlImage } from '../library/images';
import { champ, entree, h } from '../ui';
import { base, ecranBibliotheque } from './bibliotheque';
import { importerImagePerso } from './images';

export function nouvelleParoisse(): Paroisse {
  return { ...base(), id: nouvelId('paroisse'), nom: '', commune: '', logo: '' };
}

export function ecranParoisses(conteneur: HTMLElement, biblio: Map<string, ImageBibliotheque>) {
  return ecranBibliotheque<Paroisse>(conteneur, {
    collection: 'paroisses',
    titre: 'Paroisses',
    libelleAjout: 'Ajouter une paroisse',
    rechercheIndice: 'Rechercher : nom, commune',
    nouvelle: nouvelleParoisse,
    nom: (p) => p.nom,
    detail: (p) => [p.commune, p.logo ? 'logo' : 'sans logo'].filter(Boolean).join(' · '),
    champsRecherche: (p) => [p.nom, p.commune],
    filtres: [],
    tris: ['nom', 'ajout', 'modification'],
    valider: (p) => (p.nom.trim() ? undefined : 'Le nom de la paroisse est obligatoire.'),
    formulaire: (p, changer) => {
      const texte = (valeur: string, maj: (v: string) => void) => {
        const el = entree(valeur);
        el.addEventListener('input', () => {
          maj(el.value);
          changer();
        });
        return el;
      };
      const zoneLogo = h('div', { class: 'zone-logo' });
      const dessinerLogo = () => {
        const img = p.logo ? biblio.get(p.logo) : undefined;
        zoneLogo.replaceChildren(
          img ? h('img', { src: urlImage(img), alt: `Logo de ${p.nom}` }) : h('p', { class: 'vide' }, 'Aucun logo.'),
          h(
            'button',
            {
              onclick: () =>
                importerImagePerso(biblio, 'logo', (id) => {
                  p.logo = id;
                  changer();
                  dessinerLogo();
                }),
            },
            img ? 'Changer le logo' : 'Ajouter le logo',
          ),
          img
            ? h(
                'button',
                {
                  onclick: () => {
                    p.logo = '';
                    changer();
                    dessinerLogo();
                  },
                },
                'Retirer le logo',
              )
            : '',
        );
      };
      dessinerLogo();
      return [
        champ('Nom', texte(p.nom, (v) => (p.nom = v))),
        champ('Commune', texte(p.commune, (v) => (p.commune = v))),
        h('div', { class: 'champ' }, h('span', { class: 'libelle' }, 'Logo (placé en haut à gauche de la première page des livrets de cette paroisse)'), zoneLogo),
      ];
    },
  });
}
