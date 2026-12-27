// Petits outils d'interface partagés par les écrans.

export const $ = <T extends HTMLElement>(sel: string, racine: ParentNode = document) => racine.querySelector<T>(sel)!;

type Enfant = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...enfants: (Enfant | Enfant[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const e of enfants.flat()) if (e !== null && e !== undefined && e !== false) el.append(e);
  return el;
}

export const SVG_PUPITRE = `<svg width="34" height="34" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M32 4v14M27 9h10"/><path d="M8 24c8-4 16-3 24 2 8-5 16-6 24-2v12c-8-4-16-3-24 2-8-5-16-6-24-2z"/><path d="M32 26v12"/><path d="M32 40v18M22 60h20"/></svg>`;

/** Icône au trait, 16 × 16, purement décorative : le bouton garde son libellé. */
export function icone(d: string) {
  const s = h('span', { class: 'icone', 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 16 16"><path d="${d}"/></svg>`;
  return s;
}
export const ICONES = {
  annuler: 'M5.500 3L2.500 6L5.500 9M2.500 6H10A3.500 3.500 0 0 1 10 13H6',
  retablir: 'M10.500 3L13.500 6L10.500 9M13.500 6H6A3.500 3.500 0 0 0 6 13H10',
  agrandir: 'M9.500 2.500H13.500V6.500M13.500 2.500L9 7M6.500 13.500H2.500V9.500M2.500 13.500L7 9',
  reduire: 'M9 3V7H13M9 7L13.500 2.500M7 13V9H3M7 9L2.500 13.500',
  plan: 'M2 4H3M6 4H14M2 8H3M6 8H14M2 12H3M6 12H14',
  chants: 'M6 12.500V3.500L13.500 2V11M6 12.500A2 1.700 0 1 1 2 12.500A2 1.700 0 1 1 6 12.500M13.500 11A2 1.700 0 1 1 9.500 11A2 1.700 0 1 1 13.500 11',
  textes: 'M8 4C6 2.500 4 2.500 1.500 3V13C4 12.500 6 12.500 8 14C10 12.500 12 12.500 14.500 13V3C12 2.500 10 2.500 8 4V14',
  notes: 'M9.500 1.500H3V14.500H13V5L9.500 1.500V5H13M5.500 8.500H10.500M5.500 11H10.500',
  images: 'M2 3H14V13H2ZM2 11L6 7.500L9 10.500L11 8.500L14 11M10.500 5.500H10.600',
  dupliquer: 'M5.500 5.500H13.500V13.500H5.500ZM10.500 5.500V2.500H2.500V10.500H5.500',
  supprimer: 'M2.500 4H13.500M6 4V2.500H10V4M4 4L4.800 13.500H11.200L12 4M6.700 6.500V11M9.300 6.500V11',
  pageSuivante: 'M8 2H2.500V14H8M6 8H14M11 5L14 8L11 11',
};

let compteur = 0;
export function champ(libelle: string, controle: HTMLElement) {
  const id = `champ_${++compteur}`;
  controle.id = id;
  return h('div', { class: 'champ' }, h('label', { for: id }, libelle), controle);
}

export function entree(valeur: string, attrs: Record<string, unknown> = {}) {
  const i = h('input', { type: 'text', ...attrs }) as HTMLInputElement;
  i.value = valeur;
  return i;
}

export function zoneTexte(valeur: string, attrs: Record<string, unknown> = {}) {
  const t = h('textarea', { spellcheck: 'true', lang: 'fr', ...attrs }) as HTMLTextAreaElement;
  t.value = valeur;
  return t;
}

export function liste(options: readonly (readonly [string, string])[], valeur: string, attrs: Record<string, unknown> = {}) {
  const s = h('select', attrs) as HTMLSelectElement;
  remplirListe(s, options, valeur);
  return s;
}

export function remplirListe(s: HTMLSelectElement, options: readonly (readonly [string, string])[], valeur: string) {
  s.replaceChildren(...options.map(([v, t]) => h('option', { value: v, selected: v === valeur }, t)));
}

/** Cases à cocher pour une liste de valeurs (moments, temps liturgiques...). */
export function cases(libelle: string, valeurs: readonly string[], coches: string[], surChange: (v: string[]) => void) {
  const choisies = new Set(coches);
  return h(
    'fieldset',
    { class: 'cases' },
    h('legend', {}, libelle),
    ...valeurs.map((v) => {
      const c = h('input', { type: 'checkbox', checked: choisies.has(v) }) as HTMLInputElement;
      c.addEventListener('change', () => {
        if (c.checked) choisies.add(v);
        else choisies.delete(v);
        surChange(valeurs.filter((x) => choisies.has(x)));
      });
      return h('label', {}, c, v);
    }),
  );
}

export interface BoutonModale {
  texte: string;
  principal?: boolean;
  danger?: boolean;
  /** Retourner false garde la fenêtre ouverte (saisie à corriger). */
  action: () => void | boolean | Promise<void | boolean>;
}

export function modale(titre: string, contenu: (Node | string)[], boutons: BoutonModale[], large = false, surEchap?: () => void) {
  const fond = h('div', { class: 'modale-fond' });
  const fermer = () => {
    fond.remove();
    document.removeEventListener('keydown', echap);
  };
  const echap = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    fermer();
    surEchap?.();
  };
  document.addEventListener('keydown', echap);
  const boite = h(
    'div',
    { class: `modale${large ? ' large' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': titre },
    h('h2', {}, titre),
    ...contenu,
    h(
      'div',
      { class: 'pied' },
      ...boutons.map((b) =>
        h(
          'button',
          {
            class: b.principal ? 'principal' : b.danger ? 'danger' : '',
            onclick: async () => {
              if ((await b.action()) !== false) fermer();
            },
          },
          b.texte,
        ),
      ),
    ),
  );
  fond.appendChild(boite);
  document.body.appendChild(fond);
  (boite.querySelector('input, textarea, button.principal') as HTMLElement | null)?.focus();
  return fermer;
}

export function confirmer(titre: string, message: string, bouton = 'Confirmer'): Promise<boolean> {
  return new Promise((ok) =>
    modale(titre, [h('p', {}, message)], [
      { texte: 'Annuler', action: () => ok(false) },
      { texte: bouton, principal: true, action: () => ok(true) },
    ]),
  );
}

export function informer(titre: string, message: string) {
  modale(titre, [h('p', {}, message)], [{ texte: 'Fermer', principal: true, action: () => undefined }]);
}

export function dateLisible(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export const nombre = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
export const poids = (octets: number) => (octets < 1e6 ? `${Math.max(1, Math.round(octets / 1000))} Ko` : `${(octets / 1e6).toFixed(1).replace('.', ',')} Mo`);

export function telecharger(nom: string, contenu: string, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([contenu], { type })), download: nom });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function choisirFichier(accept: string): Promise<File | null> {
  return new Promise((ok) => {
    const input = h('input', { type: 'file', accept }) as HTMLInputElement;
    input.addEventListener('change', () => ok(input.files?.[0] ?? null));
    input.click();
  });
}
