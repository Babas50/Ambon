// Fenêtre flottante d'édition du texte : la barre et tout le texte du bloc sélectionné, en grand, au-dessus de l'éditeur.
// Elle se déplace par son titre, s'agrandit par son coin, et laisse le reste de l'écran utilisable.

import { h, icone, ICONES } from '../ui';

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
    h('header', { title: 'Glisser pour déplacer', onpointerdown: (e: PointerEvent) => this.deplacer(e) }, this.titre, h('button', { class: 'avec-icone', title: 'Revenir au panneau de droite (Échap)', onclick: () => this.surFermer() }, icone(ICONES.reduire), 'Réduire')),
    this.contenu,
  );

  constructor(private readonly surFermer: () => void) {
    this.element.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLSelectElement)) this.surFermer();
    });
    window.addEventListener('resize', () => !this.element.hidden && this.placer(this.element.offsetLeft, this.element.offsetTop));
  }

  montrer(titre: string, barre: HTMLElement, texte: HTMLElement, pied: HTMLElement) {
    const defilement = this.corps.scrollTop;
    this.titrer(titre);
    this.corps.replaceChildren(texte);
    this.contenu.replaceChildren(barre, this.corps, pied);
    this.element.hidden = false;
    if (!this.element.style.width) {
      // Première ouverture : à droite, sur le panneau, pour que la page reste visible. Ensuite, taille et place sont gardées.
      const haut = Math.round(document.querySelector('.espace-travail')?.getBoundingClientRect().top ?? 140) + 6;
      this.element.style.width = `${Math.min(780, Math.max(600, Math.round(innerWidth * 0.42)))}px`;
      this.element.style.height = `${innerHeight - haut - 10}px`;
      this.placer(innerWidth - this.element.offsetWidth - 10, haut);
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
