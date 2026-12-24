// Contrôle d'un .docx après conversion : ce qui peut faire différer le PDF du document d'origine.

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

/** Remarques à montrer. Un document inhabituel n'en donne aucune : sa conversion, elle, a réussi. */
export async function controler(fichier: File, pagesPdf: number): Promise<string[]> {
  try {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await fichier.arrayBuffer());
    const lire = async (nom: string) => {
      const f = zip.file(nom);
      return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null;
    };
    const remarques: string[] = [];
    // Inscrit par Word au dernier enregistrement.
    const pagesWord = Number((await lire('docProps/app.xml'))?.getElementsByTagNameNS('*', 'Pages')[0]?.textContent);
    if (pagesWord && pagesPdf && pagesWord !== pagesPdf) remarques.push(`${pagesWord} page${pagesWord > 1 ? 's' : ''} dans Word, ${pagesPdf} dans le PDF`);

    const noms = Object.keys(zip.files).filter((n) => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n));
    const parties = (await Promise.all(noms.map(lire))).filter((x) => x !== null);
    const absentes = policesEmployees(parties, await lire('word/styles.xml'), await lire('word/theme/theme1.xml'), await lire('word/fontTable.xml')).filter((p) => !installee(p));
    if (absentes.length) remarques.push(`police absente de cet ordinateur, remplacée : ${absentes.sort().join(', ')}`);
    if (parties.some((d) => d.getElementsByTagNameNS(W, 'ins').length || d.getElementsByTagNameNS(W, 'del').length)) remarques.push('modifications suivies encore visibles');
    return remarques;
  } catch (e) {
    console.warn('Contrôle du document impossible', e);
    return [];
  }
}

const enfant = (e: Element | null | undefined, nom: string) => [...(e?.children ?? [])].find((x) => x.namespaceURI === W && x.localName === nom);
const valeur = (e: Element | null | undefined, nom: string) => enfant(e, nom)?.getAttributeNS(W, 'val') ?? null;

/** Polices du texte réellement écrit : une police citée par un style inutilisé ne compte pas. */
function policesEmployees(parties: Document[], docStyles: Document | null, theme: Document | null, table: Document | null): string[] {
  const police = (rPr: Element | null | undefined): string | null => {
    const f = enfant(rPr, 'rFonts');
    if (!f) return null;
    const duTheme = f.getAttributeNS(W, 'asciiTheme');
    const g = duTheme && theme?.getElementsByTagNameNS(A, duTheme.startsWith('major') ? 'majorFont' : 'minorFont')[0]?.getElementsByTagNameNS(A, 'latin')[0];
    return (g && g.getAttribute('typeface')) || f.getAttributeNS(W, 'ascii') || null;
  };
  const styles = new Map<string, Element>();
  let paragrapheParDefaut: string | null = null;
  for (const s of docStyles?.getElementsByTagNameNS(W, 'style') ?? []) {
    const id = s.getAttributeNS(W, 'styleId') ?? '';
    styles.set(id, s);
    if (s.getAttributeNS(W, 'type') === 'paragraph' && ['1', 'true'].includes(s.getAttributeNS(W, 'default') ?? '')) paragrapheParDefaut = id;
  }
  const duStyle = (id: string | null): string | null => {
    // Limite : dans un document abîmé, des styles peuvent se citer en boucle.
    for (let i = 0; id && i < 20; i++) {
      const s = styles.get(id);
      const p = police(enfant(s, 'rPr'));
      if (p) return p;
      id = valeur(s, 'basedOn');
    }
    return null;
  };
  const generale = police(enfant(docStyles?.getElementsByTagNameNS(W, 'rPrDefault')[0], 'rPr'));
  // Une police embarquée dans le document sert à la conversion même si l'ordinateur ne l'a pas.
  const embarquees = new Set([...(table?.getElementsByTagNameNS(W, 'font') ?? [])].filter((f) => [...f.children].some((e) => e.localName.startsWith('embed'))).map((f) => f.getAttributeNS(W, 'name')));

  const trouvees = new Set<string>();
  for (const d of parties)
    for (const r of d.getElementsByTagNameNS(W, 'r')) {
      if (![...r.children].some((e) => e.localName === 't' && e.textContent?.trim())) continue;
      let p: Element | null = r.parentElement;
      while (p && !(p.namespaceURI === W && p.localName === 'p')) p = p.parentElement;
      const rPr = enfant(r, 'rPr');
      const nom = police(rPr) ?? duStyle(valeur(rPr, 'rStyle')) ?? duStyle(valeur(enfant(p, 'pPr'), 'pStyle') ?? paragrapheParDefaut) ?? generale;
      if (nom && !embarquees.has(nom)) trouvees.add(nom);
    }
  return [...trouvees];
}

const connues = new Map<string, boolean>();

/** Une police absente laisse la main à celle de secours : le texte a alors exactement sa largeur, pour chaque police de secours. */
function installee(police: string): boolean {
  let r = connues.get(police);
  if (r === undefined) {
    const c = document.createElement('canvas').getContext('2d')!;
    const largeur = (f: string) => ((c.font = `72px ${f}`), c.measureText('mmmiiWWlllÉà0123').width);
    r = ['monospace', 'serif', 'sans-serif'].some((secours) => largeur(`"${police.replace(/["\\]/g, '')}", ${secours}`) !== largeur(secours));
    connues.set(police, r);
  }
  return r;
}
