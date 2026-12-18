// Fenêtre d'import des lectures de la messe depuis l'AELF vers la bibliothèque des textes.

import { enregistrer } from '../donnees/depot';
import { chargerMessesAelf, MENTION_AELF, messeVersTextes, nomDuJour, ZONES_AELF, type ReponseMessesAelf } from '../donnees/aelf';
import type { Texte } from '../donnees/types';
import type { StatutDroits } from '../model';
import { champ, h, informer, liste, modale } from '../ui';
import { OPTIONS_DROITS } from './chants';

const CLE_REGLAGES = 'ambon.aelf.reglages';

function dateLocale(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Dimanche qui vient (aujourd'hui si l'on est dimanche). */
export function prochainDimanche(depuis = new Date()): string {
  const d = new Date(depuis);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return dateLocale(d);
}

function lireReglages(): { zone: string; droits: StatutDroits } {
  try {
    const r = JSON.parse(localStorage.getItem(CLE_REGLAGES) ?? '{}');
    return { zone: typeof r.zone === 'string' ? r.zone : 'france', droits: ['libre', 'autorise', 'attente'].includes(r.droits) ? r.droits : 'attente' };
  } catch {
    return { zone: 'france', droits: 'attente' };
  }
}

export function ouvrirImportAelf(existants: () => Texte[], apresImport: () => Promise<void>) {
  const reglages = lireReglages();
  const date = h('input', { type: 'date', value: prochainDimanche() }) as HTMLInputElement;
  const zone = liste(ZONES_AELF, reglages.zone);
  const droits = liste(OPTIONS_DROITS, reglages.droits);
  const resultat = h('div', { class: 'resultat-aelf', 'aria-live': 'polite' });
  let reponse: ReponseMessesAelf | null = null;
  let choixMesse: HTMLSelectElement | null = null;
  let cases: HTMLInputElement[] = [];

  const afficherLectures = () => {
    const zoneLectures = resultat.querySelector('.lectures-aelf')!;
    zoneLectures.replaceChildren();
    if (!reponse) return;
    const apercu = messeVersTextes(reponse, Number(choixMesse?.value ?? 0), { droits: 'attente' });
    cases = apercu.map(() => h('input', { type: 'checkbox', checked: true }) as HTMLInputElement);
    if (!apercu.length) zoneLectures.append(h('p', { class: 'vide' }, 'Aucune lecture pour cette messe.'));
    apercu.forEach((t, i) => zoneLectures.append(h('label', { class: 'case' }, cases[i], ` ${t.titre}`, t.reference ? h('small', {}, ` (${t.reference})`) : '')));
  };

  const rechercher = async () => {
    reponse = null;
    choixMesse = null;
    cases = [];
    resultat.replaceChildren(h('p', { class: 'vide' }, 'Recherche des lectures auprès de l’AELF…'));
    try {
      reponse = await chargerMessesAelf(date.value, zone.value);
    } catch (e) {
      resultat.replaceChildren(h('p', { class: 'alerte', role: 'alert' }, `Impossible d’obtenir les lectures : ${(e as Error).message || 'erreur inconnue'}. Vérifiez la connexion internet et la date.`));
      return;
    }
    if (!reponse?.messes?.length) {
      resultat.replaceChildren(h('p', { class: 'vide' }, 'L’AELF ne propose aucune messe pour ce jour.'));
      reponse = null;
      return;
    }
    const enfants: (HTMLElement | string)[] = [h('p', {}, h('b', {}, nomDuJour(reponse.informations)), reponse.informations.annee && /^[ABC]$/.test(reponse.informations.annee) ? ` · année ${reponse.informations.annee}` : '')];
    if (reponse.messes.length > 1) {
      choixMesse = liste(
        reponse.messes.map((m, i) => [String(i), m.nom] as const),
        '0',
      );
      choixMesse.addEventListener('change', afficherLectures);
      enfants.push(champ('Messe', choixMesse));
    }
    enfants.push(h('fieldset', { class: 'cases lectures-aelf' }));
    resultat.replaceChildren(...enfants);
    afficherLectures();
  };

  const importer = async () => {
    if (!reponse) {
      informer('Aucune lecture', 'Cherchez d’abord les lectures du jour.');
      return false;
    }
    const statut = droits.value as StatutDroits;
    localStorage.setItem(CLE_REGLAGES, JSON.stringify({ zone: zone.value, droits: statut }));
    const textes = messeVersTextes(reponse, Number(choixMesse?.value ?? 0), { droits: statut }).filter((_, i) => cases[i]?.checked);
    if (!textes.length) {
      informer('Aucune lecture cochée', 'Cochez au moins une lecture à importer.');
      return false;
    }
    // Doublon : même titre, même référence, même jour déjà importé.
    const jour = reponse.informations.date;
    const cles = new Set(existants().filter((t) => t.etiquettes.includes(jour)).map((t) => `${t.titre}|${t.reference}`));
    let ajoutes = 0;
    let doublons = 0;
    for (const t of textes) {
      if (cles.has(`${t.titre}|${t.reference}`)) {
        doublons++;
        continue;
      }
      await enregistrer('textes', t);
      ajoutes++;
    }
    await apresImport();
    const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
    informer(
      'Import AELF terminé',
      `${pluriel(ajoutes, 'texte')} ajouté${ajoutes > 1 ? 's' : ''}${doublons ? `, ${pluriel(doublons, 'doublon')} ignoré${doublons > 1 ? 's' : ''}` : ''}. ` +
        `Source enregistrée : « ${MENTION_AELF} », imprimée en dernière page du livret.` +
        (statut === 'attente' ? ' Statut des droits « En attente » : une alerte s’affichera avant l’export.' : ''),
    );
    return true;
  };

  modale(
    'Importer les lectures depuis l’AELF',
    [
      h('div', { class: 'ligne-champs' }, champ('Date de la messe', date), champ('Calendrier', zone), champ('Statut des droits des textes importés', droits)),
      h('p', { class: 'vide' }, `Les textes importés portent la source « ${MENTION_AELF} ». Le statut des droits relève de la paroisse.`),
      h('button', { onclick: () => void rechercher() }, 'Chercher les lectures'),
      resultat,
    ],
    [
      { texte: 'Annuler', action: () => undefined },
      { texte: 'Importer dans la bibliothèque', principal: true, action: importer },
    ],
    true,
  );
}
