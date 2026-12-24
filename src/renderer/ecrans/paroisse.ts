// Écran de la paroisse : nom, communes, logo. Une seule paroisse ; les livrets déjà faits ne changent jamais.

import { base } from './bibliotheque';
import { importerImagePerso } from './images';
import { nouvelId } from '../model';
import { enregistrerParoisse, fichesParoisse, nettoyerCommunes, supprimerParoisse } from '../donnees/paroisse';
import type { Paroisse } from '../donnees/types';
import type { ImageBibliotheque } from '../library/images';
import { urlImage } from '../library/images';
import { champ, confirmer, entree, h, informer } from '../ui';

const nouvelleParoisse = (): Paroisse => ({ ...base(), id: nouvelId('paroisse'), nom: '', communes: [], logo: '' });

export async function ecranParoisse(conteneur: HTMLElement, biblio: Map<string, ImageBibliotheque>) {
  let modifiee = false;
  const zone = h('section', { class: 'fiche fiche-seule', 'aria-label': 'Paroisse' });

  const afficher = async (message = '') => {
    modifiee = false;
    const fiches = await fichesParoisse();
    zone.replaceChildren();
    if (fiches.length > 1) return choisir(fiches);
    formulaire(fiches[0] ?? nouvelleParoisse(), !fiches.length);
    if (message) zone.append(h('p', { class: 'fait', role: 'status' }, message));
  };

  /** Fiches d'avant la paroisse unique. */
  const choisir = (fiches: Paroisse[]) => {
    zone.append(
      h('p', {}, h('b', {}, `${fiches.length} paroisses sont enregistrées. `), 'Ambon n’en garde plus qu’une : choisissez laquelle. Vous pourrez ensuite compléter ses communes.'),
      h(
        'ul',
        { class: 'liste-livrets choix-paroisse' },
        ...fiches.map((p) =>
          h(
            'li',
            { class: 'ligne-livret' },
            h('div', { class: 'infos' }, h('b', {}, p.nom), h('small', {}, [p.communes.join(', '), biblio.has(p.logo) ? 'avec logo' : 'sans logo'].filter(Boolean).join(' · '))),
            h(
              'button',
              {
                class: 'principal',
                'aria-label': `Garder ${p.nom}`,
                onclick: async () => {
                  const autres = fiches.filter((x) => x !== p);
                  if (!(await confirmer('Garder cette paroisse', `Garder « ${p.nom} » et supprimer ${autres.map((x) => `« ${x.nom} »`).join(', ')} ? Les livrets déjà faits ne changent pas.`, 'Garder'))) return;
                  for (const x of autres) await supprimerParoisse(x.id);
                  await afficher();
                },
              },
              'Garder celle-ci',
            ),
          ),
        ),
      ),
    );
  };

  const formulaire = (p: Paroisse, nouvelle: boolean) => {
    const changer = () => {
      modifiee = true;
      zone.querySelector('.fait')?.remove();
    };
    const nom = entree(p.nom);
    nom.addEventListener('input', () => {
      p.nom = nom.value;
      changer();
    });

    const zoneCommunes = h('div', { class: 'liste-categories' });
    const dessinerCommunes = (focus = -1) => {
      const lignes = p.communes.map((c, i) => {
        const e = entree(c, { 'aria-label': `Commune ${i + 1}` });
        e.addEventListener('input', () => {
          p.communes[i] = e.value;
          changer();
        });
        e.addEventListener('keydown', (ev) => ev.key === 'Enter' && ajouter());
        const oter = () => {
          p.communes.splice(i, 1);
          changer();
          dessinerCommunes();
        };
        return h('div', { class: 'ligne-champs' }, e, h('button', { 'aria-label': `Supprimer la commune ${c || i + 1}`, onclick: oter }, 'Supprimer'));
      });
      zoneCommunes.replaceChildren(...lignes, h('button', { onclick: () => ajouter() }, '+ Ajouter une commune'));
      if (focus >= 0) lignes[focus].querySelector('input')!.focus();
    };
    const ajouter = () => {
      changer();
      dessinerCommunes(p.communes.push('') - 1);
    };
    dessinerCommunes();

    const zoneLogo = h('div', { class: 'zone-logo' });
    const poserLogo = (id: string) => {
      p.logo = id;
      changer();
      dessinerLogo();
    };
    const dessinerLogo = () => {
      const img = biblio.get(p.logo);
      zoneLogo.replaceChildren(
        img ? h('img', { src: urlImage(img), alt: `Logo de ${p.nom}` }) : h('p', { class: 'vide' }, 'Aucun logo.'),
        h('button', { onclick: () => void importerImagePerso(biblio, 'logo', poserLogo) }, img ? 'Changer le logo' : 'Ajouter le logo'),
        img ? h('button', { onclick: () => poserLogo('') }, 'Supprimer le logo') : '',
      );
    };
    dessinerLogo();

    const enregistrerFiche = async () => {
      if (!p.nom.trim()) return informer('Fiche incomplète', 'Le nom de la paroisse est obligatoire.');
      await enregistrerParoisse({ ...p, nom: p.nom.trim(), communes: nettoyerCommunes(p.communes) });
      await afficher('Paroisse enregistrée.');
    };
    const supprimerFiche = async () => {
      if (!(await confirmer('Supprimer la paroisse', `Supprimer « ${p.nom} », ses communes et son logo ? Les livrets déjà faits gardent leur nom et leur logo.`, 'Supprimer'))) return;
      await supprimerParoisse(p.id);
      await afficher('Paroisse supprimée.');
    };

    zone.append(
      h('p', { class: 'vide' }, 'Le nom et le logo sont repris dans les nouveaux livrets. Les livrets déjà faits gardent les leurs, même si vous changez ou supprimez la paroisse.'),
      champ('Nom', nom),
      h('div', { class: 'champ' }, h('span', { class: 'libelle' }, 'Communes (proposées comme lieu de la messe dans un nouveau livret)'), zoneCommunes),
      h('div', { class: 'champ' }, h('span', { class: 'libelle' }, 'Logo (en haut à gauche de la première page des nouveaux livrets)'), zoneLogo),
      h(
        'div',
        { class: 'actions-fiche' },
        nouvelle ? '' : h('button', { class: 'danger', onclick: () => void supprimerFiche() }, 'Supprimer la paroisse'),
        h('button', { class: 'principal', onclick: () => void enregistrerFiche() }, nouvelle ? 'Enregistrer' : 'Enregistrer les modifications'),
      ),
    );
  };

  conteneur.replaceChildren(h('div', { class: 'ecran-biblio ecran-simple' }, h('div', { class: 'barre-outils' }, h('strong', { class: 'titre-ecran' }, 'Paroisse')), zone));
  await afficher();
  return { quitterSiModifiee: async () => !modifiee || (await confirmer('Modifications non enregistrées', 'Abandonner les modifications de la paroisse ?', 'Abandonner')) };
}
