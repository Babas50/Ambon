// Menu du clic droit et bref message de confirmation (docs/EDITEUR.md).

import { h } from './ui';

export interface Commande {
  texte: string;
  raccourci: string;
  inactif?: boolean;
  action: () => void;
}

let fermerMenu: (() => void) | null = null;

/** Menu posé au point cliqué, sans prendre le curseur au texte : couper et coller agissent là où il est. */
export function menuContextuel(x: number, y: number, commandes: Commande[]) {
  fermerMenu?.();
  const menu = h(
    'div',
    { class: 'menu-contextuel', role: 'menu' },
    ...commandes.map((c) =>
      h(
        'button',
        {
          role: 'menuitem',
          disabled: !!c.inactif,
          onclick: () => {
            fermer();
            c.action();
          },
        },
        h('span', {}, c.texte),
        h('small', {}, c.raccourci),
      ),
    ),
  );
  menu.addEventListener('mousedown', (e) => e.preventDefault());
  const dehors = (e: Event) => !menu.contains(e.target as Node) && fermer();
  const touche = (e: KeyboardEvent) => {
    // Échap ne ferme que le menu.
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
    }
    fermer();
  };
  const fermer = () => {
    menu.remove();
    fermerMenu = null;
    document.removeEventListener('pointerdown', dehors, true);
    document.removeEventListener('wheel', dehors, true);
    document.removeEventListener('keydown', touche, true);
    window.removeEventListener('blur', fermer);
    window.removeEventListener('resize', fermer);
  };
  fermerMenu = fermer;
  document.body.append(menu);
  menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - menu.offsetHeight - 4))}px`;
  document.addEventListener('pointerdown', dehors, true);
  document.addEventListener('wheel', dehors, true);
  document.addEventListener('keydown', touche, true);
  window.addEventListener('blur', fermer);
  window.addEventListener('resize', fermer);
}

let minuterieAvis = 0;
export function avis(message: string) {
  document.querySelector('.avis')?.remove();
  const el = h('div', { class: 'avis', role: 'status' }, message);
  document.body.append(el);
  clearTimeout(minuterieAvis);
  minuterieAvis = window.setTimeout(() => el.remove(), 2500);
}
