// Imposition d'un livret plié (piqûre à cheval) sur feuilles A4 paysage.
// Pour N pages (multiple de 4), la feuille s porte :
//   recto : [N - 2s | 1 + 2s]    verso : [2 + 2s | N - 1 - 2s]
// Pour 4 pages : recto 4 et 1, verso 2 et 3, retournement sur le bord court.

export interface FaceImposee {
  feuille: number;
  face: 'recto' | 'verso';
  gauche: string;
  droite: string;
}

export function imposer(pages: number, encart: boolean): FaceImposee[] {
  if (pages % 4 !== 0 || pages < 4) throw new Error(`Nombre de pages invalide : ${pages}`);
  const faces: FaceImposee[] = [];
  for (let s = 0; s < pages / 4; s++) {
    faces.push({ feuille: s + 1, face: 'recto', gauche: `p${pages - 2 * s}`, droite: `p${1 + 2 * s}` });
    faces.push({ feuille: s + 1, face: 'verso', gauche: `p${2 + 2 * s}`, droite: `p${pages - 1 - 2 * s}` });
  }
  if (encart) {
    // Hypothèse : l'encart A5 est imprimé en deux exemplaires sur une feuille A4, puis coupé.
    const f = pages / 4 + 1;
    faces.push({ feuille: f, face: 'recto', gauche: 'e1', droite: 'e1' });
    faces.push({ feuille: f, face: 'verso', gauche: 'e2', droite: 'e2' });
  }
  return faces;
}
