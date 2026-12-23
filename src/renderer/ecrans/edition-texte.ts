// Édition du texte d'un bloc : barre de mise en forme et une carte par couplet ou paragraphe (docs/MISE-EN-FORME.md).
// Le navigateur gère la frappe ; tout le reste (style, coupures, collage, retours à la ligne) passe par le modèle.

import type { Bloc, Paragraphe, StyleTexte } from '../model';
import { habiller, habillerParagraphe } from '../layout/rendu';
import {
  appliquerStyle,
  compacter,
  couperAvecMarque,
  depuisTexte,
  ecrireParagraphes,
  ESPACE_LARGE,
  INSECABLE,
  motAutour,
  nomParagraphe,
  paragraphesEdition,
  remplacer,
  retablirOriginal,
  scinder,
  styleCommun,
  styleDe,
  TAILLES,
  texteDe,
} from '../texte/riche';
import { h, modale } from '../ui';

export interface LiensEdition {
  /** Bloc à jour (l'objet change à chaque annulation). */
  bloc: () => Bloc;
  /** Modifie le bloc avec historique, sans refaire le panneau. */
  modifier: (fn: (b: Bloc) => void, fusion?: string) => void;
  annuler: () => void;
  retablir: () => void;
}

/** Cartes d'une fiche de bibliothèque : pas de « retiré de ce livret », noms et boutons propres à la fiche. */
export interface CartesDeFiche {
  nommer: (paras: Paragraphe[], i: number) => string;
  boutons: (paras: Paragraphe[], i: number) => HTMLElement[];
}

interface Curseur {
  para: number;
  debut: number;
  fin: number;
}

type Bascule = 'gras' | 'italique' | 'souligne' | 'barre' | 'rouge';
type Espacement = 'interligne' | 'avant' | 'apres';

const LISTES: Record<Espacement, { libelle: string; normal: string; unite: string; valeurs: number[]; min: number; max: number }> = {
  interligne: { libelle: 'Interligne', normal: 'Simple', unite: '', valeurs: [1.15, 1.5, 2], min: 0.8, max: 3 },
  avant: { libelle: 'Espace avant', normal: '0 pt', unite: ' pt', valeurs: [3, 6, 12, 18], min: 0, max: 60 },
  apres: { libelle: 'Espace après', normal: 'Normal', unite: ' pt', valeurs: [0, 3, 6, 12, 18], min: 0, max: 60 },
};

const icone = (d: string) => {
  const s = h('span', { class: 'icone', 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 16 16"><path d="${d}"/></svg>`;
  return s;
};
const ICONES = {
  gauche: 'M2 3.500H14M2 8H9M2 12.500H12',
  centre: 'M2 3.500H14M4.500 8H11.500M3 12.500H13',
  droite: 'M2 3.500H14M7 8H14M4 12.500H14',
  moins: 'M2 3H14M8 6.500H14M8 9.500H14M2 13H14M4.800 6L2 8L4.800 10',
  plus: 'M2 3H14M8 6.500H14M8 9.500H14M2 13H14M2 6L4.800 8L2 10',
};

const nombre = (v: number) => String(v).replace('.', ',');

/** Réglages d'affichage gardés quand on change de bloc. */
let marques = false;
/** Édition affichée : une seule à la fois, l'écoute de la sélection est commune. */
let courante: EditionTexte | null = null;
document.addEventListener('selectionchange', () => courante?.lireSelection());

export class EditionTexte {
  readonly barre: HTMLElement;
  readonly boutonOriginal: HTMLElement;
  readonly cartes = h('div', { class: 'cartes-texte' });
  private curseur: Curseur | null = null;
  private toutLeBloc = false;
  /** Style choisi sans sélection : il s'applique à ce qui sera tapé à cette position. */
  private enAttente: { position: number; style: Partial<Record<keyof StyleTexte, unknown>> } | null = null;
  private boutons = new Map<string, HTMLButtonElement>();
  private listes = new Map<Espacement, HTMLSelectElement>();
  private taille = h('output', { class: 'valeur', 'aria-label': 'Taille du texte' });

  constructor(private readonly liens: LiensEdition, precedente: EditionTexte | null = null, private readonly fiche: CartesDeFiche | null = null) {
    // Après une annulation, le panneau est refait : on garde la place du curseur.
    if (precedente) {
      this.curseur = precedente.curseur;
      this.toutLeBloc = precedente.toutLeBloc;
    }
    this.barre = this.construireBarre();
    this.boutonOriginal = this.bouton('original', 'Rétablir l’original', 'Revenir au texte d’avant vos modifications dans ce livret', () => {
      this.liens.modifier(retablirOriginal);
      this.curseur = null;
      this.rendreCartes();
    });
    courante = this;
    this.cartes.addEventListener('focusin', () => (courante = this));
    this.rendreCartes();
  }

  /** À appeler une fois les cartes dans la page : replace le curseur. */
  reprendre() {
    if (this.curseur) this.placerCurseur();
  }

  /** Refait les cartes après un changement venu d'ailleurs (annulation, bouton de fiche). */
  rafraichir() {
    this.enAttente = null;
    if (this.curseur && this.curseur.para >= this.paras().length) this.curseur = null;
    this.rendreCartes();
    this.reprendre();
  }

  /** « Fusionner » : la carte rejoint la précédente, sur une nouvelle ligne. */
  fusionner(i: number) {
    this.curseur = { para: i, debut: 0, fin: 0 };
    this.rejoindrePrecedent();
  }

  private nom(paras: Paragraphe[], i: number): string {
    return this.fiche ? this.fiche.nommer(paras, i) : nomParagraphe(this.liens.bloc(), paras, i);
  }

  // ---------- Modèle ----------

  private paras(): Paragraphe[] {
    const p = paragraphesEdition(this.liens.bloc());
    return p.length ? p : [{ segments: [] }];
  }

  private modifier(fn: (paras: Paragraphe[]) => void, fusion?: string) {
    this.liens.modifier((b) => {
      const paras: Paragraphe[] = structuredClone(this.paras());
      fn(paras);
      ecrireParagraphes(b, paras);
    }, fusion);
  }

  /** Paragraphes et étendues visés par une commande de style. */
  private cibles(paras: Paragraphe[]): [Paragraphe, number, number][] {
    if (this.toutLeBloc) return paras.filter((p) => !p.retire).map((p) => [p, 0, texteDe(p).length]);
    const c = this.curseur;
    const p = c && paras[c.para];
    if (!c || !p) return [];
    if (c.debut !== c.fin) return [[p, c.debut, c.fin]];
    const mot = motAutour(p, c.debut);
    return mot ? [[p, ...mot]] : [];
  }

  private styleActuel(): StyleTexte {
    const cibles = this.cibles(this.paras());
    if (cibles.length) {
      const styles = cibles.filter(([, a, b]) => b > a).map(([p, a, b]) => styleCommun(p, a, b));
      const commun: Record<string, unknown> = { ...styles[0] };
      for (const cle of Object.keys(commun)) if (!styles.every((s) => (s as Record<string, unknown>)[cle] === commun[cle])) delete commun[cle];
      return commun as StyleTexte;
    }
    const c = this.curseur;
    const p = c && this.paras()[c.para];
    return p ? ({ ...styleCommun(p, c.debut, c.debut), ...this.enAttente?.style } as StyleTexte) : {};
  }

  private styler(style: Partial<Record<keyof StyleTexte, unknown>>) {
    if (this.cibles(this.paras()).length) {
      this.modifier((paras) => this.cibles(paras).forEach(([p, a, b]) => appliquerStyle(p, a, b, style)));
      this.rendreCartes();
      this.placerCurseur();
    } else if (this.curseur) {
      this.enAttente = { position: this.curseur.debut, style: { ...this.enAttente?.style, ...style } };
      this.placerCurseur();
    }
    this.majBarre();
  }

  private basculer(cle: Bascule) {
    this.styler({ [cle]: this.styleActuel()[cle] ? undefined : true });
  }

  private changerTaille(pas: number) {
    const t = this.styleActuel().taille ?? 100;
    this.styler({ taille: Math.min(TAILLES.max, Math.max(TAILLES.min, t + pas)) });
  }

  private reglerParagraphes(fn: (p: Paragraphe) => void) {
    this.modifier((paras) => {
      if (this.toutLeBloc) paras.filter((p) => !p.retire).forEach(fn);
      else if (this.curseur && paras[this.curseur.para]) fn(paras[this.curseur.para]);
    });
    this.rendreCartes();
    this.placerCurseur();
  }

  private inserer(texte: string) {
    const c = this.curseur;
    if (!c) return;
    this.modifier((paras) => remplacer(paras[c.para], c.debut, c.fin, texte));
    this.finSaisie(c.para, c.debut + texte.length);
  }

  /** Collage : une ligne vide dans le texte collé commence un nouveau couplet ou paragraphe. */
  private coller(brut: string) {
    const c = this.curseur;
    if (!c || !brut) return;
    if (!/\n[ \t]*\r?\n/.test(brut.trim())) return this.inserer(brut.replace(/\r\n/g, '\n'));
    const nouveaux = depuisTexte(brut);
    this.modifier((paras) => {
      const p = paras[c.para];
      remplacer(p, c.debut, c.fin, '');
      const [avant, apres] = scinder(p, c.debut);
      const suite = [avant, ...nouveaux, apres].filter((x) => texteDe(x));
      paras.splice(c.para, 1, ...suite);
      c.para += suite.length - 1 - (texteDe(apres) ? 1 : 0);
    });
    this.finSaisie(c.para, texteDe(this.paras()[c.para]).length);
  }

  private couperIci() {
    const c = this.curseur;
    if (!c) return;
    this.modifier((paras) => paras.splice(c.para, 1, ...scinder(paras[c.para], c.debut)));
    this.finSaisie(c.para + 1, 0);
  }

  /** Retour arrière au début d'une carte : elle rejoint la précédente. */
  private rejoindrePrecedent(): boolean {
    const c = this.curseur;
    if (!c || c.debut || c.fin) return false;
    const paras = this.paras();
    let i = c.para - 1;
    while (i >= 0 && paras[i].retire) i--;
    if (i < 0) return false;
    const longueur = texteDe(paras[i]).length;
    const vide = !longueur || !texteDe(paras[c.para]).length;
    this.modifier((ps) => {
      ps[i].segments = [...ps[i].segments, ...(vide ? [] : [{ texte: '\n' }]), ...ps[c.para].segments];
      ps.splice(c.para, 1);
    });
    this.finSaisie(i, longueur + (vide ? 0 : 1));
    return true;
  }

  private supprimerSelection(marque: boolean) {
    const c = this.curseur;
    if (!c || c.debut === c.fin) return;
    let position = c.debut;
    this.modifier((paras) => {
      if (marque) position = couperAvecMarque(paras[c.para], c.debut, c.fin);
      else remplacer(paras[c.para], c.debut, c.fin, '');
    });
    this.finSaisie(c.para, position);
  }

  private supprimerCarte(i: number) {
    this.modifier((paras) => {
      if (!this.fiche && texteDe(paras[i]).trim()) paras[i].retire = true;
      else paras.splice(i, 1);
    });
    this.curseur = null;
    this.rendreCartes();
  }

  private deplacerCarte(i: number, vers: number) {
    this.modifier((paras) => paras.splice(vers, 0, ...paras.splice(i, 1)));
    this.finSaisie(vers, 0);
  }

  private finSaisie(para: number, position: number) {
    this.enAttente = null;
    this.curseur = { para, debut: position, fin: position };
    this.rendreCartes();
    this.placerCurseur();
  }

  // ---------- Cartes ----------

  private rendreCartes() {
    const bloc = this.liens.bloc();
    const paras = this.paras();
    const defilement = this.cartes.closest('.corps-panneau');
    const haut = defilement?.scrollTop ?? 0;
    this.cartes.replaceChildren(
      ...paras.map((p, i) => this.carte(paras, p, i)),
      h(
        'button',
        {
          class: 'ajout-carte',
          onclick: () => {
            const fin = this.paras().length;
            this.modifier((ps) => ps.push({ segments: [] }));
            this.finSaisie(fin, 0);
          },
        },
        bloc.type === 'chant' ? '+ Ajouter un couplet' : '+ Ajouter un paragraphe',
      ),
      h('p', { class: 'aide-saisie' }, `Entrée : retour à la ligne. Ctrl+Entrée : ${bloc.type === 'chant' ? 'nouveau couplet' : 'nouveau paragraphe'}.`),
    );
    if (defilement) defilement.scrollTop = haut;
    this.majBarre();
  }

  private carte(paras: Paragraphe[], p: Paragraphe, i: number): HTMLElement {
    const nom = this.nom(paras, i);
    if (p.retire)
      return h(
        'section',
        { class: 'carte-texte retiree' },
        h(
          'header',
          {},
          h('b', {}, `${nom}, retiré de ce livret`),
          h(
            'button',
            {
              onclick: () => {
                this.modifier((ps) => delete ps[i].retire);
                this.rendreCartes();
              },
            },
            'Remettre',
          ),
        ),
      );
    return h(
      'section',
      { class: `carte-texte${this.curseur?.para === i ? ' active' : ''}` },
      h(
        'header',
        {},
        h('b', {}, nom),
        h('button', { disabled: i === 0, title: 'Monter', 'aria-label': `Monter : ${nom}`, onclick: () => this.deplacerCarte(i, i - 1) }, '↑'),
        h('button', { disabled: i === paras.length - 1, title: 'Descendre', 'aria-label': `Descendre : ${nom}`, onclick: () => this.deplacerCarte(i, i + 1) }, '↓'),
        ...(this.fiche?.boutons(paras, i) ?? []),
        h('button', { class: 'danger', 'aria-label': `Supprimer : ${nom}`, onclick: () => this.supprimerCarte(i) }, 'Supprimer'),
      ),
      this.zoneSaisie(p, i, nom),
    );
  }

  private zoneSaisie(p: Paragraphe, i: number, nom: string): HTMLElement {
    const zone = h('div', { class: 'saisie', contenteditable: 'plaintext-only', role: 'textbox', 'aria-multiline': 'true', 'aria-label': nom, spellcheck: 'true', lang: 'fr', 'data-para': String(i) });
    this.remplirZone(zone, p);
    zone.addEventListener('beforeinput', (e) => this.avantSaisie(e));
    zone.addEventListener('input', (e) => {
      if (!(e as InputEvent).isComposing) this.apresSaisie(zone, i);
    });
    zone.addEventListener('compositionend', () => this.apresSaisie(zone, i));
    zone.addEventListener('paste', (e) => {
      e.preventDefault();
      this.lireSelection();
      this.coller(e.clipboardData?.getData('text/plain') ?? '');
    });
    zone.addEventListener('drop', (e) => e.preventDefault());
    zone.addEventListener('keydown', (e) => this.raccourci(e));
    return zone;
  }

  private remplirZone(zone: HTMLElement, p: Paragraphe) {
    zone.replaceChildren();
    zone.classList.toggle('marques', marques);
    zone.removeAttribute('style');
    habillerParagraphe(zone, p);
    for (const s of p.segments) {
      const span = h('span', { 'data-style': JSON.stringify(styleDe(s)) });
      habiller(span, s);
      if (marques)
        for (const m of s.texte.split(/([ \u00a0\u2003\n])/)) {
          const type = { ' ': 'espace', [INSECABLE]: 'insecable', [ESPACE_LARGE]: 'large', '\n': 'retour' }[m];
          if (m) span.append(type ? h('span', { class: `marque-${type}` }, m) : m);
        }
      else span.textContent = s.texte;
      zone.append(span);
    }
    // Un retour final n'est visible (et le curseur ne peut s'y poser) que s'il est suivi d'une ligne.
    if (!p.segments.length || texteDe(p).endsWith('\n')) zone.append(h('br'));
  }

  private lireZone(zone: HTMLElement) {
    const textes = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
    const segments = [];
    while (textes.nextNode()) {
      const n = textes.currentNode as Text;
      const style = n.parentElement!.closest<HTMLElement>('[data-style]')?.dataset.style;
      segments.push({ ...(style ? (JSON.parse(style) as StyleTexte) : {}), texte: n.data });
    }
    return compacter(segments);
  }

  private avantSaisie(e: InputEvent) {
    // `selectionchange` arrive après coup : relire la position avant d'agir.
    this.lireSelection();
    const agir = (action: () => void) => {
      e.preventDefault();
      action();
    };
    switch (e.inputType) {
      case 'insertParagraph':
      case 'insertLineBreak':
        return agir(() => this.inserer('\n'));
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
      case 'deleteContentBackward':
      case 'deleteWordBackward':
        if (this.rejoindrePrecedent()) e.preventDefault();
    }
  }

  private apresSaisie(zone: HTMLElement, i: number) {
    const segments = this.lireZone(zone);
    const position = this.positionDans(zone)?.fin ?? 0;
    const attente = this.enAttente;
    this.enAttente = null;
    this.modifier((paras) => {
      paras[i].segments = segments;
      if (attente && position > attente.position) appliquerStyle(paras[i], attente.position, position, attente.style);
    }, `saisie-${this.liens.bloc().id}-${i}`);
    this.curseur = { para: i, debut: position, fin: position };
    // Refaire la zone seulement si la frappe native ne suffit pas : style en attente, marques, zone vidée.
    if (attente || marques || !segments.length) {
      this.remplirZone(zone, this.paras()[i]);
      this.placerCurseur();
    }
    const titre = zone.parentElement!.querySelector('header b')!;
    titre.textContent = this.nom(this.paras(), i);
    this.majBarre();
  }

  private raccourci(e: KeyboardEvent) {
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

  private positionDans(zone: HTMLElement): { debut: number; fin: number } | null {
    const s = getSelection();
    if (!s?.rangeCount) return null;
    const r = s.getRangeAt(0);
    if (!zone.contains(r.startContainer) || !zone.contains(r.endContainer)) return null;
    const jusqua = (n: Node, o: number) => {
      const x = document.createRange();
      x.selectNodeContents(zone);
      x.setEnd(n, o);
      return x.toString().length;
    };
    return { debut: jusqua(r.startContainer, r.startOffset), fin: jusqua(r.endContainer, r.endOffset) };
  }

  /** Suit la sélection. Hors des cartes (listes de la barre, autre champ), la dernière sélection reste la cible. */
  lireSelection() {
    const ancre = getSelection()?.anchorNode;
    const zone = (ancre instanceof Element ? ancre : ancre?.parentElement)?.closest<HTMLElement>('.saisie');
    if (!zone || !this.cartes.contains(zone)) return;
    const p = this.positionDans(zone);
    if (!p) return;
    this.curseur = { para: Number(zone.dataset.para), ...p };
    if (this.enAttente && (p.debut !== p.fin || p.debut !== this.enAttente.position)) {
      // Pendant une frappe, la position avance avant l'événement de saisie : le style attend encore.
      if (p.debut < this.enAttente.position || p.debut > this.enAttente.position + 1) this.enAttente = null;
    }
    this.cartes.querySelectorAll('.carte-texte').forEach((c) => c.classList.toggle('active', c.contains(zone)));
    this.majBarre();
  }

  private placerCurseur() {
    const c = this.curseur;
    const zone = c && this.cartes.querySelector<HTMLElement>(`.saisie[data-para="${c.para}"]`);
    if (!c || !zone?.isConnected) return;
    const borne = (position: number): [Node, number] => {
      const textes = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
      let reste = position;
      let dernier: Text | null = null;
      while (textes.nextNode()) {
        dernier = textes.currentNode as Text;
        if (reste <= dernier.length) return [dernier, reste];
        reste -= dernier.length;
      }
      return dernier ? [dernier, dernier.length] : [zone, 0];
    };
    zone.focus({ preventScroll: true });
    getSelection()!.setBaseAndExtent(...borne(c.debut), ...borne(c.fin));
    zone.closest('.carte-texte')!.scrollIntoView({ block: 'nearest' });
  }

  // ---------- Barre ----------

  private bouton(cle: string, contenu: Node | string, titre: string, action: () => void, classe = '') {
    const b = h('button', { class: classe, title: titre, 'aria-label': titre, onclick: action }, contenu);
    // Le clic ne doit pas faire perdre la sélection du texte.
    b.addEventListener('mousedown', (e) => e.preventDefault());
    this.boutons.set(cle, b);
    return b;
  }

  private construireBarre(): HTMLElement {
    const groupe = (libelle: string, ...e: HTMLElement[]) => h('div', { class: 'groupe-barre', role: 'group', 'aria-label': libelle }, h('small', { 'aria-hidden': 'true' }, libelle), h('div', {}, ...e));
    const b = this.bouton.bind(this);
    const lettre = (balise: 'b' | 'i' | 'u' | 's', t: string) => h(balise, {}, t);
    const aligner = (a: Paragraphe['alignement']) => () => this.reglerParagraphes((p) => (a ? (p.alignement = a) : delete p.alignement));
    const retrait = (pas: number) => () => this.reglerParagraphes((p) => (p.retrait = Math.min(8, Math.max(0, (p.retrait ?? 0) + pas)) || undefined));
    const pastille = (classe: string, t: string) => h('span', { class: 'couleur' }, h('span', { class: `pastille ${classe}` }), t);
    const chant = this.liens.bloc().type === 'chant';
    const morceau = chant ? 'couplet' : 'paragraphe';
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
        groupe(
          'Portée',
          b('tout', 'Tout le bloc', `Les réglages de la barre s’appliquent à tout le bloc, pas seulement à la sélection ou au ${morceau}`, () => {
            this.toutLeBloc = !this.toutLeBloc;
            this.majBarre();
          }),
        ),
      ),
      h(
        'div',
        { class: 'ligne-barre' },
        groupe('Alignement', b('gauche', icone(ICONES.gauche), 'Aligner à gauche', aligner(undefined)), b('centre', icone(ICONES.centre), 'Centrer', aligner('centre')), b('droite', icone(ICONES.droite), 'Aligner à droite', aligner('droite'))),
        groupe('Retrait', b('retrait-moins', icone(ICONES.moins), 'Diminuer le retrait', retrait(-1)), b('retrait-plus', icone(ICONES.plus), 'Augmenter le retrait', retrait(1))),
        ...(Object.keys(LISTES) as Espacement[]).map((e) => groupe(LISTES[e].libelle, this.listeEspacement(e))),
      ),
      h(
        'div',
        { class: 'ligne-barre' },
        groupe(
          'Insérer',
          b('ligne-vide', 'Ligne vide', `Ligne vide à l’intérieur du ${morceau}`, () => this.inserer('\n\n')),
          b('saut', 'Saut de ligne', 'Saut de ligne (Entrée)', () => this.inserer('\n')),
          b('insecable', 'Insécable', 'Espace insécable, avant : ; ! ? (Ctrl+Maj+Espace)', () => this.inserer(INSECABLE)),
          b('large', 'Espace large', 'Espace large, pour aérer', () => this.inserer(ESPACE_LARGE)),
        ),
        groupe(
          'Affichage',
          b('marques', '¶ Marques', 'Afficher les espaces, retours et insécables (jamais imprimés)', () => {
            marques = !marques;
            this.rendreCartes();
            this.placerCurseur();
          }),
        ),
      ),
      h(
        'div',
        { class: 'ligne-barre' },
        b('effacer', 'Supprimer la sélection', 'Supprimer la sélection (Suppr)', () => this.supprimerSelection(false)),
        b('couper-marque', 'Couper avec marque […]', 'Couper avec marque : la partie sélectionnée est remplacée par […]', () => this.supprimerSelection(true)),
        b('couper-ici', 'Couper ici', `Séparer le ${morceau} en deux à l’endroit du curseur (Ctrl+Entrée)`, () => this.couperIci()),
      ),
    );
  }

  private listeEspacement(cle: Espacement): HTMLSelectElement {
    const s = h('select', { 'aria-label': LISTES[cle].libelle }) as HTMLSelectElement;
    const appliquer = (v: number | undefined) => this.reglerParagraphes((p) => (v === undefined ? delete p[cle] : (p[cle] = v)));
    s.addEventListener('change', () => {
      if (s.value !== 'libre') return appliquer(s.value === '' ? undefined : Number(s.value));
      this.majBarre();
      this.demanderValeur(cle, appliquer);
    });
    this.listes.set(cle, s);
    return s;
  }

  private demanderValeur(cle: Espacement, appliquer: (v: number) => void) {
    const { libelle, min, max, unite } = LISTES[cle];
    const saisie = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': libelle }) as HTMLInputElement;
    const aide = h('p', { class: 'aide' }, `Entre ${nombre(min)} et ${nombre(max)}${unite}.`);
    modale(libelle, [saisie, aide], [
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

  private majBarre() {
    const paras = this.paras();
    const c = this.curseur;
    const p = this.toutLeBloc ? paras.find((x) => !x.retire) : c ? paras[c.para] : undefined;
    const style = this.styleActuel();
    const presse = (cle: string, v: boolean) => this.boutons.get(cle)!.setAttribute('aria-pressed', String(v));
    for (const cle of ['gras', 'italique', 'souligne', 'barre', 'rouge'] as const) presse(cle, !!p && !!style[cle]);
    presse('noir', !!p && !style.rouge);
    presse('gauche', !!p && !p.alignement);
    presse('centre', p?.alignement === 'centre');
    presse('droite', p?.alignement === 'droite');
    presse('marques', marques);
    presse('tout', this.toutLeBloc);
    this.taille.textContent = `${style.taille ?? 100} %`;
    for (const [cle, s] of this.listes) {
      const { normal, unite, valeurs } = LISTES[cle];
      const v = p?.[cle];
      const toutes = v !== undefined && !valeurs.includes(v) ? [...valeurs, v].sort((x, y) => x - y) : valeurs;
      s.replaceChildren(
        h('option', { value: '' }, normal),
        ...toutes.map((x) => h('option', { value: String(x) }, cle === 'interligne' && x === 2 ? 'Double' : nombre(x) + unite)),
        h('option', { value: 'libre' }, 'Valeur libre…'),
      );
      s.value = v === undefined ? '' : String(v);
      s.disabled = !p;
    }
    const surCurseur = ['ligne-vide', 'saut', 'insecable', 'large', 'couper-ici'];
    const surSelection = ['effacer', 'couper-marque'];
    const libres = ['marques', 'tout', 'original'];
    for (const [cle, b] of this.boutons)
      b.disabled = surCurseur.includes(cle) ? !c : surSelection.includes(cle) ? !c || c.debut === c.fin : libres.includes(cle) ? false : !p;
    this.boutons.get('original')!.disabled = !this.liens.bloc().original;
  }
}
