// Édition du texte d'un bloc : barre de mise en forme et tout le texte d'un seul tenant (docs/MISE-EN-FORME.md).
// Une seule zone de saisie, un élément par couplet ou paragraphe, leur nom dans la marge.
// Le navigateur gère la frappe dans un paragraphe ; tout le reste (style, effacements, coupures, collage, retours
// à la ligne) passe par le modèle, qui refait ensuite la zone.

import { avis, menuContextuel } from '../menu';
import type { Bloc, Paragraphe, Segment, StyleTexte } from '../model';
import { habiller, habillerParagraphe, RETRAIT_MM } from '../layout/rendu';
import {
  appliquerStyle,
  compacter,
  couper,
  depuisTexte,
  ecrireParagraphes,
  effacer,
  ESPACE_LARGE,
  estVide,
  extraire,
  INSECABLE,
  motAutour,
  nomParagraphe,
  paragraphesEdition,
  remplacer,
  retablirOriginal,
  styleCommun,
  styleDe,
  TAILLES,
  texteDe,
  type Etendue,
  type Place,
} from '../texte/riche';
import { h, icone, ICONES, modale } from '../ui';

export interface LiensEdition {
  /** Bloc à jour (l'objet change à chaque annulation). */
  bloc: () => Bloc;
  /** Modifie le bloc avec historique, sans refaire le panneau. */
  modifier: (fn: (b: Bloc) => void, fusion?: string) => void;
  annuler: () => void;
  retablir: () => void;
}

/** Texte d'une fiche de bibliothèque : pas de « retiré », noms et boutons propres à la fiche. */
export interface TexteDeFiche {
  nommer: (paras: Paragraphe[], i: number) => string;
  /** Boutons du bas, pour le couplet ou paragraphe du curseur. */
  boutons: (paras: Paragraphe[], i: number) => HTMLElement[];
}

type Bascule = 'gras' | 'italique' | 'souligne' | 'barre' | 'rouge';

const INTERLIGNES = { valeurs: [1.15, 1.5, 2], min: 0.8, max: 3 };

const ICONES_BARRE = {
  gauche: 'M2 3.500H14M2 8H9M2 12.500H12',
  centre: 'M2 3.500H14M4.500 8H11.500M3 12.500H13',
  droite: 'M2 3.500H14M7 8H14M4 12.500H14',
  moins: 'M2 3H14M8 6.500H14M8 9.500H14M2 13H14M4.800 6L2 8L4.800 10',
  plus: 'M2 3H14M8 6.500H14M8 9.500H14M2 13H14M2 6L4.800 8L2 10',
};

const nombre = (v: number) => String(v).replace('.', ',');

/** Réglages d'affichage gardés quand on change de bloc. */
let marques = false;
export const marquesAffichees = () => marques;
/** Découpe un texte en rendant visibles les espaces, retours et insécables. */
function marquer(texte: string): (string | HTMLElement)[] {
  return texte
    .split(/([ \u00a0\u2003\n])/)
    .filter((m) => m)
    .map((m) => {
      const type = { ' ': 'espace', [INSECABLE]: 'insecable', [ESPACE_LARGE]: 'large', '\n': 'retour' }[m];
      return type ? h('span', { class: `marque-${type}` }, m) : m;
    });
}

/** Édition affichée : une seule à la fois, l'écoute de la sélection est commune. */
let courante: EditionTexte | null = null;
document.addEventListener('selectionchange', () => courante?.lireSelection());

export class EditionTexte {
  readonly barre: HTMLElement;
  readonly boutonOriginal: HTMLElement;
  /** Élément où l'on écrit : une zone à part, ou les pages du livret (edition-page.ts). */
  protected readonly zone: HTMLElement;
  /** ↑ ↓ ✕ du couplet du curseur, posés sur la marge. */
  protected readonly outils = h('div', { class: 'outils-para', role: 'group', hidden: true });
  /** Texte et marge. */
  readonly texte: HTMLElement;
  /** Aide, couplets retirés à remettre, boutons des fiches. */
  readonly pied = h('div', { class: 'pied-texte' });
  /** Dernière sélection dans le texte, gardée quand on clique ailleurs. */
  protected curseur: Etendue | null = null;
  /** Style choisi sans sélection : il s'applique à ce qui sera tapé à cette position. */
  protected enAttente: { place: Place; style: Partial<Record<keyof StyleTexte, unknown>> } | null = null;
  /** Ligne vide laissée au milieu d'un couplet par Entrée : elle le sépare en deux dès que le curseur la quitte sans l'avoir remplie. */
  protected ligneVide: Place | null = null;
  /** Couplets choisis au début d'un accent composé : le navigateur les fusionne à sa façon, le modèle refait le remplacement. */
  private aComposer: Etendue | null = null;
  private boutons = new Map<string, HTMLButtonElement>();
  private readonly interligne = this.listeInterligne();
  private taille = h('output', { class: 'valeur', 'aria-label': 'Taille du texte' });

  constructor(protected readonly liens: LiensEdition, precedente: EditionTexte | null = null, private readonly fiche: TexteDeFiche | null = null, pages: HTMLElement | null = null) {
    this.zone = pages ?? h('div', { class: 'saisie', contenteditable: 'plaintext-only', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true', lang: 'fr' });
    this.texte = pages ?? h('div', { class: 'texte-suivi' }, this.zone, this.outils);
    // Après une annulation, le panneau est refait : on garde la place du curseur.
    if (precedente) this.curseur = precedente.curseur;
    this.barre = this.construireBarre();
    this.boutonOriginal = this.bouton('original', 'Rétablir l’original', 'Revenir au texte d’avant vos modifications dans ce livret', () => {
      this.liens.modifier(retablirOriginal);
      this.curseur = null;
      this.rendre();
    });
    // Sur les pages, les champs de la classe dérivée ne sont pas encore prêts : c'est elle qui démarre.
    if (pages) return;
    this.demarrer();
    this.rendre();
  }

  protected demarrer() {
    courante = this;
    this.ecouter();
    // La hauteur des lignes change avec la largeur : les boutons de la marge suivent leur couplet.
    new ResizeObserver(() => this.placerOutils()).observe(this.zone);
  }

  /** Paragraphe imprimé où se trouve le curseur (`paragraphes`, texte/riche.ts) et place dans son texte. */
  passage(): { para: number; pos: number } | null {
    if (!this.curseur) return null;
    const { para, pos } = this.curseur.fin;
    const imprime = (p: Paragraphe) => !p.retire && !!texteDe(p).trim();
    const paras = this.paras();
    const avant = paras.slice(0, para).filter(imprime).length;
    // Couplet encore vide : rien n'est imprimé, on reste sur le précédent.
    return paras[para] && imprime(paras[para]) ? { para: avant, pos } : { para: Math.max(0, avant - 1), pos: Infinity };
  }

  /** À appeler une fois le texte dans la page : replace le curseur. */
  reprendre() {
    if (this.curseur) this.placerCurseur();
  }

  /** Place le curseur dans le texte : à sa dernière position, sinon au début. */
  entrer() {
    this.curseur ??= { debut: { para: this.visibles()[0], pos: 0 }, fin: { para: this.visibles()[0], pos: 0 } };
    this.placerCurseur();
  }

  /** Refait le texte après un changement venu d'ailleurs (annulation, bouton de fiche). */
  rafraichir() {
    this.enAttente = this.ligneVide = null;
    this.rendre();
    this.reprendre();
  }

  // ---------- Modèle ----------

  /** Paragraphes du bloc, avec au moins un paragraphe où écrire. */
  protected paras(): Paragraphe[] {
    const p = paragraphesEdition(this.liens.bloc());
    return p.some((x) => !x.retire) ? p : [...p, { segments: [] }];
  }

  protected visibles(paras = this.paras()): number[] {
    return paras.flatMap((p, i) => (p.retire ? [] : [i]));
  }

  protected nom(paras: Paragraphe[], i: number): string {
    return this.fiche ? this.fiche.nommer(paras, i) : nomParagraphe(this.liens.bloc(), paras, i);
  }

  protected modifier(fn: (paras: Paragraphe[]) => void, fusion?: string) {
    this.ligneVide = null;
    this.liens.modifier((b) => {
      const paras: Paragraphe[] = structuredClone(this.paras());
      fn(paras);
      ecrireParagraphes(b, paras);
    }, fusion);
  }

  /** Modification suivie d'un nouvel affichage, curseur à la place renvoyée par `fn`. */
  protected changer(fn: (paras: Paragraphe[]) => Place) {
    let place!: Place;
    this.modifier((paras) => (place = fn(paras)));
    this.enAttente = null;
    this.curseur = { debut: place, fin: place };
    this.rendre();
    this.placerCurseur();
  }

  /** Parties de texte visées par une commande de style : la sélection, sinon le mot sous le curseur. */
  protected cibles(paras: Paragraphe[]): [Paragraphe, number, number][] {
    const c = this.curseur;
    if (!c || !paras[c.debut.para]) return [];
    if (estVide(c)) {
      const p = paras[c.debut.para];
      const mot = motAutour(p, c.debut.pos);
      return mot ? [[p, ...mot]] : [];
    }
    return this.parasChoisis(paras).map((i) => [paras[i], i === c.debut.para ? c.debut.pos : 0, i === c.fin.para ? c.fin.pos : texteDe(paras[i]).length]);
  }

  /** Indices des couplets ou paragraphes touchés par la sélection. */
  private parasChoisis(paras: Paragraphe[]): number[] {
    const c = this.curseur;
    return c ? this.visibles(paras).filter((i) => i >= c.debut.para && i <= c.fin.para) : [];
  }

  private styleActuel(): StyleTexte {
    const paras = this.paras();
    const segments = this.cibles(paras).flatMap(([p, a, b]) => extraire(p.segments, a, b));
    if (segments.length) return styleCommun({ segments }, 0, Infinity);
    const c = this.curseur;
    const p = c && paras[c.debut.para];
    return p ? ({ ...styleCommun(p, c.debut.pos, c.debut.pos), ...this.enAttente?.style } as StyleTexte) : {};
  }

  protected styler(style: Partial<Record<keyof StyleTexte, unknown>>) {
    if (this.cibles(this.paras()).length) {
      this.modifier((paras) => this.cibles(paras).forEach((c) => appliquerStyle(...c, style)));
      this.rendre();
      this.placerCurseur();
    } else if (this.curseur) {
      this.enAttente = { place: this.curseur.debut, style: { ...this.enAttente?.style, ...style } };
      this.placerCurseur();
    }
    this.majBarre();
  }

  protected basculer(cle: Bascule) {
    this.styler({ [cle]: this.styleActuel()[cle] ? undefined : true });
  }

  private changerTaille(pas: number) {
    const t = this.styleActuel().taille ?? 100;
    this.styler({ taille: Math.min(TAILLES.max, Math.max(TAILLES.min, t + pas)) });
  }

  private reglerParagraphe(fn: (p: Paragraphe) => void) {
    this.modifier((paras) => this.parasChoisis(paras).forEach((i) => fn(paras[i])));
    this.rendre();
    this.placerCurseur();
  }

  /** Écrit un texte à la place de la sélection. */
  protected inserer(texte: string, ou: Etendue | null = this.curseur) {
    if (!ou) return;
    this.changer((paras) => {
      const { para, pos } = ou.debut;
      if (ou.fin.para === para) remplacer(paras[para], pos, ou.fin.pos, texte);
      else {
        effacer(paras, ou);
        remplacer(paras[para], pos, pos, texte);
      }
      return { para, pos: pos + texte.length };
    });
  }

  /** Entrée : retour à la ligne. Sur une ligne déjà vide, la suite devient un nouveau couplet ou paragraphe. */
  protected entree() {
    const c = this.curseur;
    if (!c) return;
    const { para, pos } = c.debut;
    const vide = estVide(c);
    const t = texteDe(this.paras()[para]);
    if (vide && !t) return;
    if (vide && pos === 0)
      // Au début d'un couplet : une place s'ouvre avant lui.
      return this.changer((paras) => (paras.splice(para, 0, { segments: [] }), { para: para + 1, pos: 0 }));
    if (vide && t[pos - 1] === '\n') return this.changer((paras) => (couper(paras, para, pos - 1, t[pos] === '\n' ? pos + 1 : pos), { para: para + 1, pos: 0 }));
    this.inserer('\n');
    const suite = texteDe(this.paras()[para]);
    if (suite[pos + 1] === '\n') this.ligneVide = { para, pos: pos + 1 };
  }

  /** Le curseur a quitté une ligne laissée vide : elle sépare deux couplets, comme annoncé sous le texte. */
  protected finirLigneVide() {
    const v = this.ligneVide;
    const c = this.curseur;
    if (!v || !c || (estVide(c) && c.debut.para === v.para && c.debut.pos === v.pos)) return;
    this.modifier((paras) => couper(paras, v.para, v.pos - 1, v.pos + 1));
    const suivre = (p: Place): Place => (p.para > v.para ? { ...p, para: p.para + 1 } : p.para === v.para && p.pos > v.pos ? { para: p.para + 1, pos: p.pos - v.pos - 1 } : p);
    this.curseur = { debut: suivre(c.debut), fin: suivre(c.fin) };
    this.rendre();
    this.placerCurseur();
  }

  /** Collage : une ligne vide dans le texte collé commence un nouveau couplet ou paragraphe. */
  protected coller(brut: string) {
    const c = this.curseur;
    if (!c || !brut) return;
    if (!/\n[ \t]*\r?\n/.test(brut.trim())) return this.inserer(brut.replace(/\r\n/g, '\n'));
    const nouveaux = depuisTexte(brut);
    this.changer((paras) => {
      effacer(paras, c);
      const { para, pos } = c.debut;
      couper(paras, para, pos, pos);
      const [avant, apres] = paras.slice(para, para + 2);
      const suite = [avant, ...nouveaux, apres].filter((x) => texteDe(x).trim());
      paras.splice(para, 2, ...suite);
      const fin = para + suite.length - 1 - (texteDe(apres).trim() ? 1 : 0);
      return { para: fin, pos: texteDe(paras[fin]).length };
    });
  }

  /** Ctrl+Entrée : sépare le couplet à l'endroit du curseur ; les blancs autour disparaissent. */
  protected couperIci() {
    const c = this.curseur;
    if (!c) return;
    this.changer((paras) => {
      const { para, pos } = c.debut;
      const t = texteDe(paras[para]);
      couper(paras, para, t.slice(0, pos).replace(/[ \t\n]+$/, '').length, t.length - t.slice(pos).replace(/^[ \t\n]+/, '').length);
      return { para: para + 1, pos: 0 };
    });
  }

  /** Retour arrière au début d'un couplet, ou Suppr à la fin : les deux couplets se rejoignent, sur une nouvelle ligne. */
  protected rejoindre(sens: -1 | 1) {
    const c = this.curseur!.debut;
    const visibles = this.visibles();
    const k = visibles.indexOf(c.para);
    const [i, j] = sens < 0 ? [visibles[k - 1], c.para] : [c.para, visibles[k + 1]];
    if (i === undefined || j === undefined) return;
    this.changer((paras) => {
      const longueur = texteDe(paras[i]).length;
      const vide = !longueur || !texteDe(paras[j]).length;
      paras[i].segments = compacter([...paras[i].segments, ...(vide ? [] : [{ texte: '\n' }]), ...paras[j].segments]);
      paras.splice(j, 1);
      return { para: i, pos: longueur + (vide || sens > 0 ? 0 : 1) };
    });
  }

  private supprimerPara(i: number) {
    this.modifier((paras) => {
      if (!this.fiche && texteDe(paras[i]).trim()) paras[i].retire = true;
      else paras.splice(i, 1);
    });
    this.curseur = null;
    this.rendre();
  }

  private deplacerPara(i: number, vers: number) {
    this.changer((paras) => (paras.splice(vers, 0, ...paras.splice(i, 1)), { para: vers, pos: 0 }));
  }

  // ---------- Affichage ----------

  protected rendre() {
    const paras = this.paras();
    const c = this.curseur;
    if (c && [c.debut, c.fin].some(({ para }) => !paras[para] || paras[para].retire)) this.curseur = null;
    const defilement = conteneurDefilant(this.texte);
    const haut = defilement?.scrollTop ?? 0;
    this.zone.setAttribute('aria-label', this.liens.bloc().type === 'chant' ? 'Paroles' : 'Texte');
    this.zone.replaceChildren(...this.visibles(paras).map((i) => this.elementPara(paras[i], i)));
    if (defilement) defilement.scrollTop = haut;
    this.majMarge(true);
    this.majBarre();
  }

  private elementPara(p: Paragraphe, i: number): HTMLElement {
    const el = h('div', { class: `para${marques ? ' marques' : ''}`, 'data-para': String(i) });
    habillerParagraphe(el, p);
    // Le nom, dans la marge, ne suit pas le retrait du paragraphe.
    el.style.setProperty('--retrait', `${(p.retrait ?? 0) * RETRAIT_MM}mm`);
    for (const s of p.segments) {
      const span = h('span', { 'data-style': JSON.stringify(styleDe(s)) });
      habiller(span, s);
      if (marques) span.append(...marquer(s.texte));
      else span.textContent = s.texte;
      el.append(span);
    }
    // Un retour final n'est visible (et le curseur ne peut s'y poser) que s'il est suivi d'une ligne.
    if (!p.segments.length || texteDe(p).endsWith('\n')) el.append(h('br'));
    return el;
  }

  protected elementDe(i: number): HTMLElement | null {
    return this.zone.querySelector<HTMLElement>(`.para[data-para="${i}"]`);
  }

  /** Noms dans la marge, boutons du couplet du curseur et bas du texte. */
  protected majMarge(refaire = false) {
    const paras = this.paras();
    for (const el of this.zone.querySelectorAll<HTMLElement>('.para')) {
      const nom = this.nom(paras, Number(el.dataset.para));
      if (el.dataset.nom !== nom) {
        el.dataset.nom = nom;
        refaire = true;
      }
    }
    const i = this.curseur?.debut.para;
    this.zone.querySelectorAll<HTMLElement>('.para').forEach((el) => el.classList.toggle('actif', Number(el.dataset.para) === i));
    if (refaire || this.outils.dataset.para !== String(i)) this.refaireOutils(paras, i);
    this.placerOutils();
  }

  private refaireOutils(paras: Paragraphe[], i: number | undefined) {
    this.outils.dataset.para = String(i);
    this.outils.hidden = i === undefined;
    const chant = this.liens.bloc().type === 'chant';
    const boutonsFiche: HTMLElement[] = [];
    if (i !== undefined) {
      const nom = this.nom(paras, i);
      const visibles = this.visibles(paras);
      const k = visibles.indexOf(i);
      const outil = (texte: string, titre: string, inactif: boolean, action: () => void, classe = '') =>
        sansPerdreLaSelection(h('button', { class: classe, title: titre, 'aria-label': `${titre} : ${nom}`, disabled: inactif, onclick: action }, texte));
      this.outils.replaceChildren(
        outil('↑', 'Monter', k === 0, () => this.deplacerPara(i, visibles[k - 1])),
        outil('↓', 'Descendre', k === visibles.length - 1, () => this.deplacerPara(i, visibles[k + 1])),
        outil('✕', 'Supprimer', visibles.length === 1 && !texteDe(paras[i]), () => this.supprimerPara(i), 'danger'),
      );
      boutonsFiche.push(...(this.fiche?.boutons(paras, i) ?? []).map(sansPerdreLaSelection));
    }
    const retires = paras.flatMap((p, k) =>
      p.retire
        ? [
            h(
              'span',
              { class: 'retire' },
              `${this.nom(paras, k)} retiré`,
              h('button', { 'aria-label': `Remettre : ${this.nom(paras, k)}`, onclick: () => (this.modifier((ps) => delete ps[k].retire), this.rendre()) }, 'Remettre'),
            ),
          ]
        : [],
    );
    this.pied.replaceChildren(h('span', { class: 'aide-saisie' }, `Ligne vide : nouveau ${chant ? 'couplet' : 'paragraphe'}.`), ...boutonsFiche, ...retires);
  }

  protected placerOutils() {
    const el = this.outils.hidden ? null : this.elementDe(Number(this.outils.dataset.para));
    if (el) this.outils.style.top = `${el.offsetTop + 19}px`;
  }

  // ---------- Saisie ----------

  protected ecouter() {
    const z = this.zone;
    z.addEventListener('focusin', () => (courante = this));
    z.addEventListener('beforeinput', (e) => this.avantSaisie(e));
    z.addEventListener('input', (e) => {
      if (!(e as InputEvent).isComposing) this.apresSaisie();
    });
    z.addEventListener('compositionstart', () => this.debutComposition());
    z.addEventListener('compositionend', (e) => this.finComposition(e.data));
    z.addEventListener('paste', (e) => {
      e.preventDefault();
      this.lireSelection();
      this.coller(e.clipboardData?.getData('text/plain') ?? '');
    });
    const copier = (e: ClipboardEvent) => {
      e.preventDefault();
      this.lireSelection();
      const texte = this.texteChoisi();
      if (texte) e.clipboardData?.setData('text/plain', texte);
      return !!texte;
    };
    z.addEventListener('copy', copier);
    z.addEventListener('cut', (e) => copier(e) && this.inserer(''));
    z.addEventListener('drop', (e) => e.preventDefault());
    z.addEventListener('keydown', (e) => this.raccourci(e));
    z.addEventListener('contextmenu', (e) => this.ouvrirMenu(e));
    for (const type of ['keyup', 'pointerup'] as const)
      z.addEventListener(type, () => {
        this.lireSelection();
        this.finirLigneVide();
      });
  }

  /** Vrai si l'on sait où couper et coller. */
  protected aUnCurseur(): boolean {
    return !!this.curseur;
  }

  /** Clic droit dans le texte : couper, copier, coller. */
  private ouvrirMenu(e: MouseEvent) {
    e.preventDefault();
    if ((e.target as Element).closest('img, .filigrane, .frise')) return;
    this.lireSelection();
    if (!this.aUnCurseur()) return;
    const rien = !this.texteChoisi();
    // La touche « menu » du clavier ne donne pas de position : le menu s'ouvre alors au curseur.
    const r = e.clientX || e.clientY ? null : getSelection()?.getRangeAt(0).getBoundingClientRect();
    menuContextuel(r?.left ?? e.clientX, r?.bottom ?? e.clientY, [
      // `execCommand` passe par les mêmes écouteurs `cut` et `copy` que le clavier.
      { texte: 'Couper', raccourci: 'Ctrl+X', inactif: rien, action: () => void document.execCommand('cut') },
      { texte: 'Copier', raccourci: 'Ctrl+C', inactif: rien, action: () => void document.execCommand('copy') },
      {
        texte: 'Coller',
        raccourci: 'Ctrl+V',
        action: () =>
          void navigator.clipboard.readText().then(
            (texte) => {
              if (!texte) return;
              this.lireSelection();
              this.coller(texte);
            },
            () => avis('Coller impossible depuis le menu : utilisez Ctrl+V.'),
          ),
      },
    ]);
  }

  protected debutComposition() {
    this.lireSelection();
    const c = this.curseur;
    this.aComposer = c && c.debut.para !== c.fin.para ? c : null;
  }

  protected finComposition(texte: string) {
    const ou = this.aComposer;
    this.aComposer = null;
    if (ou) this.inserer(texte, ou);
    else this.apresSaisie();
  }

  protected texteChoisi(): string {
    return this.curseur && !estVide(this.curseur) ? this.cibles(this.paras()).map(([p, a, b]) => texteDe(p).slice(a, b)).join('\n\n') : '';
  }

  protected avantSaisie(e: InputEvent) {
    // `selectionchange` arrive après coup : relire la position avant d'agir.
    this.lireSelection();
    const c = this.curseur;
    const agir = (action: () => void) => {
      e.preventDefault();
      action();
    };
    switch (e.inputType) {
      case 'insertParagraph':
      case 'insertLineBreak':
        return agir(() => this.entree());
      case 'historyUndo':
        return agir(this.liens.annuler);
      case 'historyRedo':
        return agir(this.liens.retablir);
      case 'formatBold':
        return agir(() => this.basculer('gras'));
      case 'formatItalic':
        return agir(() => this.basculer('italique'));
      case 'formatUnderline':
        return agir(() => this.basculer('souligne'));
      case 'insertCompositionText': // accents composés : non annulable, relu après coup
        return;
    }
    if (!c) return;
    const plage = e.getTargetRanges()[0];
    const visee = estVide(c) && plage ? this.etendue(plage) : c;
    if (e.inputType.startsWith('delete')) {
      if (estVide(c)) {
        const sens = e.inputType.endsWith('Forward') ? 1 : -1;
        if (c.debut.pos === (sens < 0 ? 0 : texteDe(this.paras()[c.debut.para]).length)) return agir(() => this.rejoindre(sens));
        // Portée inconnue (mot en fin de ligne) : le navigateur efface, le texte est relu ensuite.
        if (!plage) return;
        if (!visee || estVide(visee)) return e.preventDefault();
        const reste = visee.debut.para === visee.fin.para && texteDe(this.paras()[c.debut.para]).length > visee.fin.pos - visee.debut.pos;
        if (reste) return;
      }
      return agir(() => this.inserer('', visee));
    }
    // Frappe ou correction à la place d'un passage : par le modèle, pour que les couplets restent entiers.
    const texte = e.data ?? e.dataTransfer?.getData('text/plain');
    if (visee && !estVide(visee) && texte) agir(() => this.inserer(texte, visee));
  }

  /** Relit le texte après une frappe. Si le navigateur a changé la structure (accent composé sur plusieurs couplets), elle est refaite. */
  protected apresSaisie() {
    const attente = this.enAttente;
    this.enAttente = null;
    const ici = this.lireEtendue()?.fin ?? null;
    const visibles = this.visibles();
    const noeuds = Array.from(this.zone.childNodes);
    const sain = noeuds.length === visibles.length && noeuds.every((n, k) => n instanceof HTMLElement && n.classList.contains('para') && n.dataset.para === String(visibles[k]));
    if (!sain) {
      const lus = new Map<number, Segment[]>();
      let dernier = visibles[0];
      for (const n of noeuds) {
        const para = n instanceof HTMLElement ? n.dataset.para : undefined;
        if (para) dernier = Number(para);
        lus.set(dernier, [...(lus.get(dernier) ?? []), ...(lus.has(dernier) && para ? [{ texte: '\n' }] : []), ...this.lireSegments(n)]);
      }
      if (!lus.size) lus.set(dernier, []);
      const place = ici && lus.has(ici.para) ? ici : null;
      this.changer((paras) => {
        const gardes = paras.flatMap((p, i) => (p.retire ? [p] : lus.has(i) ? [{ ...p, segments: compacter(lus.get(i)!) }] : []));
        const para = place ? paras.slice(0, place.para).filter((p, i) => p.retire || lus.has(i)).length : gardes.findIndex((p) => !p.retire);
        paras.splice(0, paras.length, ...gardes);
        return { para, pos: Math.min(place?.pos ?? 0, texteDe(gardes[para]).length) };
      });
      return;
    }
    const i = ici?.para ?? this.curseur?.debut.para ?? visibles[0];
    const segments = compacter(this.lireSegments(this.elementDe(i)!));
    const stylee = attente && ici && attente.place.para === i && ici.pos > attente.place.pos;
    this.modifier((paras) => {
      paras[i].segments = segments;
      if (stylee) appliquerStyle(paras[i], attente.place.pos, ici.pos, attente.style);
    }, `saisie-${this.liens.bloc().id}-${i}`);
    if (ici) this.curseur = { debut: ici, fin: ici };
    // Refaire le paragraphe seulement si la frappe native ne suffit pas : style en attente, marques, paragraphe vidé, retour final.
    const p = this.paras()[i];
    if (attente || marques || !segments.length || texteDe(p).endsWith('\n')) {
      this.elementDe(i)!.replaceWith(this.elementPara(p, i));
      this.placerCurseur();
    }
    this.majMarge();
    this.majBarre();
  }

  private lireSegments(racine: Node): Segment[] {
    if (racine instanceof Text) return [{ texte: racine.data }];
    const textes = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
    const segments: Segment[] = [];
    while (textes.nextNode()) {
      const n = textes.currentNode as Text;
      const style = n.parentElement!.closest<HTMLElement>('[data-style]')?.dataset.style;
      segments.push({ ...(style ? (JSON.parse(style) as StyleTexte) : {}), texte: n.data });
    }
    return segments;
  }

  protected raccourci(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const action = {
      g: () => this.basculer('gras'),
      b: () => this.basculer('gras'),
      i: () => this.basculer('italique'),
      u: () => this.basculer('souligne'),
      enter: () => this.couperIci(),
      ' ': e.shiftKey ? () => this.inserer(INSECABLE) : undefined,
    }[e.key.toLowerCase()];
    if (!action) return;
    e.preventDefault();
    action();
  }

  // ---------- Sélection ----------

  private place(n: Node, decalage: number): Place | null {
    if (!this.zone.contains(n)) return null;
    if (n === this.zone) {
      const suivant = this.zone.children[decalage] as HTMLElement | undefined;
      if (suivant) return { para: Number(suivant.dataset.para), pos: 0 };
      const dernier = this.zone.lastElementChild as HTMLElement | null;
      return dernier?.dataset.para ? { para: Number(dernier.dataset.para), pos: dernier.textContent!.length } : null;
    }
    const el = (n instanceof Element ? n : n.parentElement)?.closest<HTMLElement>('.para');
    if (!el) return null;
    const r = document.createRange();
    r.selectNodeContents(el);
    r.setEnd(n, decalage);
    return { para: Number(el.dataset.para), pos: r.toString().length };
  }

  private etendue(r: AbstractRange): Etendue | null {
    const debut = this.place(r.startContainer, r.startOffset);
    const fin = this.place(r.endContainer, r.endOffset);
    if (!debut || !fin) return null;
    // Triple clic : le navigateur va jusqu'au début du couplet suivant, qui n'est pas choisi.
    if (fin.para > debut.para && fin.pos === 0) {
      const avant = this.visibles().filter((i) => i < fin.para).pop()!;
      return { debut, fin: { para: avant, pos: texteDe(this.paras()[avant]).length } };
    }
    return { debut, fin };
  }

  private lireEtendue(): Etendue | null {
    const s = getSelection();
    return s?.rangeCount ? this.etendue(s.getRangeAt(0)) : null;
  }

  /** Suit la sélection. Hors du texte (listes de la barre, autre champ), la dernière sélection reste la cible. */
  lireSelection() {
    const e = this.lireEtendue();
    if (!e) return;
    this.curseur = e;
    const a = this.enAttente?.place;
    // Pendant une frappe, la position avance avant l'événement de saisie : le style attend encore.
    if (a && (!estVide(e) || e.debut.para !== a.para || e.debut.pos < a.pos || e.debut.pos > a.pos + 1)) this.enAttente = null;
    this.majMarge();
    this.majBarre();
  }

  protected placerCurseur() {
    const c = this.curseur;
    if (!c || !this.zone.isConnected) return;
    const borne = ({ para, pos }: Place): [Node, number] | null => {
      const el = this.elementDe(para);
      if (!el) return null;
      const textes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let reste = pos;
      let dernier: Text | null = null;
      while (textes.nextNode()) {
        dernier = textes.currentNode as Text;
        if (reste <= dernier.length) return [dernier, reste];
        reste -= dernier.length;
      }
      return dernier ? [dernier, dernier.length] : [el, 0];
    };
    const debut = borne(c.debut);
    const fin = borne(c.fin);
    if (!debut || !fin) return;
    this.zone.focus({ preventScroll: true });
    getSelection()!.setBaseAndExtent(...debut, ...fin);
    this.montrerCurseur();
    this.majMarge();
  }

  /** Fait défiler juste assez pour voir la ligne du curseur : un paragraphe peut être plus haut que la fenêtre. */
  protected montrerCurseur() {
    const cadre = conteneurDefilant(this.texte)?.getBoundingClientRect();
    const r = getSelection()!.getRangeAt(0).cloneRange();
    r.collapse(false);
    // Dans un paragraphe vide, le curseur n'a pas de rectangle : celui du paragraphe convient.
    const ligne = r.getClientRects()[0] ?? this.elementDe(this.curseur!.fin.para)!.getBoundingClientRect();
    if (!cadre) return;
    const marge = 8;
    if (ligne.bottom > cadre.bottom - marge) conteneurDefilant(this.texte)!.scrollTop += ligne.bottom - cadre.bottom + marge;
    else if (ligne.top < cadre.top + marge) conteneurDefilant(this.texte)!.scrollTop -= cadre.top - ligne.top + marge;
  }

  // ---------- Barre ----------

  private bouton(cle: string, contenu: Node | string, titre: string, action: () => void, classe = '') {
    const b = sansPerdreLaSelection(h('button', { class: classe, title: titre, 'aria-label': titre, onclick: action }, contenu));
    this.boutons.set(cle, b);
    return b;
  }

  private construireBarre(): HTMLElement {
    const groupe = (libelle: string, ...e: HTMLElement[]) => h('div', { class: 'groupe-barre', role: 'group', 'aria-label': libelle }, h('small', { 'aria-hidden': 'true' }, libelle), h('div', {}, ...e));
    const b = this.bouton.bind(this);
    const lettre = (balise: 'b' | 'i' | 'u' | 's', t: string) => h(balise, {}, t);
    const aligner = (a: Paragraphe['alignement']) => () => this.reglerParagraphe((p) => (a ? (p.alignement = a) : delete p.alignement));
    const retrait = (pas: number) => () => this.reglerParagraphe((p) => (p.retrait = Math.min(8, Math.max(0, (p.retrait ?? 0) + pas)) || undefined));
    const pastille = (classe: string, t: string) => h('span', { class: 'couleur' }, h('span', { class: `pastille ${classe}` }), t);
    return h(
      'div',
      { class: 'barre-forme', role: 'toolbar', 'aria-label': 'Mise en forme du texte' },
      h(
        'div',
        { class: 'ligne-barre' },
        groupe(
          'Style',
          b('gras', lettre('b', 'G'), 'Gras (Ctrl+G)', () => this.basculer('gras'), 'lettre'),
          b('italique', lettre('i', 'I'), 'Italique (Ctrl+I)', () => this.basculer('italique'), 'lettre'),
          b('souligne', lettre('u', 'S'), 'Souligné (Ctrl+U)', () => this.basculer('souligne'), 'lettre'),
          b('barre', lettre('s', 'ab'), 'Barré', () => this.basculer('barre'), 'lettre'),
        ),
        groupe('Taille', b('plus-petit', '−', 'Plus petit', () => this.changerTaille(-TAILLES.pas)), this.taille, b('plus-grand', '+', 'Plus grand', () => this.changerTaille(TAILLES.pas))),
        groupe('Couleur', b('noir', pastille('noir', 'Noir'), 'Texte noir', () => this.styler({ rouge: undefined })), b('rouge', pastille('rouge', 'Rouge'), 'Texte rouge, pour les rubriques', () => this.styler({ rouge: true }))),
        // Visible seulement dans la fenêtre flottante, qui peut couvrir les boutons de l'éditeur.
        Object.assign(groupe('Historique', b('annuler', icone(ICONES.annuler), 'Annuler (Ctrl+Z)', this.liens.annuler), b('retablir', icone(ICONES.retablir), 'Rétablir (Ctrl+Y)', this.liens.retablir)), { className: 'groupe-barre historique-fenetre' }),
      ),
      h(
        'div',
        { class: 'ligne-barre' },
        groupe('Alignement', b('gauche', icone(ICONES_BARRE.gauche), 'Aligner à gauche', aligner(undefined)), b('centre', icone(ICONES_BARRE.centre), 'Centrer', aligner('centre')), b('droite', icone(ICONES_BARRE.droite), 'Aligner à droite', aligner('droite'))),
        groupe('Retrait', b('retrait-moins', icone(ICONES_BARRE.moins), 'Diminuer le retrait', retrait(-1)), b('retrait-plus', icone(ICONES_BARRE.plus), 'Augmenter le retrait', retrait(1))),
        groupe(
          'Interligne',
          this.interligne,
        ),
        groupe(
          'Affichage',
          b('marques', h('span', {}, '¶', h('span', { class: 'mot' }, ' Marques')), 'Afficher les espaces, retours et insécables (jamais imprimés)', () => {
            marques = !marques;
            this.rendre();
            this.placerCurseur();
          }),
        ),
        // En dernier : ce bouton n'apparaît que sur d'anciens passages et ne doit décaler aucun autre.
        groupe(
          'Espace',
          b('espaces', 'Retirer l’espace ajouté', 'Ce passage garde un espace avant ou après réglé dans une version précédente : revenir à l’espace normal', () =>
            this.reglerParagraphe((p) => {
              delete p.avant;
              delete p.apres;
            }),
          ),
        ),
        groupe('Insérer', b('saut', 'Saut de ligne', 'Saut de ligne (Entrée)', () => this.entree())),
      ),
    );
  }

  private listeInterligne(): HTMLSelectElement {
    const s = h('select', { 'aria-label': 'Interligne' }) as HTMLSelectElement;
    const appliquer = (v: number | undefined) => this.reglerParagraphe((p) => (v === undefined ? delete p.interligne : (p.interligne = v)));
    s.addEventListener('change', () => {
      if (s.value !== 'libre') return appliquer(s.value === '' ? undefined : Number(s.value));
      this.majBarre();
      this.demanderInterligne(appliquer);
    });
    return s;
  }

  private demanderInterligne(appliquer: (v: number) => void) {
    const { min, max } = INTERLIGNES;
    const saisie = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Interligne' }) as HTMLInputElement;
    const aide = h('p', { class: 'aide' }, `Entre ${nombre(min)} et ${nombre(max)}.`);
    modale('Interligne', [saisie, aide], [
      { texte: 'Annuler', action: () => undefined },
      {
        texte: 'Appliquer',
        principal: true,
        action: () => {
          const v = Number(saisie.value.trim().replace(',', '.'));
          if (!saisie.value.trim() || !(v >= min && v <= max)) {
            aide.classList.add('erreur');
            return false;
          }
          appliquer(v);
        },
      },
    ]);
  }

  protected majBarre() {
    const c = this.curseur;
    const p = c ? this.paras()[c.debut.para] : undefined;
    const style = this.styleActuel();
    const presse = (cle: string, v: boolean) => this.boutons.get(cle)!.setAttribute('aria-pressed', String(v));
    for (const cle of ['gras', 'italique', 'souligne', 'barre', 'rouge'] as const) presse(cle, !!p && !!style[cle]);
    presse('noir', !!p && !style.rouge);
    presse('gauche', !!p && !p.alignement);
    presse('centre', p?.alignement === 'centre');
    presse('droite', p?.alignement === 'droite');
    presse('marques', marques);
    this.taille.textContent = `${style.taille ?? 100} %`;
    const v = p?.interligne;
    const { valeurs } = INTERLIGNES;
    const toutes = v !== undefined && !valeurs.includes(v) ? [...valeurs, v].sort((x, y) => x - y) : valeurs;
    this.interligne.replaceChildren(
      h('option', { value: '' }, 'Simple'),
      ...toutes.map((x) => h('option', { value: String(x) }, x === 2 ? 'Double' : nombre(x))),
      h('option', { value: 'libre' }, 'Valeur libre…'),
    );
    this.interligne.value = v === undefined ? '' : String(v);
    this.interligne.disabled = !p;
    for (const [cle, b] of this.boutons) b.disabled = !['marques', 'annuler', 'retablir'].includes(cle) && !p;
    this.boutons.get('espaces')!.hidden = !p?.avant && p?.apres === undefined;
    this.boutons.get('original')!.disabled = !this.liens.bloc().original;
  }
}

/** Le clic sur un bouton ne doit pas faire perdre la sélection du texte. */
export function sansPerdreLaSelection<T extends HTMLElement>(b: T): T {
  b.addEventListener('mousedown', (e) => e.preventDefault());
  return b;
}

/** Élément qui fait défiler le texte : panneau, fenêtre flottante ou fiche. */
function conteneurDefilant(el: HTMLElement): HTMLElement | null {
  return el.closest<HTMLElement>('.corps-panneau, .fiche-import, .fiche');
}
