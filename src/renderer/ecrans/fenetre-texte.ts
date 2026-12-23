// Fenêtre flottante d'édition du texte : la barre et les cartes du bloc sélectionné, en grand, au-dessus de l'éditeur.
// Elle se déplace par son titre, s'agrandit par son coin, et laisse le reste de l'écran utilisable.

import { h } from '../ui';

/** Partie de la fenêtre qui reste toujours atteignable à l'écran. */
const VISIBLE = { largeur: 160, hauteur: 60 };

export class FenetreTexte {
  /** Choix de l'utilisateur ; la fenêtre reste masquée tant qu'aucun texte n'est sélectionné. */
  ouverte = false;
  private readonly titre = h('b', {});
  private readonly corps = h('div', { class: 'corps-panneau' });
  private readonly contenu = h('div', { class: 'contenu-fenetre' });
  readonly element = h(
    'section',
    { class: 'fenetre-texte', role: 'dialog', 'aria-label': 'Édition du texte', hidden: true },
    h('header', { title: 'Glisser pour déplacer', onpointerdown: (e: PointerEvent) => this.deplacer(e) }, this.titre, h('button', { title: 'Revenir au panneau de droite (Échap)', onclick: () => this.surFermer() }, 'Fermer')),
    this.contenu,
  );

  constructor(private readonly surFermer: () => void) {
    this.element.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLSelectElement)) this.surFermer();
    });
    window.addEventListener('resize', () => !this.element.hidden && this.placer(this.element.offsetLeft, this.element.offsetTop));
  }

  montrer(titre: string, barre: HTMLElement, cartes: HTMLElement) {
    const defilement = this.corps.scrollTop;
    this.titrer(titre);
    this.corps.replaceChildren(cartes);
    this.contenu.replaceChildren(barre, this.corps);
    this.element.hidden = false;
    if (!this.element.style.width) {
      // Première ouverture : à gauche du panneau de droite. Ensuite, taille et place sont gardées.
      this.element.style.width = `${Math.min(900, Math.round(innerWidth * 0.6))}px`;
      this.element.style.height = `${Math.round(innerHeight * 0.72)}px`;
      const panneau = document.querySelector<HTMLElement>('.panneau.droite')?.offsetWidth ?? 0;
      this.placer(Math.max(10, innerWidth - panneau - this.element.offsetWidth - 10), Math.round(innerHeight * 0.16));
    }
    this.corps.scrollTop = defilement;
  }

  titrer(titre: string) {
    this.titre.textContent = `Texte : ${titre || '(sans titre)'}`;
  }

  masquer() {
    this.element.hidden = true;
    this.contenu.replaceChildren();
  }

  private placer(x: number, y: number) {
    this.element.style.left = `${Math.max(VISIBLE.largeur - this.element.offsetWidth, Math.min(x, innerWidth - VISIBLE.largeur))}px`;
    this.element.style.top = `${Math.max(0, Math.min(y, innerHeight - VISIBLE.hauteur))}px`;
  }

  private deplacer(e: PointerEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    // Le curseur reste dans le texte pendant le déplacement.
    e.preventDefault();
    const poignee = e.currentTarget as HTMLElement;
    const dx = e.clientX - this.element.offsetLeft;
    const dy = e.clientY - this.element.offsetTop;
    const suivre = (m: PointerEvent) => this.placer(m.clientX - dx, m.clientY - dy);
    const fin = () => {
      poignee.removeEventListener('pointermove', suivre);
      poignee.removeEventListener('pointerup', fin);
      poignee.removeEventListener('pointercancel', fin);
    };
    poignee.setPointerCapture(e.pointerId);
    poignee.addEventListener('pointermove', suivre);
    poignee.addEventListener('pointerup', fin);
    poignee.addEventListener('pointercancel', fin);
  }
}
