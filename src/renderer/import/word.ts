// Lecture d'un document Word (.docx) avec mammoth, sur le poste. On parcourt la structure du document,
// sans passer par du HTML : seuls le texte, le gras, l'italique, le souligné et les retours sont repris.

import type { Segment } from '../model';
import { compacter } from '../texte/riche';
import { ErreurLecture, ligneVide, MESSAGES, RAISON_NUMEROS, type DocumentLu, type LigneLue } from './document';

/** Élément de la structure de mammoth (non décrite dans ses types). */
interface Element {
  type: string;
  children?: Element[];
  value?: string;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  styleName?: string | null;
  numbering?: { level: string | number; isOrdered: boolean } | null;
}

type Style = Omit<Segment, 'texte'>;

export async function lireWord(contenu: ArrayBuffer): Promise<DocumentLu> {
  const tete = new Uint8Array(contenu.slice(0, 4));
  // Ancien format de Microsoft : un .docx protégé, ou un .doc renommé.
  if (tete[0] === 0xd0 && tete[1] === 0xcf) {
    const protege = new TextDecoder('utf-16le').decode(contenu.slice(0, contenu.byteLength & ~1)).includes('EncryptedPackage');
    throw new ErreurLecture(protege ? MESSAGES.protege : MESSAGES.ancienWord);
  }
  const { default: mammoth } = await import('mammoth');
  let racine: Element | null = null;
  try {
    await mammoth.convertToHtml(
      { arrayBuffer: contenu },
      {
        transformDocument: (d: Element) => {
          racine = d;
          return { ...d, children: [] };
        },
      },
    );
  } catch {
    throw new ErreurLecture(MESSAGES.illisible);
  }
  if (!racine) throw new ErreurLecture(MESSAGES.illisible);
  return parcourir(racine);
}

function parcourir(racine: Element): DocumentLu {
  const lignes: LigneLue[] = [];
  const raisons = new Set<string>();
  const compteurs: number[] = [];

  const paragraphe = (p: Element) => {
    let courante: LigneLue = { segments: [], paragraphe: true };
    const siennes = [courante];
    const retour = () => siennes.push((courante = { segments: [] }));
    const visiter = (e: Element, style: Style) => {
      switch (e.type) {
        case 'text':
          (e.value ?? '').split(/\r?\n/).forEach((t, i) => {
            if (i) retour();
            courante.segments.push({ ...style, texte: t });
          });
          return;
        case 'tab':
          return void courante.segments.push({ ...style, texte: ' ' });
        case 'break':
          retour();
          // Un saut de page ou de colonne sépare comme une ligne vide.
          if ((e as { breakType?: string }).breakType !== 'line') retour();
          return;
        case 'image':
          return void raisons.add('Image non importée');
        case 'run': {
          const nom = (e.styleName ?? '').toLowerCase();
          const s: Style = { ...style };
          if (e.isBold || nom === 'strong') s.gras = true;
          if (e.isItalic || nom === 'emphasis') s.italique = true;
          if (e.isUnderline) s.souligne = true;
          return e.children?.forEach((x) => visiter(x, s));
        }
        case 'noteReference':
        case 'commentReference':
          return;
        default:
          e.children?.forEach((x) => visiter(x, style));
      }
    };
    p.children?.forEach((x) => visiter(x, {}));
    for (const l of siennes) l.segments = compacter(l.segments);
    if (p.numbering && !siennes.every(ligneVide)) {
      // mammoth ne donne pas le numéro : Ambon le recompte, niveau par niveau.
      const niveau = Number(p.numbering.level) || 0;
      compteurs.length = niveau + 1;
      compteurs[niveau] = (compteurs[niveau] ?? 0) + 1;
      siennes[0].segments = compacter([{ texte: p.numbering.isOrdered ? `${compteurs[niveau]}. ` : '• ' }, ...siennes[0].segments]);
      if (p.numbering.isOrdered) raisons.add(RAISON_NUMEROS);
    }
    lignes.push(...siennes);
  };

  const bloc = (e: Element) => {
    if (e.type === 'paragraph') return paragraphe(e);
    if (e.type === 'table') raisons.add('Tableau lu ligne par ligne');
    if (e.type === 'image') raisons.add('Image non importée');
    e.children?.forEach(bloc);
    if (e.type === 'tableRow') lignes.push({ segments: [] });
  };
  racine.children?.forEach(bloc);
  if (lignes.every(ligneVide)) throw new ErreurLecture(MESSAGES.vide);
  return { source: 'word', lignes, raisons: [...raisons] };
}
