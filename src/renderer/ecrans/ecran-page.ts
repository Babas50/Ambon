// Écran d'édition sur la page (docs/EDITEUR.md) : barre unique, volet de gauche repliable, pages côte à côte où l'on
// écrit, outils posés dans la marge, pied d'écran. L'état du livret et les actions restent dans editeur.ts.

import type { Bloc, Degrade, EffetsTitre, ImageDansBloc, Livret } from '../model';
import { libellePage, positionPour } from '../model';
import { remplissage } from '../layout/pages';
import { PAGE } from '../layout/rendu';
import { DEGRADES, effetsActifs } from '../layout/titre';
import { videImportant } from '../layout/optimisation';
import type { ResultatPagination } from '../layout/pagination';
import type { ImageBibliotheque } from '../library/images';
import { urlImage } from '../library/images';
import { ESPACE_LARGE, INSECABLE, retablirOriginal } from '../texte/riche';
import { h, icone, ICONES } from '../ui';
import { listeDeChoix } from './choix';
import { EditionPage } from './edition-page';
import { marquesAffichees, sansPerdreLaSelection } from './edition-texte';

export interface OptionsModifier {
  fusion?: string;
  /** Refaire aussi la barre (ou le panneau). */
  panneau?: boolean;
  /** `aucun` : l'appelant refait lui-même les pages. */
  rendu?: 'aucun' | 'maintenant';
}

export interface ReglagesImage {
  placement: HTMLElement;
  largeur: HTMLElement;
  opacite: HTMLElement;
  retirer: () => void;
}

/** Ce que l'écran lit et demande à editeur.ts. */
export interface Hote {
  livret: () => Livret;
  resultat: () => ResultatPagination | null;
  biblio: () => Map<string, ImageBibliotheque>;
  selection: () => string | null;
  image: () => string | null;
  /** Change la sélection, sans rien afficher. */
  selectionner: (blocId: string | null, imageId?: string | null) => void;
  modifier: (fn: (l: Livret) => void, opts?: OptionsModifier) => void;
  /** Modifie sans étape d'annulation ni affichage. */
  ranger: (fn: (l: Livret) => void) => void;
  annuler: () => void;
  retablir: () => void;
  rendre: (barre: boolean) => void;
  reglagesImage: (b: Bloc, img: ImageDansBloc) => ReglagesImage;
  dupliquer: (index: number) => void;
  /** Remplit le bloc vide sélectionné, ou ajoute un bloc après lui. */
  inserer: (type: 'texte' | 'chant', valeurs: Partial<Bloc>) => void;
  ajouterBloc: (type: Bloc['type']) => void;
  changerLogo: (blocId: string) => void;
  miseEnPageAuto: () => void;
  chercherDeLaPlace: () => void;
}

type Volet = 'plan' | 'chants' | 'textes' | 'notes' | 'images';
type Zoom = 'page' | 'largeur' | number;

const VOLETS: [Volet, string][] = [
  ['plan', 'Plan'],
  ['chants', 'Chants'],
  ['textes', 'Textes'],
  ['notes', 'Notes'],
  ['images', 'Images'],
];
const ZOOMS = [0.75, 1, 1.25, 1.5, 2];
const MM = 96 / 25.4;
/** Marges du plateau et espace entre deux pages, en pixels. */
const MARGE_ZONE = 48;
const ESPACE_PAGES = 22;

/** Largeur gagnée quand la poignée avance vers la droite : une image calée à droite grandit vers la gauche, une image centrée des deux côtés. */
function sensPoignee(b: Bloc, img: ImageDansBloc): number {
  const position = positionPour(b, img.position);
  return position.includes('droite') ? -1 : position.includes('gauche') ? 1 : 2;
}

/** Réglages d'affichage gardés d'un livret à l'autre. */
let zoom: Zoom = 1;
let volet: Volet | null = 'plan';

export class EcranPage {
  readonly edition: EditionPage;
  readonly barre = h('div', { class: 'barre-page' });
  readonly rail = h('nav', { class: 'rail', 'aria-label': 'Volets' });
  readonly volet: HTMLElement;
  readonly plan: HTMLElement;
  readonly pied: HTMLElement;
  private readonly voletImages: HTMLElement;
  private readonly planche: HTMLElement;
  private readonly calque: HTMLElement;
  private readonly bibliotheque = h('div', { class: 'volet-biblio' });
  private readonly titreVolet = h('h3', {});
  private readonly droite = h('div', { class: 'reglages-bloc', role: 'toolbar', 'aria-label': 'Réglages du bloc' });
  private readonly chemin = h('span', { class: 'chemin' });
  private readonly etat = h('span', { class: 'etat-pages', 'aria-live': 'polite' });
  private readonly jauges = h('div', { class: 'jauges', role: 'group', 'aria-label': 'Remplissage des pages' });
  private readonly choixZoom = h('select', { 'aria-label': 'Zoom' }) as HTMLSelectElement;
  private readonly zoomReel = h('span', { class: 'zoom-reel' });
  private readonly ajouter: HTMLElement;
  private readonly marques = h('div', { class: 'marques-page', 'aria-hidden': 'true' });
  private readonly nomRangee = h('span', { class: 'nom-rangee' }, 'Bloc');
  private readonly trait = h('div', { class: 'trait-insertion' });
  private readonly poignee = h('div', { class: 'poignee-image', title: 'Glisser pour changer la largeur' });

  constructor(private readonly hote: Hote, plan: HTMLElement[], images: HTMLElement[]) {
    this.planche = h('div', { class: 'planche', contenteditable: 'plaintext-only', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Pages du livret', spellcheck: 'true', lang: 'fr' });
    const bloc = () => hote.livret().blocs.find((b) => b.id === hote.selection());
    // Sans bloc sélectionné, la barre a tout de même besoin d'un texte à décrire.
    const aucun: Bloc = { id: '', type: 'texte', titre: '', texte: '', colonnes: 1, images: [] };
    this.edition = new EditionPage(
      {
        bloc: () => bloc() ?? aucun,
        blocId: () => bloc()?.id ?? null,
        modifier: (fn, fusion) => hote.modifier((l) => fn(l.blocs.find((b) => b.id === hote.selection())!), { fusion, rendu: 'aucun' }),
        ranger: (fn) => hote.ranger((l) => fn(l.blocs.find((b) => b.id === hote.selection())!)),
        annuler: hote.annuler,
        retablir: hote.retablir,
        rendrePages: () => hote.rendre(false),
        entrerDans: (id) => {
          hote.selectionner(id);
          this.marquerSelection();
          this.rendreBarre();
        },
        surCurseur: () => this.placerCalque(),
      },
      this.planche,
    );
    this.ajouter = sansPerdreLaSelection(h('button', { class: 'ajouter-ici principal', title: 'Insérer un chant ou un texte après ce bloc', 'aria-label': 'Insérer après ce bloc', onclick: () => this.ouvrirVolet('chants') }, '+'));
    this.calque = h('div', { class: 'calque' }, this.marques, this.trait, this.edition.outilsCouplet, this.ajouter, this.poignee);
    this.installerPoignee();
    this.barre.append(
      h('div', { class: 'rangee' }, h('span', { class: 'nom-rangee' }, 'Texte'), this.edition.barre),
      h('div', { class: 'rangee' }, this.nomRangee, this.droite),
    );
    this.plan = h('div', { class: 'volet-plan' }, ...plan, h('p', { class: 'vide' }, 'Glissez un bloc pour changer l’ordre. Un clic y mène.'));
    this.voletImages = h('div', { class: 'volet-images' }, ...images);
    this.volet = h(
      'aside',
      { class: 'volet' },
      h('div', { class: 'entete-volet' }, this.titreVolet, h('button', { title: 'Replier le volet', 'aria-label': 'Replier le volet', onclick: () => this.ouvrirVolet(null) }, '«')),
      this.plan,
      this.bibliotheque,
      this.voletImages,
    );
    for (const [v, t] of VOLETS) this.rail.append(h('button', { 'data-volet': v, onclick: () => this.ouvrirVolet(volet === v ? null : v) }, icone(ICONES[v]), t));
    this.choixZoom.append(h('option', { value: 'page' }, 'Page entière'), h('option', { value: 'largeur' }, 'Largeur de l’écran'), ...ZOOMS.map((z) => h('option', { value: String(z) }, z === 1 ? '100 % (taille réelle)' : `${z * 100} %`)));
    this.choixZoom.value = String(zoom);
    this.choixZoom.addEventListener('change', () => {
      const v = this.choixZoom.value;
      zoom = v === 'page' || v === 'largeur' ? v : Number(v);
      this.appliquerZoom();
    });
    this.pied = h('footer', { class: 'pied-editeur' }, this.chemin, this.edition.pied, h('span', { class: 'espace' }), this.etat, this.jauges, this.zoomReel, this.choixZoom);
  }

  /** Pages et outils posés dessus. */
  get plateau(): HTMLElement {
    return h('div', { class: 'plateau' }, this.planche, this.calque);
  }

  /** À appeler une fois l'écran dans le document. */
  demarrer() {
    this.ouvrirVolet(volet);
    new ResizeObserver(() => this.appliquerZoom(false, true)).observe(this.zone);
  }

  private get zone(): HTMLElement {
    return this.planche.closest<HTMLElement>('.apercu')!;
  }

  // ---------- Volet ----------

  ouvrirVolet(v: Volet | null) {
    volet = v;
    this.volet.hidden = !v;
    this.rail.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.volet === v)));
    this.plan.hidden = v !== 'plan';
    this.voletImages.hidden = v !== 'images';
    const collection = v === 'chants' || v === 'textes' || v === 'notes' ? v : null;
    this.bibliotheque.hidden = !collection;
    this.titreVolet.textContent = v ? { plan: 'Plan du livret', chants: 'Insérer un chant', textes: 'Insérer un texte', notes: 'Insérer une note', images: 'Images' }[v] : '';
    if (collection) void this.remplirBibliotheque(collection);
    this.placerCalque();
  }

  private async remplirBibliotheque(collection: 'chants' | 'textes' | 'notes') {
    const type = collection === 'chants' ? 'chant' : 'texte';
    const { recherche, resultats } = await listeDeChoix(collection, (valeurs) => this.hote.inserer(type, valeurs));
    if (volet !== collection) return;
    this.bibliotheque.replaceChildren(
      recherche,
      h('p', { class: 'vide' }, 'Un clic insère à l’endroit du trait doré.'),
      resultats,
      h('button', { onclick: () => this.hote.ajouterBloc(type) }, type === 'chant' ? '+ Chant à écrire soi-même' : '+ Texte à écrire soi-même'),
    );
  }

  // ---------- Barre : bloc ou image ----------

  rendreBarre() {
    const { hote } = this;
    const b = hote.livret().blocs.find((x) => x.id === hote.selection());
    const img = b?.images.find((i) => i.id === hote.image());
    this.edition.barre.inert = !!img;
    this.nomRangee.textContent = img ? 'Image' : 'Bloc';
    this.barre.classList.toggle('sur-image', !!img);
    this.droite.inert = !b;
    if (b && img) this.rendreBarreImage(b, img);
    // Sans sélection, les réglages d'un bloc ordinaire sont montrés, éteints.
    else this.rendreBarreBloc(b ?? hote.livret().blocs.find((x) => x.type !== 'titre') ?? hote.livret().blocs[0]);
  }

  private rendreBarreBloc(b: Bloc | undefined) {
    const { hote } = this;
    if (!b) return this.droite.replaceChildren();
    const index = hote.livret().blocs.indexOf(b);
    const titre = b.type === 'titre';
    const maj = (fn: (x: Bloc) => void) => hote.modifier((l) => fn(l.blocs[index]));
    const bouton = (contenu: Node | string, aide: string, action: () => void, attrs: Record<string, unknown> = {}) =>
      sansPerdreLaSelection(h('button', { title: aide, 'aria-label': aide, onclick: action, ...attrs }, contenu));
    const groupe = (libelle: string, ...e: HTMLElement[]) => h('div', { class: 'groupe-bloc', role: 'group', 'aria-label': libelle }, ...e);
    const deplacer = (vers: number) => hote.modifier((l) => l.blocs.splice(vers, 0, ...l.blocs.splice(index, 1)));
    const colonnes = (n: 1 | 2) =>
      bouton(
        `${n} colonne${n > 1 ? 's' : ''}`,
        `Texte sur ${n} colonne${n > 1 ? 's' : ''}`,
        () =>
          maj((x) => {
            x.colonnes = n;
            x.images.forEach((i) => (i.position = positionPour(x, i.position)));
          }),
        { 'aria-pressed': String(!titre && b.colonnes === n), disabled: titre },
      );
    const logo = b.images.some((i) => hote.biblio().get(i.imageId)?.usage.includes('logo'));
    // Toujours les mêmes boutons, à la même place. Un réglage sans objet pour ce bloc est éteint, jamais retiré.
    this.droite.replaceChildren(
      groupe(
        'Mise en page',
        colonnes(1),
        colonnes(2),
        bouton('Page suivante', 'Ce bloc commence toujours en haut d’une page', () => maj((x) => (x.pageSuivante = !x.pageSuivante || undefined)), { 'aria-pressed': String(!!b.pageSuivante), disabled: titre }),
      ),
      groupe(
        'Ordre et copie',
        bouton('↑', 'Monter le bloc', () => deplacer(index - 1), { disabled: index === 0 }),
        bouton('↓', 'Descendre le bloc', () => deplacer(index + 1), { disabled: index === hote.livret().blocs.length - 1 }),
        bouton(icone(ICONES.dupliquer), 'Dupliquer le bloc', () => hote.dupliquer(index)),
        bouton(
          icone(ICONES.supprimer),
          'Supprimer le bloc',
          () => {
            this.edition.quitter();
            hote.selectionner(null);
            hote.modifier((l) => l.blocs.splice(index, 1));
          },
          { class: 'danger' },
        ),
      ),
      groupe(
        'Autres réglages',
        bouton(titre ? 'Sous-titre' : 'Titre du bloc', titre ? 'Écrire ou modifier le sous-titre' : 'Écrire ou modifier le titre du bloc', () => this.edition.entrerChamp(titre ? 'sousTitre' : 'titre'), { class: 'bouton-titre', 'aria-label': titre ? 'Sous-titre' : 'Titre du bloc' }),
        bouton(
          'Rétablir l’original',
          'Revenir au texte d’avant vos modifications dans ce livret',
          () => {
            this.edition.quitter();
            maj(retablirOriginal);
          },
          { disabled: titre || !b.original, 'aria-label': 'Rétablir l’original', class: 'bouton-original' },
        ),
        bouton('Logo', logo ? 'Changer le logo de la paroisse' : 'Ajouter le logo de la paroisse (bloc de titre)', () => hote.changerLogo(b.id), { disabled: !titre }),
      ),
      this.groupeEffets(b, maj),
      // Les vignettes varient d'un bloc à l'autre : elles sont en bout de rangée. C'est ici qu'on atteint un filigrane.
      ...(b.images.length
        ? [
            groupe(
              'Images du bloc',
              ...b.images.map((i) => {
                const info = hote.biblio().get(i.imageId);
                const nom = info?.titre ?? 'Image introuvable';
                return bouton(info ? h('img', { src: urlImage(info), alt: '' }) : '?', `Régler l’image : ${nom}`, () => this.choisir(b.id, i.id), { class: 'image-du-bloc' });
              }),
            ),
          ]
        : []),
    );
  }

  /** Courbure, relief et dégradé du titre du livret. Le curseur quitte le titre, pour que le résultat se voie. */
  private groupeEffets(b: Bloc, maj: (fn: (x: Bloc) => void) => void): HTMLElement {
    const titre = b.type === 'titre';
    const actifs = titre ? effetsActifs(b.effets) : null;
    const regler = (valeurs: EffetsTitre) => {
      this.edition.quitter();
      this.planche.blur();
      getSelection()?.removeAllRanges();
      maj((x) => (x.effets = { ...x.effets, ...valeurs }));
      this.rendreBarre();
    };
    const courbure = h('input', { type: 'number', min: '0', max: '180', step: '5', disabled: !titre, 'aria-label': 'Courbure du titre, en degrés' }) as HTMLInputElement;
    courbure.value = String(actifs?.courbure ?? 0);
    courbure.addEventListener('change', () => regler({ courbure: Math.min(180, Math.max(0, Number(courbure.value) || 0)) }));
    const degrade = h(
      'select',
      { disabled: !titre, 'aria-label': 'Dégradé du titre' },
      h('option', { value: '' }, 'Sans dégradé'),
      ...Object.entries(DEGRADES).map(([v, d]) => h('option', { value: v }, d.nom)),
    ) as HTMLSelectElement;
    degrade.value = actifs?.degrade ?? '';
    degrade.addEventListener('change', () => regler({ degrade: (degrade.value || undefined) as Degrade | undefined }));
    const relief = h('button', { disabled: !titre, title: 'Donner du relief au titre', 'aria-pressed': String(!!actifs?.relief), onclick: () => regler({ relief: !actifs?.relief }) }, 'Relief');
    return h('div', { class: 'groupe-bloc effets-titre', role: 'group', 'aria-label': 'Effets du titre' }, h('label', {}, 'Courbure', courbure, '°'), relief, degrade);
  }

  /** La frappe ne refait pas la barre : « Rétablir l'original » s'allume dès la première modification. */
  private majOriginal() {
    const b = this.hote.livret().blocs.find((x) => x.id === this.hote.selection());
    const bouton = this.droite.querySelector<HTMLButtonElement>('.bouton-original');
    if (b && bouton) bouton.disabled = b.type === 'titre' || !b.original;
  }

  private rendreBarreImage(b: Bloc, img: ImageDansBloc) {
    const info = this.hote.biblio().get(img.imageId);
    const r = this.hote.reglagesImage(b, img);
    const seul = b.type === 'image';
    const index = this.hote.livret().blocs.indexOf(b);
    const deplacer = (vers: number) => this.hote.modifier((l) => l.blocs.splice(vers, 0, ...l.blocs.splice(index, 1)));
    const petit = (contenu: Node | string, aide: string, action: () => void, inactif = false) =>
      h('button', { title: aide, 'aria-label': aide, disabled: inactif, onclick: action }, contenu);
    this.droite.replaceChildren(
      // Une image seule n'a pas de texte où revenir : sa barre porte l'ordre et la copie du bloc.
      ...(seul
        ? [
            petit('↑', 'Monter le bloc', () => deplacer(index - 1), index === 0),
            petit('↓', 'Descendre le bloc', () => deplacer(index + 1), index === this.hote.livret().blocs.length - 1),
            petit(icone(ICONES.dupliquer), 'Dupliquer le bloc', () => this.hote.dupliquer(index)),
          ]
        : [h('button', { onclick: () => this.choisir(b.id) }, '← Texte')]),
      h('span', { class: 'nom-image', title: info?.titre ?? '' }, h('b', {}, info?.titre ?? 'Image introuvable')),
      h('label', {}, 'Placement', r.placement),
      r.largeur,
      r.opacite,
      h('button', { class: 'danger', onclick: () => this.retirerImage() }, 'Retirer l’image'),
    );
  }

  retirerImage() {
    const { hote } = this;
    const b = hote.livret().blocs.find((x) => x.id === hote.selection());
    const img = b?.images.find((i) => i.id === hote.image());
    if (!b || !img) return;
    const { retirer } = hote.reglagesImage(b, img);
    hote.selectionner(b.type === 'image' ? null : b.id);
    retirer();
  }

  // ---------- Sélection ----------

  /** Va à un bloc (curseur dans son texte) ou à une image. */
  choisir(blocId: string | null, imageId: string | null = null, ecrire = true) {
    this.edition.quitter();
    const vise = this.hote.livret().blocs.find((x) => x.id === blocId);
    if (vise?.type === 'image') imageId ??= vise.images[0]?.id ?? null;
    this.hote.selectionner(blocId, imageId);
    if (!blocId || imageId) {
      this.planche.blur();
      getSelection()?.removeAllRanges();
    }
    this.hote.rendre(true);
    if (!blocId) return;
    const bloc = this.planche.querySelector<HTMLElement>(`.bloc[data-bloc-id="${CSS.escape(blocId)}"]`);
    if (bloc && !imageId) this.montrer(bloc);
    if (ecrire && !imageId) this.edition.entrer();
  }

  private montrer(el: HTMLElement) {
    const vue = this.zone.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < vue.top || Math.min(r.bottom, r.top + vue.height / 2) > vue.bottom) this.zone.scrollTop += r.top - vue.top - 40;
  }

  private marquerSelection() {
    const { hote } = this;
    this.planche.querySelectorAll<HTMLElement>('.bloc').forEach((b) => b.classList.toggle('selectionne', b.dataset.blocId === hote.selection()));
    this.planche.querySelectorAll<HTMLElement>('.image-bloc').forEach((i) => i.classList.toggle('image-selectionnee', i.dataset.imageBloc === hote.image()));
    this.plan.querySelectorAll<HTMLElement>('.liste-blocs li').forEach((li) => li.setAttribute('aria-selected', String(li.dataset.blocId === hote.selection())));
  }

  // ---------- Pages ----------

  /**
   * Une page est affichée à la taille choisie, sans jamais dépasser la largeur visible : on ne défile que de haut en bas.
   * La mesure, elle, se fait toujours à la taille réelle.
   */
  private echelle(): number {
    const max = (this.zone.clientWidth - MARGE_ZONE) / (PAGE.largeurMm * MM);
    const voulue = zoom === 'page' ? (this.zone.clientHeight - 56) / (PAGE.hauteurMm * MM) : zoom === 'largeur' ? max : zoom;
    return Math.max(0.3, Math.min(voulue, max));
  }

  afficherPages(pages: Map<string, HTMLElement>) {
    // Pendant la composition d'un accent, le navigateur tient la page : elle sera refaite juste après.
    if (this.edition.enComposition) return;
    const ecrit = document.activeElement === this.planche;
    this.planche.replaceChildren(
      ...this.hote.resultat()!.pages.map((p) => {
        const enTrop = p.cle.startsWith('x');
        const legende = h('div', { class: `legende${enTrop ? ' en-trop' : ''}` }, enTrop ? `Page en trop ${p.cle.slice(1)}` : libellePage(p.cle));
        legende.contentEditable = 'false';
        return h('div', { class: 'cadre-page', 'data-page': p.cle }, h('div', { class: 'echelle' }, pages.get(p.cle)!), legende);
      }),
    );
    this.appliquerZoom(false);
    this.marquerSelection();
    this.edition.habillerPages();
    if (ecrit) this.edition.reprendre();
    this.majOriginal();
    this.rendrePied();
    this.placerCalque();
    this.placerMarques();
  }

  private appliquerZoom(replacer = true, outils = false) {
    const z = this.echelle();
    // Deux pages de front si elles tiennent, sinon une seule : la suite est toujours dessous.
    const deux = 2 * PAGE.largeurMm * MM * z + ESPACE_PAGES <= this.zone.clientWidth - MARGE_ZONE;
    this.planche.style.gridTemplateColumns = `repeat(${deux ? 2 : 1}, max-content)`;
    const reduit = typeof zoom === 'number' && z < zoom - 0.005;
    this.zoomReel.textContent = reduit ? `Affiché à ${Math.round(z * 100)} % : largeur de l’écran` : '';
    for (const e of this.planche.querySelectorAll<HTMLElement>('.echelle')) {
      e.style.width = `${PAGE.largeurMm * z}mm`;
      e.style.height = `${PAGE.hauteurMm * z}mm`;
      const page = e.firstElementChild as HTMLElement;
      page.style.transform = z === 1 ? '' : `scale(${z})`;
      page.style.transformOrigin = '0 0';
    }
    if (outils) {
      this.placerCalque();
      this.placerMarques();
    }
    if (!replacer) return;
    const r = this.edition.cadreCurseur();
    const bloc = this.planche.querySelector<HTMLElement>('.bloc.selectionne');
    if (r && document.activeElement === this.planche) this.edition.reprendre();
    else if (bloc) this.montrer(bloc);
    this.placerCalque();
    this.placerMarques();
  }

  // ---------- Pied d'écran ----------

  private rendrePied() {
    const r = this.hote.resultat()!;
    const livret = this.hote.livret();
    this.etat.replaceChildren();
    if (r.tient) this.etat.append(h('span', { class: 'ok' }, `Tient sur ${livret.pages} pages${livret.encart ? ' et un encart' : ''}`));
    else {
      const raison = r.pages.some((p) => p.tropPlein) ? 'Un paragraphe est plus haut qu’une page.' : `Dépasse de ${r.pagesEnTrop} page${r.pagesEnTrop > 1 ? 's' : ''}.`;
      this.etat.append(h('span', { class: 'alerte', role: 'alert' }, `${raison} Aucun texte n’est coupé.`), h('button', { class: 'principal', onclick: this.hote.miseEnPageAuto }, 'Mise en page automatique'));
    }
    if (this.planche.querySelector('[data-effet-impossible]'))
      this.etat.append(h('span', { class: 'alerte', role: 'alert' }, 'Titre trop long pour les effets : coupez-le avec Maj+Entrée.'));
    if (!r.tient || videImportant(r)) this.etat.append(h('button', { onclick: this.hote.chercherDeLaPlace }, 'Chercher de la place'));
    this.jauges.replaceChildren(
      ...r.pages.map((p) => {
        const taux = remplissage(p);
        const plein = taux > 1 || p.tropPlein || p.cle.startsWith('x');
        const nom = p.cle.startsWith('x') ? `Page en trop ${p.cle.slice(1)}` : libellePage(p.cle);
        return h(
          'button',
          { title: `${nom} : remplie à ${Math.round(taux * 100)} %`, 'aria-label': `Aller à : ${nom}, remplie à ${Math.round(taux * 100)} %`, onclick: () => this.allerPage(p.cle) },
          p.cle.startsWith('x') ? `+${p.cle.slice(1)}` : p.cle.replace(/^p/, ''),
          h('span', { class: `jauge${plein ? ' pleine' : ''}` }, h('span', { style: `width:${Math.min(100, taux * 100)}%` })),
        );
      }),
    );
  }

  private allerPage(cle: string) {
    const cadre = this.planche.querySelector<HTMLElement>(`[data-page="${cle}"]`)!;
    const vue = this.zone.getBoundingClientRect();
    this.zone.scrollTo({ top: this.zone.scrollTop + cadre.getBoundingClientRect().top - vue.top - 16, behavior: 'smooth' });
  }

  // ---------- Outils posés sur la page ----------

  placerCalque() {
    const origine = this.calque.getBoundingClientRect();
    const { hote } = this;
    const b = hote.livret().blocs.find((x) => x.id === hote.selection());
    const img = b?.images.find((i) => i.id === hote.image());
    this.chemin.textContent = b ? [b.titre.trim() || '(sans titre)', img ? 'Image' : this.edition.endroit()].filter(Boolean).join(' › ') : 'Cliquez dans une page pour écrire.';

    const poser = (el: HTMLElement, x: number, y: number) => {
      el.style.left = `${x - origine.left}px`;
      el.style.top = `${y - origine.top}px`;
    };
    const r = img ? null : this.edition.cadreCurseur();
    this.edition.outilsCouplet.classList.toggle('cache', !r);
    if (r) {
      const page = this.pageA(r);
      // Couplet de la colonne de droite : ses boutons vont dans la marge de droite.
      const aDroite = r.left - page.left > page.width / 2;
      poser(this.edition.outilsCouplet, aDroite ? page.right - 31 : page.left + 6, r.top);
    }

    const derniers = b ? this.planche.querySelectorAll<HTMLElement>(`.bloc[data-bloc-id="${CSS.escape(b.id)}"]`) : this.planche.querySelectorAll<HTMLElement>('.bloc');
    const cadre = derniers[derniers.length - 1]?.getBoundingClientRect();
    this.ajouter.hidden = !b || !cadre || !!img;
    if (cadre) poser(this.ajouter, cadre.right - 12, cadre.bottom - 10);
    const insere = volet === 'chants' || volet === 'textes' || volet === 'notes';
    // Un bloc vide est rempli sur place : pas de trait après lui.
    this.trait.hidden = !insere || !cadre;
    if (cadre) {
      poser(this.trait, cadre.left, cadre.bottom + 4);
      this.trait.style.width = `${cadre.width}px`;
    }

    const el = img && this.planche.querySelector<HTMLElement>(`img[data-image-bloc="${CSS.escape(img.id)}"]`);
    this.poignee.hidden = !el;
    if (el) {
      const c = el.getBoundingClientRect();
      const aGauche = sensPoignee(b!, img!) < 0;
      poser(this.poignee, (aGauche ? c.left : c.right) - 7, c.bottom - 7);
      this.poignee.classList.toggle('a-gauche', aGauche);
    }
  }

  /**
   * Espaces, retours et insécables, dessinés par-dessus la page. Des repères dans le texte lui-même déplaceraient des
   * lettres, donc des coupures de lignes : la page ne serait plus celle de l'impression.
   */
  private placerMarques() {
    this.marques.replaceChildren();
    if (!marquesAffichees()) return;
    const signes: Record<string, string> = { ' ': '·', [INSECABLE]: '°', [ESPACE_LARGE]: '↔', '\n': '↵' };
    const origine = this.calque.getBoundingClientRect();
    const r = document.createRange();
    const poses: HTMLElement[] = [];
    const poser = (signe: string, c: DOMRect | undefined, centre = 0) => {
      if (c) poses.push(h('span', { style: `left:${c.left + centre - origine.left}px;top:${c.top - origine.top + (signe === '·' ? c.height * 0.12 : 0)}px;line-height:${c.height}px;font-size:${c.height * 0.7}px` }, signe));
    };
    for (const p of this.planche.querySelectorAll<HTMLElement>('.corps p')) {
      const textes = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      let t: Text | null = null;
      while (textes.nextNode()) {
        t = textes.currentNode as Text;
        for (const m of t.data.matchAll(/[ \u00a0\u2003\n]/g)) {
          r.setStart(t, m.index);
          r.setEnd(t, m.index + 1);
          const c = r.getClientRects()[0];
          poser(signes[m[0]], c, m[0] === '\n' ? 0 : (c?.width ?? 0) / 2 - 2);
        }
      }
      // Un paragraphe coupé continue plus loin : sa marque de fin est sur son dernier morceau.
      const suite = [...this.planche.querySelectorAll<HTMLElement>(`.bloc[data-bloc-id="${CSS.escape(p.closest<HTMLElement>('.bloc')!.dataset.blocId!)}"] .corps p[data-p="${p.dataset.p}"]`)].at(-1);
      if (suite && suite !== p) continue;
      if (!t) continue;
      r.setStart(t, t.length);
      r.collapse(true);
      poser('¶', r.getClientRects()[0]);
    }
    this.marques.append(...poses);
  }

  private pageA(r: DOMRect): DOMRect {
    const pages = [...this.planche.querySelectorAll('.echelle')].map((e) => e.getBoundingClientRect());
    return pages.find((p) => r.left >= p.left - 1 && r.left < p.right && r.top >= p.top - 1 && r.top < p.bottom) ?? pages[0];
  }

  /** Coin de l'image sélectionnée : change sa largeur. */
  private installerPoignee() {
    let depart: { x: number; blocId: string; id: string; largeur: number; px: number; sens: number } | null = null;
    this.poignee.addEventListener('pointerdown', (e) => {
      const { hote } = this;
      const b = hote.livret().blocs.find((x) => x.id === hote.selection());
      const img = b?.images.find((i) => i.id === hote.image());
      const el = img && this.planche.querySelector<HTMLElement>(`img[data-image-bloc="${CSS.escape(img.id)}"]`);
      if (!b || !img || !el) return;
      e.preventDefault();
      this.poignee.setPointerCapture(e.pointerId);
      depart = { x: e.clientX, blocId: b.id, id: img.id, largeur: img.largeur, px: el.getBoundingClientRect().width, sens: sensPoignee(b, img) };
    });
    this.poignee.addEventListener('pointermove', (e) => {
      if (!depart) return;
      const d = depart;
      const px = d.px + (e.clientX - d.x) * d.sens;
      const largeur = Math.round(Math.min(100, Math.max(8, (d.largeur * px) / d.px)));
      const actuelle = this.hote.livret().blocs.find((b) => b.id === d.blocId)?.images.find((i) => i.id === d.id);
      if (!actuelle || actuelle.largeur === largeur) return;
      this.hote.modifier(
        (l) => {
          l.blocs.find((b) => b.id === d.blocId)!.images.find((i) => i.id === d.id)!.largeur = largeur;
        },
        { fusion: `largeur-${d.id}`, rendu: 'maintenant', panneau: false },
      );
    });
    const fin = () => {
      if (depart) this.rendreBarre();
      depart = null;
    };
    this.poignee.addEventListener('pointerup', fin);
    this.poignee.addEventListener('pointercancel', fin);
  }
}
