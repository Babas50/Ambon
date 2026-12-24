// Écran générique d'une bibliothèque : recherche sans accents, filtres combinables, favoris, étiquettes,
// tris, fiche modifiable enregistrée en variante ou en remplacement, import et export.

import { charger, enregistrer, maintenant, supprimer } from '../donnees/depot';
import { choixEtiquettes, choixTous, correspond, LIBELLES_TRI, normaliser, toutesLesEtiquettes, trier, type CleTri } from '../donnees/recherche';
import type { FicheCommune, NomCollection } from '../donnees/types';
import { nouvelId } from '../model';
import { champ, choisirFichier, confirmer, dateLisible, entree, h, informer, liste, remplirListe, telecharger } from '../ui';

export interface FiltreBiblio<T> {
  libelle: string;
  /** Accorde le choix neutre : « Année : toutes ». */
  feminin?: boolean;
  options: readonly (readonly [string, string])[];
  test: (f: T, valeur: string) => boolean;
}

export interface ConfigBiblio<T extends FicheCommune> {
  collection: NomCollection;
  titre: string;
  libelleAjout: string;
  rechercheIndice: string;
  nouvelle: () => T;
  nom: (f: T) => string;
  detail: (f: T) => string;
  champsRecherche: (f: T) => (string | string[] | undefined)[];
  filtres: FiltreBiblio<T>[];
  tris: CleTri[];
  utilisation?: (f: T) => string;
  /** Construit le formulaire sur une copie de travail ; `changer` signale une modification. */
  formulaire: (f: T, changer: () => void) => (HTMLElement | string)[];
  /**
   * Boutons ajoutés dans la barre (import Word et PDF). `quitter` demande avant d'abandonner une fiche modifiée ;
   * `recharger` ferme la fiche ouverte et relit la bibliothèque.
   */
  actionsSupplementaires?: (outils: { quitter: () => Promise<boolean>; recharger: () => Promise<void> }) => HTMLElement[];
  /** Validation avant enregistrement : message d'erreur ou rien. */
  valider?: (f: T) => string | void;
}

export async function ecranBibliotheque<T extends FicheCommune>(conteneur: HTMLElement, cfg: ConfigBiblio<T>) {
  let fiches = (await charger(cfg.collection)) as unknown as T[];
  let courante: T | null = null;
  let estNouvelle = false;
  let modifiee = false;
  const etat = { recherche: '', favoris: false, etiquette: '', tri: cfg.tris[0], filtres: cfg.filtres.map(() => '') };

  const zoneListe = h('ul', { class: 'liste-fiches', role: 'listbox', 'aria-label': cfg.titre });
  const zoneFiche = h('section', { class: 'fiche', 'aria-label': 'Fiche' });
  const compte = h('span', { class: 'compte' });
  const choixEtiquette = h('select', { 'aria-label': 'Filtrer : Étiquette' }) as HTMLSelectElement;

  const recharger = async () => {
    fiches = (await charger(cfg.collection)) as unknown as T[];
    afficherListe();
  };

  const afficherListe = () => {
    const etiquettes = toutesLesEtiquettes(fiches);
    // L'étiquette choisie peut avoir disparu avec la dernière fiche qui la portait.
    if (!etiquettes.includes(etat.etiquette)) etat.etiquette = '';
    remplirListe(choixEtiquette, choixEtiquettes(etiquettes), etat.etiquette);
    let visibles = fiches.filter(
      (f) =>
        correspond(etat.recherche, ...cfg.champsRecherche(f), f.etiquettes) &&
        (!etat.favoris || f.favori) &&
        (!etat.etiquette || f.etiquettes.includes(etat.etiquette)) &&
        cfg.filtres.every((flt, i) => !etat.filtres[i] || flt.test(f, etat.filtres[i])),
    );
    visibles = trier(visibles, etat.tri, { nom: cfg.nom, ajout: (f) => f.cree, modification: (f) => f.modifie, utilisation: cfg.utilisation, date: (f) => (f as unknown as { date?: string }).date ?? '' });
    compte.textContent = `${visibles.length} / ${fiches.length}`;
    zoneListe.replaceChildren();
    if (!visibles.length) zoneListe.append(h('li', { class: 'vide' }, fiches.length ? 'Aucune fiche ne correspond.' : `Bibliothèque vide. Utilisez « ${cfg.libelleAjout} » ou un bouton d’import.`));
    for (const f of visibles)
      zoneListe.append(
        h(
          'li',
          { role: 'option', 'aria-selected': String(f.id === courante?.id) },
          h(
            'button',
            { class: 'ligne-fiche', onclick: () => void ouvrir(f) },
            h('span', { class: 'nom' }, f.favori ? '★ ' : '', cfg.nom(f) || '(sans titre)'),
            h('small', {}, cfg.detail(f)),
          ),
          h('button', { class: 'action-ligne', 'aria-label': `Modifier : ${cfg.nom(f)}`, onclick: () => void modifierFiche(f) }, 'Modifier'),
          h('button', { class: 'action-ligne danger', 'aria-label': `Supprimer : ${cfg.nom(f)}`, onclick: () => void supprimerFiche(f) }, 'Supprimer'),
        ),
      );
  };

  const quitterSiModifiee = async () => !modifiee || (await confirmer('Modifications non enregistrées', 'Abandonner les modifications de la fiche en cours ?', 'Abandonner'));

  const ouvrir = async (f: T, nouvelle = false) => {
    if (!(await quitterSiModifiee())) return;
    courante = JSON.parse(JSON.stringify(f)) as T;
    estNouvelle = nouvelle;
    modifiee = nouvelle;
    afficherFiche();
    afficherListe();
  };

  /** « Modifier » : ouvre la fiche (sauf si elle l'est déjà) et place le curseur dans son premier champ. */
  const modifierFiche = async (f: T) => {
    if (courante?.id !== f.id) await ouvrir(f);
    if (courante?.id === f.id) zoneFiche.querySelector<HTMLElement>('input')?.focus();
  };

  const supprimerFiche = async (f: T) => {
    if (!(await confirmer('Supprimer la fiche', `Supprimer « ${cfg.nom(f)} » de la bibliothèque ? Les livrets déjà faits gardent leur contenu.`, 'Supprimer'))) return;
    await supprimer(cfg.collection, f.id);
    if (courante?.id === f.id) {
      courante = null;
      modifiee = false;
      afficherFiche();
    }
    await recharger();
  };

  const enregistrerFiche = async (mode: 'remplacer' | 'variante') => {
    if (!courante) return;
    const erreur = cfg.valider?.(courante);
    if (erreur) return informer('Fiche incomplète', erreur);
    let f = courante;
    if (mode === 'variante') {
      f = { ...courante, id: nouvelId(cfg.collection), varianteDe: courante.id, cree: maintenant() };
      const n = f as unknown as { titre?: string; nom?: string };
      if (typeof n.titre === 'string') n.titre = `${n.titre} (variante)`;
    }
    await enregistrer(cfg.collection, f as never);
    modifiee = false;
    estNouvelle = false;
    courante = JSON.parse(JSON.stringify(f));
    await recharger();
    afficherFiche();
  };

  const afficherFiche = () => {
    zoneFiche.replaceChildren();
    zoneFiche.scrollTop = 0;
    if (!courante) {
      zoneFiche.append(h('p', { class: 'vide' }, 'Choisissez une fiche dans la liste, ou ajoutez-en une.'));
      return;
    }
    const f = courante;
    const changer = () => {
      modifiee = true;
    };
    const favori = h('input', { type: 'checkbox', checked: f.favori }) as HTMLInputElement;
    favori.addEventListener('change', () => {
      f.favori = favori.checked;
      changer();
    });
    const etiquettes = entree(f.etiquettes.join(', '), { placeholder: 'Séparées par des virgules' });
    etiquettes.addEventListener('input', () => {
      f.etiquettes = [...new Set(etiquettes.value.split(',').map((x) => x.trim()).filter(Boolean))];
      changer();
    });
    const boutons = estNouvelle
      ? [h('button', { class: 'principal', onclick: () => void enregistrerFiche('remplacer') }, 'Enregistrer')]
      : [
          h('button', { onclick: () => void enregistrerFiche('variante') }, 'Enregistrer comme variante'),
          h('button', { class: 'principal', onclick: () => void enregistrerFiche('remplacer') }, 'Enregistrer les modifications'),
        ];
    zoneFiche.append(
      ...cfg.formulaire(f, changer),
      h('div', { class: 'ligne-champs' }, h('label', { class: 'case' }, favori, ' Favori'), champ('Étiquettes', etiquettes)),
      f.importe ? h('p', { class: 'vide' }, `Fiche importée de « ${f.importe.fichier} » le ${dateLisible(f.importe.date)}.`) : '',
      f.varianteDe ? h('p', { class: 'vide' }, 'Cette fiche est une variante d’une autre fiche.') : '',
      h('div', { class: 'actions-fiche' }, ...boutons),
    );
  };

  const sauvegarder = () => {
    const date = maintenant().slice(0, 10);
    telecharger(`Ambon sauvegarde ${cfg.collection} ${date}.json`, JSON.stringify({ ambon: 1, collection: cfg.collection, fiches }, null, 2));
  };

  const importer = async () => {
    const fichier = await choisirFichier('.json,application/json');
    if (!fichier) return;
    let donnees: { collection?: string; fiches?: T[] };
    try {
      donnees = JSON.parse(await fichier.text());
    } catch {
      return informer('Fichier illisible', 'Choisissez un fichier .json créé par « Sauvegarder la bibliothèque ».');
    }
    if (donnees.collection !== cfg.collection || !Array.isArray(donnees.fiches))
      return informer('Mauvaise bibliothèque', `Ce fichier ne contient pas de ${cfg.titre.toLowerCase()}.`);
    // Détection des doublons : même identifiant, ou même nom sans tenir compte des accents ni des majuscules.
    const ids = new Set(fiches.map((f) => f.id));
    const noms = new Set(fiches.map((f) => normaliser(cfg.nom(f))));
    let ajoutees = 0;
    let doublons = 0;
    for (const f of donnees.fiches) {
      if (ids.has(f.id) || noms.has(normaliser(cfg.nom(f)))) {
        doublons++;
        continue;
      }
      await enregistrer(cfg.collection, { ...cfg.nouvelle(), ...f } as never);
      ajoutees++;
    }
    await recharger();
    informer('Sauvegarde importée', `${ajoutees} fiche${ajoutees > 1 ? 's' : ''} ajoutée${ajoutees > 1 ? 's' : ''}. ${doublons ? `${doublons} déjà présente${doublons > 1 ? 's' : ''}, laissée${doublons > 1 ? 's' : ''} sans changement.` : ''}`);
  };

  const recherche = h('input', { type: 'search', placeholder: cfg.rechercheIndice, 'aria-label': 'Rechercher' }) as HTMLInputElement;
  recherche.addEventListener('input', () => {
    etat.recherche = recherche.value;
    afficherListe();
  });
  const favoris = h('button', { 'aria-pressed': 'false' }, '★ Favoris');
  favoris.addEventListener('click', () => {
    etat.favoris = !etat.favoris;
    favoris.setAttribute('aria-pressed', String(etat.favoris));
    afficherListe();
  });
  choixEtiquette.addEventListener('change', () => {
    etat.etiquette = choixEtiquette.value;
    afficherListe();
  });
  const filtres = cfg.filtres.map((flt, i) => {
    const s = liste([choixTous(flt.libelle, flt.feminin), ...flt.options], '', { 'aria-label': `Filtrer : ${flt.libelle}` });
    s.addEventListener('change', () => {
      etat.filtres[i] = s.value;
      afficherListe();
    });
    return s;
  });
  const tri = liste(
    cfg.tris.map((t) => [t, `Trier : ${LIBELLES_TRI[t].toLowerCase()}`] as const),
    etat.tri,
    { 'aria-label': 'Trier' },
  );
  tri.addEventListener('change', () => {
    etat.tri = tri.value as CleTri;
    afficherListe();
  });

  conteneur.replaceChildren(
    h(
      'div',
      { class: 'ecran-biblio' },
      h(
        'div',
        { class: 'barre-outils' },
        h('strong', { class: 'titre-ecran' }, cfg.titre),
        h('span', { class: 'espace' }),
        ...(cfg.actionsSupplementaires?.({
          quitter: quitterSiModifiee,
          recharger: async () => {
            courante = null;
            modifiee = false;
            await recharger();
            afficherFiche();
          },
        }) ?? []),
        h('button', { onclick: () => void importer(), title: 'Fichier .json créé par « Sauvegarder la bibliothèque »' }, 'Importer une sauvegarde'),
        h('button', { onclick: sauvegarder, title: 'Copie de cette bibliothèque seule. « Sauvegarder tout », en haut, copie toutes les bibliothèques.' }, 'Sauvegarder la bibliothèque'),
        h('button', { class: 'principal', onclick: () => void ouvrir(cfg.nouvelle(), true) }, cfg.libelleAjout),
      ),
      h('div', { class: 'barre-filtres' }, recherche, favoris, ...filtres, choixEtiquette, tri, compte),
      h('div', { class: 'corps-biblio' }, h('div', { class: 'colonne-liste' }, zoneListe), zoneFiche),
    ),
  );
  afficherListe();
  afficherFiche();
  return { quitterSiModifiee };
}

export function base(): FicheCommune {
  const t = maintenant();
  return { id: '', favori: false, etiquettes: [], cree: t, modifie: t };
}
