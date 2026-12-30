// Écriture directement sur les pages du livret (docs/EDITEUR.md).
// Les pages sont le rendu imprimé : un paragraphe peut y être coupé entre deux colonnes ou deux pages. Le navigateur
// n'y écrit donc jamais lui-même. Chaque frappe est interceptée, appliquée au modèle, puis les pages sont refaites et
// le curseur replacé. Seuls les accents composés passent d'abord par le navigateur ; le modèle reprend ensuite la main.

import type { Bloc, Paragraphe } from '../model';
import { habiller, habillerParagraphe } from '../layout/rendu';
import { appliquerStyle, couper, ecrireParagraphes, effacer, estVide, remplacer, texteDe, type Etendue, type Place } from '../texte/riche';
import { h } from '../ui';
import { EditionTexte, type LiensEdition } from './edition-texte';

/** Lignes d'un bloc hors du texte : le titre et, pour le bloc titre, le sous-titre. */
type Cle = 'titre' | 'sousTitre';
interface Champ {
  cle: Cle;
  debut: number;
  fin: number;
}
type Lieu = (Place & { cle?: undefined }) | { cle: Cle; pos: number };

export interface LiensPage extends LiensEdition {
  /** Bloc sélectionné, ou null. */
  blocId: () => string | null;
  /** Le curseur est entré dans un autre bloc : le sélectionner sans refaire les pages. */
  entrerDans: (blocId: string) => void;
  /** Modifie le bloc sans étape d'annulation ni nouvel affichage (ménage invisible sur la page). */
  ranger: (fn: (b: Bloc) => void) => void;
  /** Refait les pages tout de suite. */
  rendrePages: () => void;
  /** Le curseur a changé de place. */
  surCurseur: () => void;
}

const imprime = (p: Paragraphe) => !p.retire && !!texteDe(p).trim();
const segments = new Intl.Segmenter('fr', { granularity: 'grapheme' });

/** Étendue effacée par une commande du clavier, dans un texte et à partir du curseur. Null : commande inconnue. */
function portee(commande: string, t: string, pos: number): [number, number] | null {
  const avant = t.slice(0, pos);
  const apres = t.slice(pos);
  switch (commande) {
    case 'deleteContentBackward':
    case 'deleteContent':
      return [pos - ([...segments.segment(avant)].at(-1)?.segment.length ?? 0), pos];
    case 'deleteContentForward':
      return [pos, pos + ([...segments.segment(apres)][0]?.segment.length ?? 0)];
    case 'deleteWordBackward':
      return [pos - (/(?:[\p{L}\p{N}]+|[^\p{L}\p{N}\s]+|^)\s*$/u.exec(avant)?.[0].length ?? 0), pos];
    case 'deleteWordForward':
      return [pos, pos + (/^\s*(?:[\p{L}\p{N}]+|[^\p{L}\p{N}\s]+|$)/u.exec(apres)?.[0].length ?? 0)];
    default:
      return null;
  }
}

export class EditionPage extends EditionTexte {
  protected declare readonly liens: LiensPage;
  /** Curseur dans un titre ; `curseur` est alors nul. */
  private champ: Champ | null = null;
  /** Accent en cours de composition : la page n'est pas refaite, et l'accent s'écrira ici. */
  private compose: { champ: Champ | null; curseur: Etendue | null } | null = null;
  /**
   * Sélection posée d'après le modèle. Tant que le navigateur l'a gardée, le modèle fait foi : l'espace où un texte est
   * coupé entre deux pages n'est pas affichée, la page seule ne dit donc pas si le curseur est avant ou après elle.
   */
  private posee: [Node | null, number, Node | null, number] | null = null;
  /** Le texte d'un bloc quitté a été rangé : les pages sont refaites quand la souris ou la touche est relâchée. */
  private aRefaire = false;

  constructor(liens: LiensPage, private readonly planche: HTMLElement) {
    super(liens, null, null, planche);
    this.demarrer();
    planche.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        this.toutChoisir();
      }
      // Maj+Entrée : deuxième ligne du titre du livret. Entrée seule passe toujours au sous-titre.
      if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.champ?.cle === 'titre' && this.liens.bloc().type === 'titre') {
        e.preventDefault();
        this.lireSelection();
        this.ecrireChamp('\n', true);
      }
    });
    // Un titre avec effets s'écrit à plat ; son dessin revient dès que le curseur le quitte.
    planche.addEventListener('focusin', () => this.orner(true));
    planche.addEventListener('focusout', () => this.orner(false));
    planche.addEventListener('pointerdown', (e) => {
      const orne = (e.target as Element).closest('.titre-orne');
      const id = orne?.closest<HTMLElement>('.bloc')?.dataset.blocId;
      if (!id) return;
      e.preventDefault();
      if (id !== this.liens.blocId()) {
        this.quitter();
        this.liens.entrerDans(id);
      }
      this.curseur = null;
      const fin = this.valeur('titre').length;
      this.champ = { cle: 'titre', debut: fin, fin };
      this.fantomes();
      this.placerCurseur();
      this.majBarre();
    });
  }

  /** Montre à plat le titre où l'on écrit, et lui seul. */
  private orner(actif = document.activeElement === this.planche) {
    const ici = actif && this.champ?.cle === 'titre' ? this.sections()[0] : undefined;
    this.planche.querySelectorAll('.titre-livret.avec-effet').forEach((t) => t.classList.toggle('en-saisie', !!ici && ici.contains(t)));
  }

  protected override aUnCurseur(): boolean {
    return !!(this.curseur || this.champ);
  }

  get enComposition() {
    return !!this.compose;
  }

  /** Boutons du couplet du curseur, à poser dans la marge de la page. */
  get outilsCouplet() {
    return this.outils;
  }

  // ---------- Curseur ----------

  /** Oublie le curseur, et finit ce qui était en attente dans le bloc quitté. */
  quitter() {
    const v = this.ligneVide;
    this.ligneVide = this.enAttente = null;
    if (v && this.liens.blocId()) {
      this.modifier((paras) => couper(paras, v.para, v.pos - 1, v.pos + 1));
      this.aRefaire = true;
    }
    this.curseur = this.champ = this.posee = null;
    this.retirerVides();
    this.orner();
  }

  /** Place le curseur au début du bloc sélectionné : son texte, ou le titre du livret. */
  override entrer() {
    if (!this.curseur && !this.champ) {
      if (this.liens.bloc().type === 'titre') this.champ = { cle: 'titre', debut: 0, fin: 0 };
      else {
        const debut = { para: this.visibles()[0], pos: 0 };
        this.curseur = { debut, fin: debut };
      }
      this.fantomes();
    }
    this.placerCurseur();
  }

  /** Choisit tout le titre ou le sous-titre, pour l'écrire. Un bloc peut ne pas en avoir encore. */
  entrerChamp(cle: Cle) {
    this.curseur = null;
    this.champ = { cle, debut: 0, fin: this.valeur(cle).length };
    this.fantomes();
    this.placerCurseur();
  }

  /** « Couplet 2 », « Titre »... : l'endroit du curseur. */
  endroit(): string {
    if (this.champ) return this.champ.cle === 'titre' ? 'Titre' : 'Sous-titre';
    const paras = this.paras();
    const i = this.curseur?.debut.para;
    return i !== undefined && paras[i] ? this.nom(paras, i) : '';
  }

  /** Rectangle à l'écran du passage où se trouve le curseur. */
  cadreCurseur(): DOMRect | null {
    if (!this.curseur) return null;
    return this.fragment(this.curseur.debut)?.getBoundingClientRect() ?? null;
  }

  private toutChoisir() {
    if (this.champ) this.champ = { ...this.champ, debut: 0, fin: this.valeur(this.champ.cle).length };
    else if (this.curseur) this.curseur = this.tout();
    this.placerCurseur();
  }

  private tout(): Etendue {
    const paras = this.paras();
    const v = this.visibles(paras);
    const fin = v[v.length - 1];
    return { debut: { para: v[0], pos: 0 }, fin: { para: fin, pos: texteDe(paras[fin]).length } };
  }

  // ---------- De la page au modèle ----------

  private sections(id = this.liens.blocId()): HTMLElement[] {
    return id ? [...this.planche.querySelectorAll<HTMLElement>(`.bloc[data-bloc-id="${CSS.escape(id)}"]`)] : [];
  }

  private morceaux(): HTMLElement[] {
    return this.sections().flatMap((s) => [...s.querySelectorAll<HTMLElement>('.corps p')]);
  }

  /** Indice d'un paragraphe de la page parmi ceux du bloc, retirés et vides compris. */
  private indice(p: HTMLElement, paras: Paragraphe[]): number {
    if (p.dataset.edition) return Number(p.dataset.edition);
    let n = Number(p.dataset.p);
    return paras.findIndex((x) => imprime(x) && n-- === 0);
  }

  private elementChamp(cle: Cle): HTMLElement | null {
    const classe = cle === 'sousTitre' ? '.sous-titre' : this.liens.bloc().type === 'titre' ? '.titre-livret' : '.titre-bloc';
    return this.sections()[0]?.querySelector<HTMLElement>(classe) ?? null;
  }

  private valeur(cle: Cle): string {
    return this.liens.bloc()[cle] ?? '';
  }

  /** Endroit du modèle correspondant à un point de la page. Entre deux paragraphes, `sens` choisit le suivant (1) ou le précédent (-1). */
  private lieu(n: Node, decalage: number, sens: -1 | 1): Lieu | null {
    const el = n instanceof Element ? n : n.parentElement;
    const longueur = (racine: Element) => {
      const r = document.createRange();
      r.selectNodeContents(racine);
      r.setEnd(n, decalage);
      return r.toString().length;
    };
    const titre = el?.closest('.titre-livret, .titre-bloc, .sous-titre');
    if (titre) {
      const cle = titre.classList.contains('sous-titre') ? 'sousTitre' : 'titre';
      return { cle, pos: Math.min(longueur(titre), this.valeur(cle).length) };
    }
    const paras = this.paras();
    const p = el?.closest<HTMLElement>('.corps p');
    const place = (x: HTMLElement, pos: number): Place | null => {
      const para = this.indice(x, paras);
      return paras[para] ? { para, pos: Math.min(Number(x.dataset.debut) + pos, texteDe(paras[para]).length) } : null;
    };
    if (p) return place(p, longueur(p));
    const point = document.createRange();
    point.setStart(n, decalage);
    const tous = this.morceaux();
    const apres = (x: HTMLElement) => point.comparePoint(x, 0) > 0;
    const voisin = sens > 0 ? (tous.find(apres) ?? tous.at(-1)) : (tous.filter((x) => !apres(x)).at(-1) ?? tous[0]);
    if (!voisin) return null;
    return place(voisin, apres(voisin) ? 0 : voisin.textContent!.length);
  }

  /** Sélection du navigateur, ramenée au bloc et à la ligne où elle a commencé. */
  private lire(): { id: string; champ: Champ | null; curseur: Etendue | null } | null {
    const s = getSelection();
    if (!s?.rangeCount || !s.anchorNode || !s.focusNode || !this.planche.contains(s.anchorNode)) return null;
    const blocDe = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest<HTMLElement>('.bloc')?.dataset.blocId;
    const id = blocDe(s.anchorNode);
    if (!id) return null;
    const r = s.getRangeAt(0);
    const versAvant = r.startContainer === s.anchorNode && r.startOffset === s.anchorOffset;
    // Les conversions lisent le bloc sélectionné : c'est désormais celui-ci.
    if (id !== this.liens.blocId()) {
      this.quitter();
      this.liens.entrerDans(id);
      this.fantomes();
    }
    const ancre = this.lieu(s.anchorNode, s.anchorOffset, versAvant ? 1 : -1);
    if (!ancre) return null;
    const bout = s.isCollapsed ? ancre : blocDe(s.focusNode) === id ? this.lieu(s.focusNode, s.focusOffset, versAvant ? -1 : 1) : null;
    if (ancre.cle) {
      const autre = bout?.cle === ancre.cle ? bout.pos : versAvant ? this.valeur(ancre.cle).length : 0;
      return { id, curseur: null, champ: { cle: ancre.cle, debut: Math.min(ancre.pos, autre), fin: Math.max(ancre.pos, autre) } };
    }
    const tout = this.tout();
    const autre = bout && !bout.cle ? bout : versAvant && !bout ? tout.fin : tout.debut;
    const [debut, fin] = autre.para < ancre.para || (autre.para === ancre.para && autre.pos < ancre.pos) ? [autre, ancre] : [ancre, autre];
    // Triple clic : le navigateur va jusqu'au début du paragraphe suivant, qui n'est pas choisi.
    if (fin.para > debut.para && fin.pos === 0) {
      const avant = this.visibles().filter((i) => i < fin.para).pop()!;
      return { id, champ: null, curseur: { debut, fin: { para: avant, pos: texteDe(this.paras()[avant]).length } } };
    }
    return { id, champ: null, curseur: { debut, fin } };
  }

  override lireSelection() {
    if (this.compose) return;
    const s = getSelection();
    if (this.posee && s && [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset].every((v, i) => v === this.posee![i])) return;
    this.posee = null;
    const lu = this.lire();
    if (!lu) return;
    this.champ = lu.champ;
    this.curseur = lu.curseur;
    this.orner();
    const a = this.enAttente?.place;
    if (a && (!lu.curseur || !estVide(lu.curseur) || lu.curseur.debut.para !== a.para || lu.curseur.debut.pos !== a.pos)) this.enAttente = null;
    this.majMarge();
    this.majBarre();
  }

  // ---------- Du modèle à la page ----------

  /** Morceau de paragraphe qui contient cette place. */
  private fragment({ para, pos }: Place): HTMLElement | null {
    const paras = this.paras();
    const tous = this.morceaux().filter((p) => this.indice(p, paras) === para);
    return tous.filter((p) => Number(p.dataset.debut) <= pos).at(-1) ?? tous[0] ?? null;
  }

  private borne(el: HTMLElement | null, pos: number): [Node, number] | null {
    if (!el) return null;
    const textes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let reste = Math.max(0, pos);
    let dernier: Text | null = null;
    while (textes.nextNode()) {
      dernier = textes.currentNode as Text;
      if (reste <= dernier.length) return [dernier, reste];
      reste -= dernier.length;
    }
    return dernier ? [dernier, dernier.length] : [el, 0];
  }

  protected override placerCurseur() {
    if (this.compose || !this.planche.isConnected) return;
    const place = (p: Place) => {
      const el = this.fragment(p);
      return this.borne(el, p.pos - Number(el?.dataset.debut ?? 0));
    };
    this.planche.focus({ preventScroll: true });
    this.orner(true);
    const { champ, curseur } = this;
    const bornes = champ ? [champ.debut, champ.fin].map((pos) => this.borne(this.elementChamp(champ.cle), pos)) : curseur ? [place(curseur.debut), place(curseur.fin)] : [];
    const [debut, fin] = bornes;
    if (!debut || !fin) return;
    const s = getSelection()!;
    s.setBaseAndExtent(...debut, ...fin);
    this.posee = [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset];
    this.montrerCurseur();
    this.majMarge();
  }

  override reprendre() {
    if (this.curseur || this.champ) this.placerCurseur();
  }

  /** Fait défiler juste assez pour voir la ligne du curseur. */
  protected override montrerCurseur() {
    const zone = this.planche.closest<HTMLElement>('.apercu');
    const s = getSelection();
    if (!zone || !s?.rangeCount || !s.focusNode) return;
    const r = document.createRange();
    r.setStart(s.focusNode, s.focusOffset);
    const el = s.focusNode instanceof Element ? s.focusNode : s.focusNode.parentElement!;
    const ligne = r.getClientRects()[0] ?? el.getBoundingClientRect();
    const vue = zone.getBoundingClientRect();
    const marge = 24;
    if (ligne.bottom > vue.bottom - marge) zone.scrollTop += ligne.bottom - vue.bottom + marge;
    else if (ligne.top < vue.top + marge) zone.scrollTop -= vue.top - ligne.top + marge;
    if (ligne.right > vue.right - marge) zone.scrollLeft += ligne.right - vue.right + marge;
    else if (ligne.left < vue.left + marge) zone.scrollLeft -= vue.left - ligne.left + marge;
  }

  /** Les pages viennent d'être refaites : y remettre ce qui sert à écrire, et que l'impression n'a pas. */
  habillerPages() {
    this.aRefaire = false;
    const paras = this.paras();
    const c = this.curseur;
    if (!this.liens.blocId()) this.curseur = this.champ = null;
    else if (c && [c.debut, c.fin].some(({ para }) => !paras[para] || paras[para].retire)) this.curseur = null;
    this.planche.querySelectorAll<HTMLElement>('img, .filigrane, .titre-suite, .rappel-refrain, .pied-page').forEach((e) => (e.contentEditable = 'false'));
    this.fantomes();
    this.majMarge(true);
    this.majBarre();
  }

  /**
   * Un paragraphe ou un titre vide n'est pas imprimé, donc absent des pages : celui où l'on écrit y est ajouté, le temps
   * d'y taper une première lettre. Un bloc sans texte montre où écrire.
   */
  private fantomes() {
    this.planche.querySelectorAll('.fantome-saisie').forEach((e) => e.remove());
    const sections = this.sections();
    if (!sections.length) return;
    const b = this.liens.bloc();
    if (b.type === 'titre' && !b.titre) this.elementChamp('titre')?.replaceChildren(h('br'));
    if (this.champ && !this.elementChamp(this.champ.cle)) {
      const contenu = this.valeur(this.champ.cle) || h('br');
      if (this.champ.cle === 'titre') sections[0].prepend(h('h2', { class: 'titre-bloc fantome-saisie' }, contenu));
      else this.elementChamp('titre')?.after(h('div', { class: 'sous-titre fantome-saisie' }, contenu));
    }
    const paras = this.paras();
    const imprimes = paras.flatMap((p, i) => (imprime(p) ? [i] : []));
    const ici = this.curseur?.debut.para;
    const i = ici !== undefined && !imprimes.includes(ici) ? ici : !imprimes.length && b.type !== 'titre' && b.type !== 'image' ? this.visibles(paras)[0] : undefined;
    if (i === undefined) return;
    const p = paras[i];
    const t = texteDe(p);
    const el = h('p', { class: 'fantome-saisie', 'data-edition': String(i), 'data-debut': '0' });
    habillerParagraphe(el, p);
    for (const s of p.segments) {
      const span = h('span', {}, s.texte);
      habiller(span, s);
      el.append(span);
    }
    if (!t || t.endsWith('\n')) el.append(h('br'));
    if (!imprimes.length) el.dataset.invite = b.type === 'chant' ? 'Écrivez les paroles ici, ou choisissez un chant dans le volet.' : 'Écrivez ici, ou choisissez un texte dans le volet.';
    const morceaux = this.morceaux();
    const avant = morceaux.filter((m) => this.indice(m, paras) < i).at(-1);
    if (avant) avant.after(el);
    else if (morceaux[0]) morceaux[0].before(el);
    else sections[0].querySelector('.colonne')!.append(el);
  }

  // ---------- Affichage ----------

  protected override rendre() {
    this.liens.rendrePages();
  }

  protected override elementDe(i: number): HTMLElement | null {
    return this.fragment({ para: i, pos: 0 });
  }

  /** La marge est celle de la page : l'écran y pose les boutons (ecran-page.ts). */
  protected override placerOutils() {
    this.liens.surCurseur();
  }

  // ---------- Saisie ----------

  /** Le navigateur a écrit malgré tout (correcteur, extension) : la page est refaite d'après le modèle. */
  protected override apresSaisie() {
    if (this.compose) return;
    this.rendre();
    this.placerCurseur();
  }

  protected override debutComposition() {
    this.lireSelection();
    this.compose = { champ: this.champ, curseur: this.curseur };
  }

  protected override finComposition(texte: string) {
    const avant = this.compose;
    this.compose = null;
    if (!avant) return;
    this.champ = avant.champ;
    this.curseur = avant.curseur;
    if (texte) this.taper(texte);
    else this.apresSaisie();
  }

  protected override avantSaisie(e: InputEvent) {
    if (this.compose || e.isComposing || e.inputType === 'insertCompositionText') return;
    e.preventDefault();
    this.lireSelection();
    if (!this.champ && !this.curseur) return;
    switch (e.inputType) {
      case 'insertParagraph':
      case 'insertLineBreak':
        return this.entree();
      case 'historyUndo':
        return this.liens.annuler();
      case 'historyRedo':
        return this.liens.retablir();
      case 'formatBold':
        return this.basculer('gras');
      case 'formatItalic':
        return this.basculer('italique');
      case 'formatUnderline':
        return this.basculer('souligne');
    }
    if (e.inputType.startsWith('delete')) return this.supprimer(e.inputType, e.getTargetRanges()[0]);
    const texte = e.data ?? e.dataTransfer?.getData('text/plain');
    if (!texte) return;
    // Correction proposée par le correcteur : elle vise un mot, pas le curseur.
    if (e.inputType === 'insertReplacementText') this.viser(e.getTargetRanges()[0]);
    this.taper(texte);
  }

  /** Étend le curseur à une plage de la page. */
  private viser(plage: StaticRange | undefined): boolean {
    if (!plage) return false;
    const a = this.lieu(plage.startContainer, plage.startOffset, 1);
    const b = this.lieu(plage.endContainer, plage.endOffset, -1);
    if (!a || !b || a.cle !== b.cle) return false;
    if (a.cle) this.champ = { cle: a.cle, debut: a.pos, fin: b.pos };
    else this.curseur = { debut: a as Place, fin: b as Place };
    return true;
  }

  private supprimer(commande: string, plage: StaticRange | undefined) {
    const { champ, curseur } = this;
    if (champ) {
      if (champ.debut === champ.fin) {
        const zone = portee(commande, this.valeur(champ.cle), champ.debut);
        if (zone) this.champ = { ...champ, debut: zone[0], fin: zone[1] };
        else this.viser(plage);
      }
      return this.ecrireChamp('');
    }
    if (!curseur) return;
    if (!estVide(curseur)) return this.inserer('');
    const { para, pos } = curseur.debut;
    const t = texteDe(this.paras()[para]);
    const sens = commande.endsWith('Forward') ? 1 : -1;
    if (pos === (sens < 0 ? 0 : t.length)) return this.rejoindre(sens);
    const zone = portee(commande, t, pos);
    if (zone) this.curseur = { debut: { para, pos: zone[0] }, fin: { para, pos: zone[1] } };
    else if (!this.viser(plage)) return;
    this.remplacerChoix('', `saisie-${this.liens.bloc().id}-${para}`);
  }

  private taper(texte: string) {
    if (this.champ) return this.ecrireChamp(texte);
    const c = this.curseur;
    if (c) this.remplacerChoix(texte, estVide(c) ? `saisie-${this.liens.bloc().id}-${c.debut.para}` : undefined);
  }

  /** Écrit à la place de la sélection ; les frappes qui se suivent ne font qu'une étape d'annulation. */
  private remplacerChoix(texte: string, fusion?: string) {
    const c = this.curseur!;
    const attente = estVide(c) ? this.enAttente : null;
    const { para, pos } = c.debut;
    this.modifier((paras) => {
      if (c.fin.para !== para) effacer(paras, c);
      remplacer(paras[para], pos, c.fin.para === para ? c.fin.pos : pos, texte);
      if (attente) appliquerStyle(paras[para], pos, pos + texte.length, attente.style);
    }, fusion);
    this.enAttente = null;
    const place = { para, pos: pos + texte.length };
    this.curseur = { debut: place, fin: place };
    this.rendre();
    this.placerCurseur();
  }

  protected override inserer(texte: string, ou: Etendue | null = this.curseur) {
    if (this.champ) this.ecrireChamp(texte);
    else super.inserer(texte, ou);
  }

  protected override coller(brut: string) {
    if (this.champ) this.ecrireChamp(brut.trim());
    else super.coller(brut);
  }

  protected override texteChoisi(): string {
    return this.champ ? this.valeur(this.champ.cle).slice(this.champ.debut, this.champ.fin) : super.texteChoisi();
  }

  /** Les retours collés dans un titre deviennent des espaces ; seul Maj+Entrée en ajoute un (`retour`). */
  private ecrireChamp(texte: string, retour = false) {
    const { cle, debut, fin } = this.champ!;
    const t = retour ? texte : texte.replace(/\s*\n\s*/g, ' ');
    if (!t && debut === fin) return;
    this.liens.modifier((b) => {
      const v = b[cle] ?? '';
      b[cle] = v.slice(0, debut) + t + v.slice(fin);
    }, `${this.liens.bloc().id}-${cle}`);
    this.champ = { cle, debut: debut + t.length, fin: debut + t.length };
    this.rendre();
    this.placerCurseur();
  }

  protected override entree() {
    if (this.champ) {
      // Du titre, Entrée passe à la ligne suivante de la page : sous-titre ou texte.
      const titreLivret = this.liens.bloc().type === 'titre';
      if (titreLivret && this.champ.cle === 'sousTitre') return;
      this.champ = titreLivret ? { cle: 'sousTitre', debut: 0, fin: 0 } : null;
      if (!titreLivret) return this.entrer();
      this.fantomes();
      return this.placerCurseur();
    }
    const c = this.curseur;
    // Au début d'un passage, le curseur va dans la place qui s'ouvre avant lui : ailleurs, elle ne se verrait pas.
    if (c && estVide(c) && c.debut.pos === 0 && texteDe(this.paras()[c.debut.para]))
      return this.changer((paras) => (paras.splice(c.debut.para, 0, { segments: [] }), c.debut));
    super.entree();
  }

  protected override couperIci() {
    if (this.champ) this.entree();
    else super.couperIci();
  }

  /** Touche ou souris relâchée : on range ce que le curseur vient de quitter. */
  protected override finirLigneVide() {
    super.finirLigneVide();
    if (this.retirerVides()) {
      this.fantomes();
      this.majMarge(true);
      if (this.planche.contains(document.activeElement)) this.placerCurseur();
    }
    if (this.aRefaire) {
      this.rendre();
      this.placerCurseur();
    }
  }

  /** Les paragraphes laissés vides ne s'impriment pas : hors du curseur, ils disparaissent aussi du texte. */
  private retirerVides(): boolean {
    if (!this.liens.blocId()) return false;
    const paras = this.paras();
    const c = this.curseur;
    const ici = [c?.debut.para, c?.fin.para];
    const vides = this.visibles(paras).filter((i) => !imprime(paras[i]) && !ici.includes(i));
    if (!vides.length || !paras.some(imprime)) return false;
    this.liens.ranger((b) => ecrireParagraphes(b, paras.filter((_, i) => !vides.includes(i))));
    const suivre = (p: Place): Place => ({ ...p, para: p.para - vides.filter((i) => i < p.para).length });
    if (c) this.curseur = { debut: suivre(c.debut), fin: suivre(c.fin) };
    return true;
  }
}
