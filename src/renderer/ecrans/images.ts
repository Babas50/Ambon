// Bibliothèque des images : fonds original d'Ambon et images importées (logo, photos de la paroisse).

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
function formulaireImage(img: Partial<ImageBibliotheque>) {
  const titre = entree(img.titre ?? '');
  const usage = liste(USAGES, img.usage?.[0] ?? 'illustration');
  const themes = entree((img.theme ?? []).join(', '), { placeholder: 'Séparés par des virgules' });
  return {
    champs: [
      champ('Titre', titre),
      h('div', { class: 'ligne-champs' }, champ('Usage', usage), champ('Thèmes', themes)),
    ],
    appliquer: (i: ImageBibliotheque) => {
      i.titre = titre.value.trim() || 'Image';
      i.usage = [usage.value as Usage];
      i.theme = themes.value.split(',').map((x) => x.trim()).filter(Boolean);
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
  const form = formulaireImage({ titre: logo ? 'Logo de la paroisse' : f.name.replace(/\.[^.]+$/, ''), usage: [usage] });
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
  const etat = { recherche: '', usage: '', orientation: '', origine: '', theme: '' };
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

  const remplirChoix = () => {
    const c = new Intl.Collator('fr', { sensitivity: 'base' });
    const themes = [...new Set([...biblio.values()].flatMap((i) => i.theme))].sort(c.compare);
    remplirListe(choixTheme, [choixTous('Thème'), ...themes.map((t) => [t, t] as const)], etat.theme);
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
          correspond(etat.recherche, i.titre, i.theme) &&
          (!etat.usage || i.usage.includes(etat.usage as Usage)) &&
          (!etat.orientation || orientation(i) === etat.orientation) &&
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
    const form = formulaireImage(i);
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
  const recherche = h('input', { type: 'search', placeholder: 'Rechercher : titre, thème', 'aria-label': 'Rechercher' }) as HTMLInputElement;
  recherche.addEventListener('input', () => {
    etat.recherche = recherche.value;
    afficher();
  });
  choixTheme.addEventListener('change', () => {
    etat.theme = choixTheme.value;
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
  fiche.append(h('p', { class: 'vide' }, 'Choisissez une image pour la modifier ou la supprimer.'));
  afficher();
}
