// Titre du livret avec courbure, relief et dégradé (docs/EDITEUR.md).
// Chaque lettre est un <text> SVG posé à sa place : l'écran, la mesure, le PDF et le PNG voient le même dessin.

import type { Degrade, EffetsTitre } from '../model';

const NS = 'http://www.w3.org/2000/svg';
const POLICE = '"EB Garamond", Garamond, Georgia, serif';

/** `face` : haut et bas de la lettre ; `tranche` : épaisseur du relief. */
export const DEGRADES: Record<Degrade, { nom: string; face: [string, string]; tranche: string }> = {
  bordeaux: { nom: 'Or et bordeaux', face: ['#d69a2d', '#7a1f1f'], tranche: '#4a1212' },
  bleu: { nom: 'Bleu', face: ['#4a88c7', '#14315f'], tranche: '#0b1d3a' },
  gris: { nom: 'Gris', face: ['#8a8a8a', '#1e1e1e'], tranche: '#555555' },
};
const SANS_DEGRADE = { face: '#1a1a1a', tranche: '#9a9a9a' };

/** Les valeurs d'un fichier importé ne sont pas sûres : seules celles-ci sont dessinées. */
export function effetsActifs(e: EffetsTitre | undefined): { courbure: number; relief: boolean; degrade?: Degrade } | null {
  if (!e) return null;
  const courbure = Math.min(180, Math.max(0, Number(e.courbure) || 0));
  const degrade = e.degrade && Object.hasOwn(DEGRADES, e.degrade) ? e.degrade : undefined;
  const relief = e.relief === true;
  return courbure || relief || degrade ? { courbure, relief, degrade } : null;
}

/** Les dégradés sont définis une seule fois pour tout le document, y compris pendant l'impression. */
function definirDegrades() {
  if (document.getElementById('ambon-degrade-bordeaux')) return;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'degrades');
  svg.setAttribute('aria-hidden', 'true');
  for (const [cle, d] of Object.entries(DEGRADES)) {
    const g = document.createElementNS(NS, 'linearGradient');
    g.id = `ambon-degrade-${cle}`;
    g.setAttribute('x1', '0');
    g.setAttribute('y1', '0');
    g.setAttribute('x2', '0');
    g.setAttribute('y2', '1');
    d.face.forEach((couleur, i) => {
      const s = document.createElementNS(NS, 'stop');
      s.setAttribute('offset', String(0.2 + i * 0.6));
      s.setAttribute('stop-color', couleur);
      g.append(s);
    });
    svg.append(g);
  }
  document.body.append(svg);
}

let mesureur: CanvasRenderingContext2D | null = null;
const graphemes = new Intl.Segmenter('fr', { granularity: 'grapheme' });

/**
 * Dessin du titre, ou null s'il est vide, ou 'trop-long' s'il ne tient pas dans la largeur de la page.
 * `corps` : taille des lettres en pixels. En courbe, les lignes sont des arcs concentriques et `courbure`
 * est l'angle maximal d'un arc.
 */
export function dessinerTitre(titre: string, effets: NonNullable<ReturnType<typeof effetsActifs>>, corps: number, largeurMax: number): SVGSVGElement | 'trop-long' | null {
  const lignes = titre.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lignes.length) return null;
  definirDegrades();
  mesureur ??= document.createElement('canvas').getContext('2d')!;
  mesureur.font = `600 ${corps}px ${POLICE}`;
  const largeur = (t: string) => mesureur!.measureText(t).width;

  const interligne = corps * 1.15;
  const montee = corps * 0.95;
  const descente = corps * 0.3;
  const angle = (effets.courbure * Math.PI) / 180;
  const rayon = angle ? Math.max(...lignes.map((l, i) => largeur(l) / angle + i * interligne)) : 0;

  const lettres: { c: string; x: number; y: number; a: number }[] = [];
  let [gauche, droite, haut, bas] = [0, 0, 0, 0];
  const englober = (x: number, y: number) => {
    gauche = Math.min(gauche, x);
    droite = Math.max(droite, x);
    haut = Math.min(haut, y);
    bas = Math.max(bas, y);
  };
  lignes.forEach((ligne, i) => {
    const total = largeur(ligne);
    let avant = '';
    for (const { segment } of graphemes.segment(ligne)) {
      const debut = largeur(avant);
      avant += segment;
      if (!segment.trim()) continue;
      const fin = largeur(avant);
      const demi = (fin - debut) / 2;
      const s = debut + demi - total / 2;
      // Position du milieu de la lettre sur la ligne de base, et son inclinaison.
      const r = rayon - i * interligne;
      const a = angle ? s / r : 0;
      const x = angle ? r * Math.sin(a) : s;
      const y = angle ? rayon - r * Math.cos(a) : i * interligne;
      lettres.push({ c: segment, x, y, a });
      for (const dx of [-demi, demi])
        for (const dy of [-montee, descente]) englober(x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a));
    }
  });

  const epaisseur = effets.relief ? Math.max(2, corps * 0.09) : 0;
  const jeu = corps * 0.08;
  const l = droite - gauche + epaisseur + 2 * jeu;
  const h = bas - haut + epaisseur + 2 * jeu;
  if (l > largeurMax) return 'trop-long';

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', String(l));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `${gauche - jeu} ${haut - jeu} ${l} ${h}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', lignes.join(' '));
  const couleurs = effets.degrade ? DEGRADES[effets.degrade] : SANS_DEGRADE;
  const couche = (decalage: number, remplissage: string) => {
    for (const t of lettres) {
      const el = document.createElementNS(NS, 'text');
      el.setAttribute('transform', `translate(${t.x + decalage} ${t.y + decalage}) rotate(${(t.a * 180) / Math.PI})`);
      el.setAttribute('fill', remplissage);
      el.textContent = t.c;
      svg.append(el);
    }
  };
  // Le relief : des copies décalées, de la plus profonde à la plus proche, sous la face de la lettre.
  const pas = Math.ceil(epaisseur / 0.8);
  for (let k = pas; k > 0; k--) couche((epaisseur * k) / pas, couleurs.tranche);
  couche(0, effets.degrade ? `url(#ambon-degrade-${effets.degrade})` : SANS_DEGRADE.face);
  svg.style.font = `600 ${corps}px ${POLICE}`;
  svg.style.textAnchor = 'middle';
  return svg;
}
