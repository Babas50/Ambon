// D'un document lu (lignes) aux cartes d'une fiche : lignes vides, numéros, marques de refrain (docs/IMPORT.md).
// Aucune dépendance au DOM.

import { normaliser } from '../donnees/recherche';
import type { Paragraphe, Segment } from '../model';
import { nettoyer } from '../texte/fiche';
import { compacter, extraire, styleDe, texteDe } from '../texte/riche';
import { ligneVide, RAISON_NUMEROS, RAISON_REPETEES, type DocumentLu, type LigneLue } from './document';

export type Nature = 'chants' | 'textes' | 'notes';

export interface OptionsDecoupage {
  nature: Nature;
  titre: string;
  /** PDF, textes et notes : ne pas recoller les lignes d'un même paragraphe. */
  garderLignes: boolean;
  /** PDF : retirer les lignes répétées en haut ou en bas des pages. */
  sansRepetees: boolean;
}

export interface Decoupage {
  paras: Paragraphe[];
  raisons: string[];
}

/** Comparaison de deux textes sans accents, majuscules ni ponctuation. */
export const cleTexte = (s: string) =>
  normaliser(s)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const RE_REFRAIN = /^\s*(?:℟\.?|R\s*\/|R\s?\.(?!\s?\p{L}\.)|R[ée]f(?:\.|(?=\s*[:\-–]))|Refrain(?=\s*(?:\d+\s*)?(?:[:.)\-–/]|\n|$)))\s*(?:\d+\s*(?=[:.)\-–/]))?[:.)\-–/]*\s*/iu;
const RE_NUMERO = /^\s*(?:(\d{1,2})(?:\s*[.)/°](?!\d)|\s*[-–]\s|[ \t]*\n)|couplet\s+(\d{1,2})(?!\d)\s*[:.)\-–]*)[\-–]?\s*/iu;
const RE_PARTIE = /^\s*(?:pont|coda|final|finale)\s*(?:[:.\-–/]|\n|$)/iu;

const texteLigne = (l: LigneLue) => l.segments.map((s) => s.texte).join('');
const commenceUnePartie = (l: LigneLue) => RE_REFRAIN.test(texteLigne(l)) || RE_NUMERO.test(`${texteLigne(l)}\n`);

/** Espaces ordinaires réduites et caractères invisibles retirés ; les insécables restent. */
function nettoyerLigne(l: LigneLue): LigneLue {
  let fin = ' ';
  const segments = l.segments.map((s) => {
    let t = s.texte.replace(/[\u00ad\u200b\ufeff]/g, '').replace(/[ \t\r\n]+/g, ' ');
    if (fin === ' ' && t.startsWith(' ')) t = t.slice(1);
    if (t) fin = t.at(-1)!;
    return { ...s, texte: t };
  });
  const dernier = segments.filter((s) => s.texte).at(-1);
  if (dernier) dernier.texte = dernier.texte.replace(/ $/, '');
  return { ...l, segments: compacter(segments) };
}

function groupes(lignes: LigneLue[], coupe: (l: LigneLue) => boolean): LigneLue[][] {
  const res: LigneLue[][] = [];
  let ouvert = false;
  for (const l of lignes) {
    if (ligneVide(l)) {
      ouvert = false;
      continue;
    }
    if (!ouvert || coupe(l)) res.push([]);
    ouvert = true;
    res.at(-1)!.push(l);
  }
  return res;
}

const COMPOSES_AVANT = /(?:^|[^\p{L}])(?:peut|celui|celle|ceux|celles|lui|elle|eux|elles|nous|vous|moi|toi|soi|quelques|mi|demi|sous|après|avant|au|ci|là|est|dit|nouveau|tout|bien|arc|grand|grands|saint|sainte|notre|vice|non)$/iu;
const COMPOSES_APRES = /^(?:ci|là|même|mêmes|être|il|elle|on|ils|elles|je|tu|nous|vous|moi|toi|lui|leur|le|la|les|y|en|t|ce)(?!\p{L})/iu;

/** Lignes d'une carte vers un paragraphe : une par ligne, ou recollées pour un texte de PDF. */
function paragraphe(lignes: LigneLue[], recoller: boolean, recolles: string[]): Paragraphe {
  const segments: Segment[] = [];
  lignes.forEach((l, i) => {
    if (i) {
      const dernier = segments.at(-1)!;
      const debut = texteLigne(l);
      // Le retour ou l'espace ajouté prend le style de ses voisins quand ils ont le même.
      const style = JSON.stringify(styleDe(dernier)) === JSON.stringify(styleDe(l.segments[0])) ? styleDe(dernier) : {};
      const avant = /([\p{L}]+)-$/u.exec(segments.map((s) => s.texte).join(''));
      if (!recoller) segments.push({ ...style, texte: '\n' });
      else if (avant && /^\p{Ll}/u.test(debut)) {
        if (!COMPOSES_AVANT.test(avant[1]) && !COMPOSES_APRES.test(debut)) dernier.texte = dernier.texte.slice(0, -1);
        recolles.push(`${avant[1]}${dernier.texte.endsWith('-') ? '-' : ''}${/^\p{L}+/u.exec(debut)![0]}`);
      } else segments.push({ ...style, texte: ' ' });
    }
    segments.push(...l.segments.map((s) => ({ ...s })));
  });
  return { segments: compacter(segments) };
}

function sansDebut(p: Paragraphe, longueur: number): Paragraphe {
  return { ...p, segments: extraire(p.segments, longueur, Infinity) };
}

export function decouper(doc: DocumentLu, o: OptionsDecoupage): Decoupage {
  const chant = o.nature === 'chants';
  const raisons = new Set(doc.raisons);
  if (chant) raisons.delete(RAISON_NUMEROS);
  if (o.sansRepetees) raisons.delete(RAISON_REPETEES);

  let lignes = doc.lignes.filter((l) => !(o.sansRepetees && l.repetee)).map(nettoyerLigne);
  // Titre répété en première ligne : retiré, pour ne pas l'imprimer deux fois.
  const premiere = lignes.findIndex((l) => !ligneVide(l));
  if (premiere >= 0 && cleTexte(o.titre) && cleTexte(texteLigne(lignes[premiere])) === cleTexte(o.titre)) lignes = lignes.slice(premiere + 1);

  // Changement de page d'un PDF : rien n'indique si la carte continue.
  if (doc.source === 'pdf') {
    const suite: LigneLue[] = [];
    let precedente: LigneLue | null = null;
    for (const l of lignes) {
      if (precedente && l.page !== precedente.page && !ligneVide(l) && !ligneVide(precedente)) {
        if (chant && !commenceUnePartie(l)) raisons.add('Changement de page : vérifiez la coupure');
        if (chant || /[.!?…»:]\s*$/.test(texteLigne(precedente))) suite.push({ segments: [] });
      }
      suite.push(l);
      precedente = l;
    }
    lignes = suite;
  }

  let cartes = groupes(lignes, () => false);
  if (chant) {
    const separees = groupes(lignes, commenceUnePartie);
    if (cartes.length > 1 && separees.length > cartes.length) raisons.add('Couplets séparés d’après leur numéro ou « R/ »');
    cartes = separees;
    // Couplets tapés chacun dans un paragraphe, avec des retours simples (Maj+Entrée) à l'intérieur.
    const paragraphes = groupes(lignes, (l) => !!l.paragraphe);
    if (cartes.length === 1 && paragraphes.length > 1 && paragraphes.some((p) => p.length > 1)) cartes = paragraphes;
  } else if (cartes.length === 1 && doc.source === 'word') cartes = groupes(lignes, (l) => !!l.paragraphe);

  const recolles: string[] = [];
  const recoller = doc.source === 'pdf' && !chant && !o.garderLignes;
  let paras = nettoyer(cartes.map((c) => paragraphe(c, recoller, recolles)));
  if (recolles.length) raisons.add(`Mots coupés en fin de ligne recollés : ${recolles.slice(0, 5).join(', ')}${recolles.length > 5 ? '…' : ''}`);
  if (paras.length === 1) raisons.add('Aucun repère de découpage : texte d’un seul tenant');
  if (!paras.length) raisons.add('Aucun texte en dehors du titre');
  if (chant) paras = ranger(paras, raisons);
  return { paras, raisons: [...raisons] };
}

/** Chant : refrain reconnu à sa marque, répétitions retirées, numéros retirés (Ambon les réécrit dans le livret). */
function ranger(cartes: Paragraphe[], raisons: Set<string>): Paragraphe[] {
  let refrain: Paragraphe | null = null;
  const couplets: Paragraphe[] = [];
  let rang = 0;
  let numerotes = 0;
  let sansNumero = 0;
  let refrainAttendu = false;
  for (const carte of cartes) {
    const texte = texteDe(carte);
    const r = RE_REFRAIN.exec(texte);
    const n = r ? null : RE_NUMERO.exec(texte);
    if (r || (refrainAttendu && !n)) {
      const corps = sansDebut(carte, r?.[0].length ?? 0);
      const cle = cleTexte(texteDe(corps));
      refrainAttendu = !cle && !refrain;
      if (!cle) continue;
      if (!refrain) {
        refrain = { ...corps, refrain: true };
        if (couplets.length) raisons.add('Le chant commence par un couplet : Ambon place toujours le refrain en tête');
      } else if (!cleTexte(texteDe(refrain)).startsWith(cle)) {
        // Second refrain : il reste à sa place, avec sa marque.
        couplets.push({ ...corps, segments: compacter([{ texte: 'R/ ' }, ...corps.segments]) });
        raisons.add('Plusieurs refrains différents');
      }
      continue;
    }
    refrainAttendu = false;
    const cle = cleTexte(texte);
    if (refrain && cle === cleTexte(texteDe(refrain))) continue;
    if (!n && couplets.some((c) => cleTexte(texteDe(c)) === cle)) {
      raisons.add('Texte répété gardé une seule fois : refrain à indiquer ?');
      continue;
    }
    if (RE_PARTIE.test(texte)) raisons.add('Pont ou coda importé comme un couplet');
    if (n && !texteDe(sansDebut(carte, n[0].length)).trim()) continue;
    rang++;
    if (n) {
      numerotes++;
      if (Number(n[1] ?? n[2]) === rang) {
        couplets.push(sansDebut(carte, n[0].length));
        continue;
      }
      raisons.add('Numéros de couplets qui ne se suivent pas');
    } else sansNumero++;
    couplets.push(carte);
  }
  if (numerotes && sansNumero) raisons.add('Parties sans numéro parmi des couplets numérotés');
  if (couplets.length > 4 && couplets.every((c) => !texteDe(c).includes('\n'))) raisons.add('Une seule ligne par couplet');
  return refrain ? [refrain, ...couplets] : couplets;
}
