// Bibliothèque des images : fonds original d'Ambon et images importées (logo, photos de la paroisse).
// Chaque image porte sa source, son auteur et sa licence.

import { nouvelId } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { charger } from '../donnees/depot';
import { oublierLogo } from '../donnees/paroisse';
import { enregistrerImageFonds, enregistrerImagesPerso, lireFichierImage, masquerImage, supprimerImagePerso, urlImage } from '../library/images';
import { choixTous, correspond, normaliser } from '../donnees/recherche';
import { champ, choisirFichier, confirmer, entree, h, informer, liste, modale, remplirListe } from '../ui';

type Usage = ImageBibliotheque['usage'][number];
const USAGES: [Usage, string][] = [
  ['illustration', 'Illustration'],
  ['filigrane', 'Filigrane'],
  ['ornement', 'Ornement'],
  ['logo', 'Logo'],
];

function orientation(i: ImageBibliotheque) {
  return i.ratio > 1.15 ? 'paysage' : i.ratio < 0.87 ? 'portrait' : 'carree';
}

/** Formulaire d'une image ; renvoie les champs et une fonction qui applique les valeurs. */
function formulaireImage(img: Partial<ImageBibliotheque>, logo: boolean, fonds = false) {
  const titre = entree(img.titre ?? '');
  const source = entree(img.source ?? (logo ? 'Paroisse' : ''));
  const auteur = entree(img.auteur ?? (logo ? 'Paroisse' : ''));
  const licence = entree(img.licence ?? (logo ? 'Usage réservé à la paroisse' : ''));
  const usage = liste(USAGES, img.usage?.[0] ?? 'illustration');
  const themes = entree((img.theme ?? []).join(', '), { placeholder: 'Séparés par des virgules' });
  const credit = h('input', { type: 'checkbox', checked: !!img.creditObligatoire }) as HTMLInputElement;
  return {
    champs: [
      champ('Titre', titre),
      h('div', { class: 'ligne-champs' }, champ('Usage', usage), champ('Thèmes', themes)),
      // La source, l'auteur et la licence du fonds Ambon sont des faits : ils s'affichent sans se modifier.
      ...(fonds
        ? []
        : [
            h('div', { class: 'ligne-champs' }, champ('Source', source), champ('Auteur', auteur)),
            champ('Licence ou autorisation', licence),
            h('label', { class: 'case' }, credit, ' Crédit obligatoire dans le livret'),
          ]),
    ],
    appliquer: (i: ImageBibliotheque) => {
      i.titre = titre.value.trim() || 'Image';
      i.source = source.value.trim();
      i.auteur = auteur.value.trim();
      i.licence = licence.value.trim();
      i.usage = [usage.value as Usage];
      i.theme = themes.value.split(',').map((x) => x.trim()).filter(Boolean);
      i.creditObligatoire = credit.checked;
    },
  };
}

/** Import d'une image personnelle. `surFin` reçoit l'identifiant de l'image enregistrée. */
export async function importerImagePerso(biblio: Map<string, ImageBibliotheque>, usage: Usage, surFin?: (id: string) => void) {
  const f = await choisirFichier('image/png,image/jpeg,image/svg+xml,.png,.jpg,.jpeg,.svg');
  if (!f) return;
  let lu: Awaited<ReturnType<typeof lireFichierImage>>;
  try {
    lu = await lireFichierImage(f);
  } catch {
    return informer('Image illisible', 'Ce fichier n’est pas une image PNG, JPEG ou SVG lisible.');
  }
  const logo = usage === 'logo';
  const form = formulaireImage({ titre: logo ? 'Logo de la paroisse' : f.name.replace(/\.[^.]+$/, ''), usage: [usage] }, logo);
  const taille = lu.pixels ? `${lu.pixels.largeur} × ${lu.pixels.hauteur} pixels` : 'image vectorielle, nette à toute taille';
  modale(logo ? 'Logo de la paroisse' : 'Importer une image', [h('img', { src: lu.donnees, alt: '', class: 'apercu-import' }), h('p', { class: 'vide' }, taille), ...form.champs], [
    { texte: 'Annuler', action: () => undefined },
    {
      texte: 'Enregistrer',
      principal: true,
      action: async () => {
        const img: ImageBibliotheque = {
          id: nouvelId('perso'),
          titre: '',
          fichier: f.name,
          theme: [],
          usage: [usage],
          ratio: lu.ratio,
          auteur: '',
          source: '',
          licence: '',
          urlLicence: '',
          creditObligatoire: false,
          dateAjout: new Date().toISOString().slice(0, 10),
          pixels: lu.pixels,
          perso: true,
          donnees: lu.donnees,
        };
        form.appliquer(img);
        await enregistrerImagesPerso(biblio, [img]);
        surFin?.(img.id);
      },
    },
  ]);
}

export function ecranImages(conteneur: HTMLElement, biblio: Map<string, ImageBibliotheque>) {
  const etat = { recherche: '', usage: '', orientation: '', licence: '', origine: '', theme: '' };
  let courante: ImageBibliotheque | null = null;
  const grille = h('div', { class: 'grille-biblio' });
  const fiche = h('section', { class: 'fiche' });
  const compte = h('span', { class: 'compte' });
  const remettre = h('button', {
    hidden: true,
    onclick: async () => {
      for (const i of [...biblio.values()]) if (i.masquee) await masquerImage(biblio, i, false);
      afficher();
    },
  });

  const choixTheme = h('select', { 'aria-label': 'Thème' }) as HTMLSelectElement;
  const choixLicence = h('select', { 'aria-label': 'Licence' }) as HTMLSelectElement;

  const remplirChoix = () => {
    const c = new Intl.Collator('fr', { sensitivity: 'base' });
    const themes = [...new Set([...biblio.values()].flatMap((i) => i.theme))].sort(c.compare);
    const licences = [...new Set([...biblio.values()].map((i) => i.licence).filter(Boolean))].sort(c.compare);
    remplirListe(choixTheme, [choixTous('Thème'), ...themes.map((t) => [t, t] as const)], etat.theme);
    remplirListe(choixLicence, [choixTous('Licence', true), ...licences.map((t) => [t, t] as const)], etat.licence);
  };

  const afficher = () => {
    remplirChoix();
    const tout = [...biblio.values()].filter((i) => !i.masquee);
    const masquees = biblio.size - tout.length;
    remettre.hidden = !masquees;
    remettre.textContent = `Remettre les images supprimées (${masquees})`;
    const visibles = tout
      .filter(
        (i) =>
          correspond(etat.recherche, i.titre, i.theme, i.source, i.auteur) &&
          (!etat.usage || i.usage.includes(etat.usage as Usage)) &&
          (!etat.orientation || orientation(i) === etat.orientation) &&
          (!etat.licence || i.licence === etat.licence) &&
          (!etat.theme || i.theme.includes(etat.theme)) &&
          (!etat.origine || (etat.origine === 'perso') === !!i.perso),
      )
      .sort((a, b) => normaliser(a.titre).localeCompare(normaliser(b.titre)));
    compte.textContent = `${visibles.length} / ${tout.length}`;
    grille.replaceChildren(
      ...visibles.map((i) =>
        h(
          'button',
          { class: `vignette${i.id === courante?.id ? ' choisie' : ''}`, onclick: () => ouvrir(i) },
          h('img', { src: urlImage(i), alt: '' }),
          h('span', {}, i.titre),
        ),
      ),
    );
  };

  const ouvrir = (i: ImageBibliotheque) => {
    courante = i;
    fiche.replaceChildren();
    const taille = i.pixels ? `${i.pixels.largeur} × ${i.pixels.hauteur} pixels (nette jusqu’à ${Math.round((i.pixels.largeur / 150) * 25.4)} mm de large)` : 'Vectorielle : nette à toute taille';
    fiche.append(h('img', { src: urlImage(i), alt: i.titre, class: 'apercu-fiche' }), h('p', { class: 'vide' }, taille));
    const form = formulaireImage(i, i.usage.includes('logo'), !i.perso);
    if (!i.perso)
      fiche.append(
        h(
          'dl',
          { class: 'meta' },
          ...(
            [
              ['Source', i.source],
              ['Auteur', i.auteur],
              ['Licence', i.licence],
            ] as const
          ).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
        ),
      );
    const supprimerImage = async () => {
      const utilisee = !i.perso || (await charger('livrets')).some((f) => f.livret.blocs.some((b) => b.images.some((x) => x.imageId === i.id)));
      const suite = utilisee ? 'Les livrets qui l’utilisent la gardent, et vous pourrez la remettre.' : 'Aucun livret ne l’utilise : elle est effacée.';
      if (!(await confirmer('Supprimer l’image', `Supprimer « ${i.titre} » ? ${suite}`, 'Supprimer'))) return;
      await oublierLogo(i.id);
      if (!utilisee) await supprimerImagePerso(biblio, i.id);
      else await masquerImage(biblio, i, true);
      courante = null;
      fiche.replaceChildren(h('p', { class: 'vide' }, 'Image supprimée.'));
      afficher();
    };
    const enregistrerImage = async () => {
      const modifiee = { ...i };
      form.appliquer(modifiee);
      if (i.perso) await enregistrerImagesPerso(biblio, [modifiee]);
      else await enregistrerImageFonds(biblio, modifiee);
      ouvrir(modifiee);
    };
    fiche.append(
      ...form.champs,
      h('div', { class: 'actions-fiche' }, h('button', { class: 'danger', onclick: () => void supprimerImage() }, 'Supprimer'), h('button', { class: 'principal', onclick: () => void enregistrerImage() }, 'Enregistrer les modifications')),
    );
    afficher();
  };

  const filtre = (cle: keyof typeof etat, options: [string, string][], libelle: string, feminin = false) => {
    const s = liste([choixTous(libelle, feminin), ...options], '', { 'aria-label': `Filtrer : ${libelle}` });
    s.addEventListener('change', () => {
      etat[cle] = s.value;
      afficher();
    });
    return s;
  };
  const recherche = h('input', { type: 'search', placeholder: 'Rechercher : mot-clé, source, auteur', 'aria-label': 'Rechercher' }) as HTMLInputElement;
  recherche.addEventListener('input', () => {
    etat.recherche = recherche.value;
    afficher();
  });
  choixTheme.addEventListener('change', () => {
    etat.theme = choixTheme.value;
    afficher();
  });
  choixLicence.addEventListener('change', () => {
    etat.licence = choixLicence.value;
    afficher();
  });

  conteneur.replaceChildren(
    h(
      'div',
      { class: 'ecran-biblio' },
      h(
        'div',
        { class: 'barre-outils' },
        h('strong', { class: 'titre-ecran' }, 'Bibliothèque des images'),
        h('span', { class: 'espace' }),
        remettre,
        h(
          'button',
          {
            class: 'principal',
            onclick: () =>
              importerImagePerso(biblio, 'illustration', (id) => {
                afficher();
                ouvrir(biblio.get(id)!);
              }),
          },
          'Importer une image',
        ),
      ),
      h(
        'div',
        { class: 'barre-filtres' },
        recherche,
        choixTheme,
        filtre('usage', USAGES, 'Usage'),
        filtre(
          'orientation',
          [
            ['portrait', 'Portrait'],
            ['paysage', 'Paysage'],
            ['carree', 'Carrée'],
          ],
          'Orientation',
          true,
        ),
        choixLicence,
        filtre(
          'origine',
          [
            ['fonds', 'Fonds Ambon'],
            ['perso', 'Mes images'],
          ],
          'Origine',
          true,
        ),
        compte,
      ),
      h('div', { class: 'corps-biblio' }, h('div', { class: 'colonne-liste' }, grille), fiche),
    ),
  );
  fiche.append(h('p', { class: 'vide' }, 'Choisissez une image pour la modifier, la supprimer ou voir sa licence.'));
  afficher();
}
