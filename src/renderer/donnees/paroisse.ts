// La paroisse : une seule, avec ses communes et son logo (décision du 24/12/2026).
// Un livret garde le nom, la commune et le logo du jour où il a été fait : changer ou supprimer la paroisse
// ne modifie aucun livret existant.

import { charger, enregistrer, supprimer } from './depot';
import { normaliser } from './recherche';
import type { FicheLivret, Paroisse } from './types';

/** Avant la version 0.8, une fiche avait un seul champ « Commune », où plusieurs noms pouvaient être saisis. */
function actualiser(p: Paroisse & { commune?: string }): Paroisse {
  const { commune, ...reste } = p;
  return { ...reste, communes: reste.communes ? [...reste.communes] : nettoyerCommunes((commune ?? '').split(/[,;/\n]/)) };
}

/** Sans blancs, sans ligne vide ni doublon (accents et majuscules ignorés). */
export function nettoyerCommunes(noms: string[]): string[] {
  const vues = new Map<string, string>();
  for (const n of noms.map((x) => x.trim()).filter(Boolean)) if (!vues.has(normaliser(n))) vues.set(normaliser(n), n);
  return [...vues.values()];
}

/** Plusieurs fiches seulement si elles datent d'avant la paroisse unique : l'écran Paroisse demande laquelle garder. */
export async function fichesParoisse(): Promise<Paroisse[]> {
  return (await charger('paroisses')).map(actualiser);
}

export const nomParoisseDuLivret = (f: FicheLivret, fiches: Paroisse[]) => f.paroisseNom ?? fiches.find((p) => p.id === f.paroisse)?.nom ?? '';

/** Écrit dans les livrets d'avant la version 0.8 ce qu'ils tenaient encore de la fiche de la paroisse. À appeler avant tout changement de celle-ci. */
async function figerLivrets() {
  const fiches = new Map((await charger('paroisses')).map((p) => [p.id, p as Paroisse & { commune?: string }]));
  for (const f of await charger('livrets')) {
    const p = fiches.get(f.paroisse);
    if (!p || f.paroisseNom !== undefined) continue;
    await enregistrer('livrets', { ...f, paroisseNom: p.nom, paroisseLogo: p.logo, commune: p.commune ?? '' }, { garderDate: true });
  }
}

export async function enregistrerParoisse(p: Paroisse) {
  await figerLivrets();
  await enregistrer('paroisses', p);
}

export async function supprimerParoisse(id: string) {
  await figerLivrets();
  await supprimer('paroisses', id);
}

/** L'image du logo est supprimée de la bibliothèque : les prochains livrets n'en auront plus. */
export async function oublierLogo(imageId: string) {
  for (const p of await fichesParoisse()) if (p.logo === imageId) await enregistrerParoisse({ ...p, logo: '' });
}
