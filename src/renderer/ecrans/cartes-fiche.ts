// Cartes de texte d'une fiche de bibliothèque : même barre et mêmes cartes que dans l'éditeur de livret,
// avec leur propre historique. Sert à la fiche ouverte et à l'écran d'import.

import { nouveauBloc, type Bloc, type Paragraphe } from '../model';
import type { Nature } from '../import/decoupage';
import { ecrireParagraphes, paragraphesEdition, texteDe } from '../texte/riche';
import { h, icone, ICONES } from '../ui';
import { EditionTexte } from './edition-texte';

export class CartesFiche {
  readonly element: HTMLElement;
  private bloc: Bloc;
  private passe: Bloc[] = [];
  private futur: Bloc[] = [];
  private fusion: string | undefined;
  private readonly edition: EditionTexte;
  private readonly boutonAnnuler = h('button', { class: 'avec-icone', title: 'Annuler (Ctrl+Z)', onclick: () => this.voyager(this.passe, this.futur) }, icone(ICONES.annuler), 'Annuler');
  private readonly boutonRetablir = h('button', { class: 'avec-icone', title: 'Rétablir (Ctrl+Y)', onclick: () => this.voyager(this.futur, this.passe) }, icone(ICONES.retablir), 'Rétablir');

  constructor(
    private readonly nature: Nature,
    paras: Paragraphe[],
    private readonly surChangement: (paras: Paragraphe[]) => void,
    boutonsEnPlus: (i: number) => HTMLElement[] = () => [],
  ) {
    this.bloc = nouveauBloc(nature === 'chants' ? 'chant' : 'texte');
    ecrireParagraphes(this.bloc, paras);
    this.edition = new EditionTexte(
      {
        bloc: () => this.bloc,
        modifier: (fn, fusion) => this.modifier(fn, fusion),
        annuler: () => this.voyager(this.passe, this.futur),
        retablir: () => this.voyager(this.futur, this.passe),
      },
      null,
      {
        nommer: (p, i) => this.nommer(p, i),
        boutons: (p, i) => [...this.boutons(p, i), ...boutonsEnPlus(i)],
      },
    );
    this.element = h(
      'div',
      { class: 'cartes-fiche', role: 'group', 'aria-label': nature === 'chants' ? 'Paroles' : 'Texte' },
      this.edition.barre,
      h('div', { class: 'ligne-barre historique' }, this.boutonAnnuler, this.boutonRetablir),
      this.edition.cartes,
    );
    this.element.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const touche = e.key.toLowerCase();
      if (touche !== 'z' && touche !== 'y') return;
      e.preventDefault();
      if (touche === 'z' && !e.shiftKey) this.voyager(this.passe, this.futur);
      else this.voyager(this.futur, this.passe);
    });
    this.majBoutons();
  }

  paras(): Paragraphe[] {
    return paragraphesEdition(this.bloc);
  }

  /** Remplace toutes les cartes ; « Annuler » les ramène. */
  remplacer(paras: Paragraphe[]) {
    this.modifier((b) => ecrireParagraphes(b, paras));
    this.edition.rafraichir();
  }

  private modifier(fn: (b: Bloc) => void, fusion?: string) {
    if (!fusion || fusion !== this.fusion) this.passe.push(structuredClone(this.bloc));
    this.fusion = fusion;
    this.futur.length = 0;
    fn(this.bloc);
    this.apresChangement();
  }

  private voyager(de: Bloc[], vers: Bloc[]) {
    const etat = de.pop();
    if (!etat) return;
    vers.push(this.bloc);
    this.bloc = etat;
    this.fusion = undefined;
    this.apresChangement();
    this.edition.rafraichir();
  }

  private apresChangement() {
    this.majBoutons();
    this.surChangement(this.paras());
  }

  private majBoutons() {
    this.boutonAnnuler.disabled = !this.passe.length;
    this.boutonRetablir.disabled = !this.futur.length;
  }

  private nommer(paras: Paragraphe[], i: number): string {
    if (this.nature === 'textes') return `Paragraphe ${i + 1}`;
    const autreRefrain = (p: Paragraphe) => /^R\s*\//.test(texteDe(p));
    if (paras[i].refrain) return 'Refrain';
    if (autreRefrain(paras[i])) return 'Autre refrain';
    return `Couplet ${paras.slice(0, i + 1).filter((p) => !p.refrain && !autreRefrain(p)).length}`;
  }

  private boutons(paras: Paragraphe[], i: number): HTMLElement[] {
    const nom = this.nommer(paras, i);
    const res = [h('button', { disabled: i === 0, title: 'Fusionner avec la carte précédente', 'aria-label': `Fusionner avec la carte précédente : ${nom}`, onclick: () => this.edition.fusionner(i) }, 'Fusionner')];
    if (this.nature === 'chants')
      res.push(
        paras[i].refrain
          ? h('button', { title: 'Cette carte redevient un couplet', onclick: () => this.definirRefrain(null) }, 'Pas un refrain')
          : h('button', { title: 'Cette carte devient le refrain, placé en tête du chant', 'aria-label': `C’est le refrain : ${nom}`, onclick: () => this.definirRefrain(i) }, 'C’est le refrain'),
      );
    return res;
  }

  private definirRefrain(i: number | null) {
    const paras = this.paras().map((p, k) => ({ ...p, refrain: k === i || undefined }));
    if (i !== null) paras.unshift(...paras.splice(i, 1));
    this.remplacer(paras);
  }
}
