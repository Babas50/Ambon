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

  /** Fiches cochées pour une suppression groupée. */
  const cochees = new Set<string>();
  let affichees: T[] = [];
  const toutCocher = h('input', { type: 'checkbox' }) as HTMLInputElement;
  const libelleCochees = h('span', { class: 'nombre-cochees', 'aria-live': 'polite' });
  const boutonSupprimer = h('button', { class: 'danger', onclick: () => void supprimerCochees() }, 'Supprimer');
  const barreSelection = h('div', { class: 'barre-selection' }, h('label', { class: 'case' }, toutCocher, libelleCochees), h('span', { class: 'espace' }), boutonSupprimer);
  const retour = h('div', { class: 'retour-suppression', role: 'status', hidden: true });

  const zoneListe = h('ul', { class: 'liste-fiches', 'aria-label': cfg.titre });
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
    affichees = visibles;
    // Une fiche masquée par un filtre n'est plus cochée : on ne supprime que ce qu'on voit.
    const vues = new Set(visibles.map((f) => f.id));
    for (const id of [...cochees]) if (!vues.has(id)) cochees.delete(id);
    majSelection();
    compte.textContent = `${visibles.length} / ${fiches.length}`;
    zoneListe.replaceChildren();
    if (!visibles.length) zoneListe.append(h('li', { class: 'vide' }, fiches.length ? 'Aucune fiche ne correspond.' : `Bibliothèque vide. Utilisez « ${cfg.libelleAjout} » ou un bouton d’import.`));
    for (const f of visibles)
      zoneListe.append(
        h(
          'li',
          { 'aria-current': String(f.id === courante?.id), 'data-id': f.id, class: cochees.has(f.id) ? 'cochee' : '' },
          caseDe(f),
          h(
            'button',
            { class: 'ligne-fiche', onclick: () => void ouvrir(f) },
            h('span', { class: 'nom' }, f.favori ? '★ ' : '', cfg.nom(f) || '(sans titre)'),
            h('small', {}, cfg.detail(f)),
          ),
        ),
      );
  };

  const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

  const caseDe = (f: T) => {
    const c = h('input', { type: 'checkbox', checked: cochees.has(f.id), 'aria-label': `Cocher : ${cfg.nom(f) || '(sans titre)'}` }) as HTMLInputElement;
    c.addEventListener('change', () => {
      if (c.checked) cochees.add(f.id);
      else cochees.delete(f.id);
      c.closest('li')!.classList.toggle('cochee', c.checked);
      majSelection();
    });
    return h('label', { class: 'case-fiche' }, c);
  };

  const majSelection = () => {
    const n = cochees.size;
    toutCocher.checked = !!n && n === affichees.length;
    toutCocher.indeterminate = !!n && n < affichees.length;
    toutCocher.disabled = !affichees.length;
    libelleCochees.textContent = n ? `${pluriel(n, 'fiche')} cochée${n > 1 ? 's' : ''}` : 'Tout cocher';
    boutonSupprimer.disabled = !n;
  };
  toutCocher.addEventListener('change', () => {
    cochees.clear();
    if (toutCocher.checked) affichees.forEach((f) => cochees.add(f.id));
    afficherListe();
  });

  const supprimerCochees = async () => {
    const lot = affichees.filter((f) => cochees.has(f.id));
    const noms = lot.map((f) => `« ${cfg.nom(f) || '(sans titre)'} »`);
    const suite = noms.length > 6 ? `${noms.slice(0, 6).join(', ')} et ${pluriel(noms.length - 6, 'autre')}` : noms.join(', ');
    const enCours = modifiee && lot.some((f) => f.id === courante?.id) ? ' La fiche ouverte a des modifications non enregistrées, elles seront perdues.' : '';
    if (!(await confirmer(`Supprimer ${pluriel(lot.length, 'fiche')}`, `${suite}. Les livrets déjà faits gardent leur contenu.${enCours}`, 'Supprimer'))) return;
    for (const f of lot) await supprimer(cfg.collection, f.id);
    if (lot.some((f) => f.id === courante?.id)) {
      courante = null;
      modifiee = false;
      afficherFiche();
    }
    cochees.clear();
    retour.hidden = false;
    retour.replaceChildren(
      h('span', {}, `${pluriel(lot.length, 'fiche')} supprimée${lot.length > 1 ? 's' : ''}.`),
      h(
        'button',
        {
          onclick: async () => {
            // Une sauvegarde importée entre-temps a pu ramener une fiche : elle reste telle quelle.
            const presentes = new Set(fiches.map((f) => f.id));
            for (const f of lot) if (!presentes.has(f.id)) await enregistrer(cfg.collection, f as never, { garderDate: true });
            retour.hidden = true;
            await recharger();
          },
        },
        'Annuler la suppression',
      ),
    );
    await recharger();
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
    const [titre, ...reste] = cfg.formulaire(f, changer);
    const estTexte = (e: HTMLElement | string) => typeof e !== 'string' && e.classList.contains('texte-fiche');
    const lecture = h('div', { class: 'fiche-lecture' }, titre, ...reste.filter(estTexte));
    const classement = h(
      'div',
      { class: 'fiche-classement' },
      ...reste.filter((e) => !estTexte(e)),
      h('label', { class: 'case' }, favori, ' Favori'),
      champ('Étiquettes', etiquettes),
      f.importe ? h('p', { class: 'vide' }, `Fiche importée de « ${f.importe.fichier} » le ${dateLisible(f.importe.date)}.`) : '',
      f.varianteDe ? h('p', { class: 'vide' }, 'Cette fiche est une variante d’une autre fiche.') : '',
    );
    zoneFiche.append(h('div', { class: 'fiche-colonnes' }, lecture, classement), h('div', { class: 'actions-fiche' }, ...boutons));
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
      h('div', { class: 'corps-biblio corps-fiches' }, h('div', { class: 'colonne-liste' }, barreSelection, retour, zoneListe), zoneFiche),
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
