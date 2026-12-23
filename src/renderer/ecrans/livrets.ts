// Bibliothèque des livrets : catégories modifiables, modèles, brouillons, recherche par titre, date, paroisse ou chant.

import type { Livret } from '../model';
import { nouveauLivret, nouvelId, REGLAGES_PAR_DEFAUT } from '../model';
import { charger, enregistrer, lire, maintenant, supprimer } from '../donnees/depot';
import { correspond, LIBELLES_TRI, toutesLesEtiquettes, trier, type CleTri } from '../donnees/recherche';
import type { Categorie, FicheLivret, Paroisse } from '../donnees/types';
import type { ImageBibliotheque } from '../library/images';
import { enregistrerImagesPerso } from '../library/images';
import { champ, choisirFichier, confirmer, dateLisible, entree, h, informer, liste, modale, telecharger } from '../ui';

const CATEGORIES_INITIALES = ['Messes dominicales', 'Enterrements', 'Baptêmes', 'Mariages', 'Autres'];

export async function categories(): Promise<Categorie[]> {
  let cats = await charger('categories');
  if (!cats.length) {
    for (const [i, nom] of CATEGORIES_INITIALES.entries()) await enregistrer('categories', { id: nouvelId('cat'), nom, ordre: i });
    cats = await charger('categories');
  }
  return [...cats].sort((a, b) => a.ordre - b.ordre);
}

function copieProfonde<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

/** Nouveau contenu de livret : copie d'un modèle ou d'un livret existant (l'original n'est jamais modifié). */
function contenuDepuis(source: FicheLivret | null): Livret {
  if (!source) return nouveauLivret();
  const l = copieProfonde(source.livret);
  l.id = nouvelId('livret');
  l.blocs.forEach((b) => {
    b.id = nouvelId('bloc');
    b.images.forEach((i) => (i.id = nouvelId('img')));
  });
  l.reglages = { ...REGLAGES_PAR_DEFAUT, ...l.reglages };
  return l;
}

/** Applique la paroisse au bloc titre : nom et commune en sous-titre, logo en haut à gauche. */
function appliquerParoisse(l: Livret, p: Paroisse | undefined, biblio: Map<string, ImageBibliotheque>) {
  if (!p) return;
  const titre = l.blocs.find((b) => b.type === 'titre');
  if (!titre) return;
  titre.sousTitre = [p.nom, p.commune].filter(Boolean).join(', ');
  if (p.logo && biblio.has(p.logo)) {
    titre.images = titre.images.filter((i) => !biblio.get(i.imageId)?.usage.includes('logo'));
    titre.images.unshift({ id: nouvelId('img'), imageId: p.logo, position: 'gauche', largeur: 24, opacite: 1 });
  }
}

function chantsDuLivret(f: FicheLivret): string[] {
  return f.livret.blocs.filter((b) => b.type === 'chant').map((b) => b.titre);
}

export async function ecranLivrets(conteneur: HTMLElement, biblio: Map<string, ImageBibliotheque>, ouvrirLivret: (f: FicheLivret) => void, surSuppression: (id: string) => void) {
  let fiches = await charger('livrets');
  let cats = await categories();
  let paroisses = await charger('paroisses');
  const etat = { categorie: '', recherche: '', favoris: false, etiquette: '', statut: '', tri: 'date' as CleTri };

  const zoneCats = h('nav', { class: 'categories', 'aria-label': 'Catégories' });
  const zoneListe = h('ul', { class: 'liste-livrets' });
  const choixEtiquette = h('select', { 'aria-label': 'Étiquette' }) as HTMLSelectElement;

  const recharger = async () => {
    fiches = await charger('livrets');
    cats = await categories();
    paroisses = await charger('paroisses');
    afficher();
  };

  const nomParoisse = (id: string) => paroisses.find((p) => p.id === id)?.nom ?? '';
  const nomCategorie = (id: string) => cats.find((c) => c.id === id)?.nom ?? '';

  const afficher = () => {
    zoneCats.replaceChildren(
      ...[['', 'Tous les livrets'] as const, ...cats.map((c) => [c.id, c.nom] as const), ['modeles', 'Modèles'] as const].map(([id, nom]) => {
        const n = fiches.filter((f) => (id === '' ? true : id === 'modeles' ? f.modele : f.categorie === id)).length;
        return h(
          'button',
          {
            'aria-pressed': String(etat.categorie === id),
            onclick: () => {
              etat.categorie = id;
              afficher();
            },
          },
          `${nom} (${n})`,
        );
      }),
      h('button', { class: 'gerer', onclick: gererCategories }, 'Gérer les catégories'),
    );
    choixEtiquette.replaceChildren(h('option', { value: '' }, 'Toutes les étiquettes'), ...toutesLesEtiquettes(fiches).map((e) => h('option', { value: e, selected: e === etat.etiquette }, e)));
    let visibles = fiches.filter(
      (f) =>
        (etat.categorie === '' || (etat.categorie === 'modeles' ? f.modele : f.categorie === etat.categorie)) &&
        correspond(etat.recherche, f.titre, f.date, dateLisible(f.date), nomParoisse(f.paroisse), chantsDuLivret(f), f.etiquettes) &&
        (!etat.favoris || f.favori) &&
        (!etat.etiquette || f.etiquettes.includes(etat.etiquette)) &&
        (!etat.statut || (etat.statut === 'modele' ? f.modele : !f.modele && f.statut === etat.statut)),
    );
    visibles = trier(visibles, etat.tri, { nom: (f) => f.titre, ajout: (f) => f.cree, modification: (f) => f.modifie, utilisation: (f) => f.derniereOuverture, date: (f) => f.date });
    zoneListe.replaceChildren();
    if (!visibles.length) zoneListe.append(h('li', { class: 'vide' }, fiches.length ? 'Aucun livret ne correspond.' : 'Aucun livret. Cliquez sur « Nouveau livret ».'));
    for (const f of visibles) {
      const infos = [f.date ? dateLisible(f.date) : '', f.modele ? 'modèle' : f.statut === 'termine' ? 'terminé' : 'brouillon', nomCategorie(f.categorie), nomParoisse(f.paroisse), `${f.livret.pages} pages`]
        .filter(Boolean)
        .join(' · ');
      zoneListe.append(
        h(
          'li',
          { class: 'ligne-livret' },
          h('div', { class: 'infos' }, h('b', {}, f.favori ? '★ ' : '', f.titre || '(sans titre)'), h('small', {}, infos)),
          h('button', { class: 'principal', onclick: () => ouvrirLivret(f) }, 'Ouvrir'),
          h('button', { onclick: () => void nouveau(f) }, 'Dupliquer'),
          h('button', { onclick: () => proprietes(f), 'aria-label': `Propriétés de ${f.titre}` }, 'Propriétés'),
          h('button', { class: 'danger', 'aria-label': `Supprimer : ${f.titre}`, onclick: () => void supprimerLivret(f) }, 'Supprimer'),
        ),
      );
    }
  };

  const formulaire = (f: Partial<FicheLivret>, avecSource: boolean) => {
    const titre = entree(f.titre ?? '');
    const date = h('input', { type: 'date', value: f.date ?? '' }) as HTMLInputElement;
    const categorie = liste(
      cats.map((c) => [c.id, c.nom] as const),
      f.categorie ?? cats[0]?.id ?? '',
    );
    const paroisse = liste([['', 'Aucune'], ...paroisses.map((p) => [p.id, p.nom] as const)], f.paroisse ?? (paroisses.length === 1 ? paroisses[0].id : ''));
    const statut = liste(
      [
        ['brouillon', 'Brouillon'],
        ['termine', 'Terminé'],
      ],
      f.statut ?? 'brouillon',
    );
    const modele = h('input', { type: 'checkbox', checked: !!f.modele }) as HTMLInputElement;
    const favori = h('input', { type: 'checkbox', checked: !!f.favori }) as HTMLInputElement;
    const etiquettes = entree((f.etiquettes ?? []).join(', '), { placeholder: 'Séparées par des virgules' });
    const modeles = fiches.filter((x) => x.modele);
    const autres = fiches.filter((x) => !x.modele);
    const source = liste(
      [['', 'Livret vide'], ...modeles.map((m) => [m.id, `Modèle : ${m.titre}`] as const), ...autres.map((m) => [m.id, `Livret : ${m.titre}${m.date ? ` (${dateLisible(m.date)})` : ''}`] as const)],
      f.id ?? '',
    );
    const champs = [
      champ('Titre', titre),
      h('div', { class: 'ligne-champs' }, champ('Date de la célébration', date), champ('Catégorie', categorie)),
      h('div', { class: 'ligne-champs' }, champ('Paroisse', paroisse), champ('Statut', statut)),
      avecSource ? champ('À partir de (l’original n’est pas modifié)', source) : '',
      h('div', { class: 'ligne-champs' }, h('label', { class: 'case' }, modele, ' Modèle'), h('label', { class: 'case' }, favori, ' Favori')),
      champ('Étiquettes', etiquettes),
    ];
    const lire = () => ({
      titre: titre.value.trim(),
      date: date.value,
      categorie: categorie.value,
      paroisse: paroisse.value,
      statut: statut.value as FicheLivret['statut'],
      modele: modele.checked,
      favori: favori.checked,
      etiquettes: [...new Set(etiquettes.value.split(',').map((x) => x.trim()).filter(Boolean))],
      source: source.value,
    });
    return { champs, lire };
  };

  const nouveau = async (depuis?: FicheLivret) => {
    const form = formulaire(
      depuis ? { ...depuis, titre: depuis.modele ? '' : `${depuis.titre} (copie)`, date: '', statut: 'brouillon', modele: false, favori: false } : { date: '' },
      true,
    );
    modale('Nouveau livret', form.champs, [
      { texte: 'Annuler', action: () => undefined },
      {
        texte: 'Créer et ouvrir',
        principal: true,
        action: async () => {
          const v = form.lire();
          const source = v.source ? await lire('livrets', v.source) : null;
          const livret = contenuDepuis(source ?? null);
          const titreBloc = livret.blocs.find((b) => b.type === 'titre');
          const titre = v.titre || (v.date ? `Messe du ${dateLisible(v.date)}` : 'Nouveau livret');
          if (titreBloc && (!source || titreBloc.titre.includes('[date]') || !v.source)) titreBloc.titre = titre;
          livret.titre = titre;
          appliquerParoisse(
            livret,
            paroisses.find((p) => p.id === v.paroisse),
            biblio,
          );
          const t = maintenant();
          const f: FicheLivret = { id: nouvelId('livret'), titre, date: v.date, categorie: v.categorie, paroisse: v.paroisse, statut: v.statut, modele: v.modele, favori: v.favori, etiquettes: v.etiquettes, cree: t, modifie: t, derniereOuverture: t, livret };
          await enregistrer('livrets', f);
          ouvrirLivret(f);
        },
      },
    ]);
  };

  const supprimerLivret = async (f: FicheLivret) => {
    if (!(await confirmer('Supprimer le livret', `Supprimer définitivement « ${f.titre} » ?`, 'Supprimer'))) return;
    await supprimer('livrets', f.id);
    surSuppression(f.id);
    await recharger();
  };

  const proprietes = (f: FicheLivret) => {
    const form = formulaire(f, false);
    modale(`Propriétés : ${f.titre}`, form.champs, [
      {
        texte: 'Exporter le fichier .ambon',
        action: () => {
          const utilisees = new Set(f.livret.blocs.flatMap((b) => b.images.map((i) => i.imageId)));
          const imagesPerso = [...biblio.values()].filter((i) => i.perso && utilisees.has(i.id));
          telecharger(`${f.titre || 'livret'}.ambon`, JSON.stringify({ ambon: 1, fiche: { ...f, livret: { ...f.livret, imagesPerso } } }, null, 2));
          return false;
        },
      },
      { texte: 'Annuler', action: () => undefined },
      {
        texte: 'Enregistrer',
        principal: true,
        action: async () => {
          const v = form.lire();
          const ancienneParoisse = f.paroisse;
          Object.assign(f, { titre: v.titre || f.titre, date: v.date, categorie: v.categorie, paroisse: v.paroisse, statut: v.statut, modele: v.modele, favori: v.favori, etiquettes: v.etiquettes });
          if (v.paroisse !== ancienneParoisse)
            appliquerParoisse(
              f.livret,
              paroisses.find((p) => p.id === v.paroisse),
              biblio,
            );
          await enregistrer('livrets', f);
          await recharger();
        },
      },
    ]);
  };

  const importerFichier = async () => {
    const fichier = await choisirFichier('.ambon,application/json');
    if (!fichier) return;
    try {
      const d = JSON.parse(await fichier.text());
      // Deux formats : fiche complète (export de la bibliothèque) ou livret seul (premier prototype).
      const livret: Livret = d.fiche?.livret ?? d;
      if (livret.version !== 1 || !Array.isArray(livret.blocs)) throw new Error('format');
      if (Array.isArray(livret.imagesPerso)) await enregistrerImagesPerso(biblio, livret.imagesPerso as ImageBibliotheque[]);
      delete livret.imagesPerso;
      const t = maintenant();
      const titre = d.fiche?.titre ?? livret.blocs.find((b: { type: string }) => b.type === 'titre')?.titre ?? fichier.name.replace(/\.ambon$/, '');
      const f: FicheLivret = {
        categorie: cats[0]?.id ?? '',
        paroisse: '',
        date: '',
        statut: 'brouillon',
        modele: false,
        favori: false,
        etiquettes: [],
        ...(d.fiche ?? {}),
        id: nouvelId('livret'),
        titre,
        cree: t,
        modifie: t,
        derniereOuverture: '',
        livret,
      };
      await enregistrer('livrets', f);
      await recharger();
      informer('Livret importé', `« ${f.titre} » a été ajouté à la bibliothèque.`);
    } catch {
      informer('Fichier illisible', 'Ce fichier n’est pas un livret Ambon.');
    }
  };

  const gererCategories = () => {
    const lignes = h('div', { class: 'liste-categories' });
    const brouillon = cats.map((c) => ({ ...c }));
    const supprimees: string[] = [];
    const dessiner = () =>
      lignes.replaceChildren(
        ...brouillon.map((c, i) => {
          const nom = entree(c.nom, { 'aria-label': 'Nom de la catégorie' });
          nom.addEventListener('input', () => (c.nom = nom.value));
          const utilises = fiches.filter((f) => f.categorie === c.id).length;
          return h(
            'div',
            { class: 'ligne-champs' },
            nom,
            h(
              'button',
              {
                disabled: i === 0,
                onclick: () => {
                  [brouillon[i - 1], brouillon[i]] = [brouillon[i], brouillon[i - 1]];
                  dessiner();
                },
              },
              'Monter',
            ),
            h(
              'button',
              {
                disabled: utilises > 0,
                title: utilises ? `${utilises} livret(s) dans cette catégorie` : '',
                onclick: () => {
                  supprimees.push(c.id);
                  brouillon.splice(i, 1);
                  dessiner();
                },
              },
              'Supprimer',
            ),
          );
        }),
        h(
          'button',
          {
            onclick: () => {
              brouillon.push({ id: nouvelId('cat'), nom: 'Nouvelle catégorie', ordre: brouillon.length });
              dessiner();
            },
          },
          '+ Ajouter une catégorie',
        ),
      );
    dessiner();
    modale('Catégories de livrets', [lignes], [
      { texte: 'Annuler', action: () => undefined },
      {
        texte: 'Enregistrer',
        principal: true,
        action: async () => {
          for (const id of supprimees) await supprimer('categories', id);
          for (const [i, c] of brouillon.entries()) await enregistrer('categories', { ...c, nom: c.nom.trim() || 'Sans nom', ordre: i });
          await recharger();
        },
      },
    ]);
  };

  const recherche = h('input', { type: 'search', placeholder: 'Rechercher un livret (titre, date, paroisse, chant utilisé)', 'aria-label': 'Rechercher' }) as HTMLInputElement;
  recherche.addEventListener('input', () => {
    etat.recherche = recherche.value;
    afficher();
  });
  const favoris = h('button', { 'aria-pressed': 'false' }, '★ Favoris');
  favoris.addEventListener('click', () => {
    etat.favoris = !etat.favoris;
    favoris.setAttribute('aria-pressed', String(etat.favoris));
    afficher();
  });
  choixEtiquette.addEventListener('change', () => {
    etat.etiquette = choixEtiquette.value;
    afficher();
  });
  const statut = liste(
    [
      ['', 'Statut : tous'],
      ['brouillon', 'Brouillon'],
      ['termine', 'Terminé'],
      ['modele', 'Modèle'],
    ],
    '',
    { 'aria-label': 'Statut' },
  );
  statut.addEventListener('change', () => {
    etat.statut = statut.value;
    afficher();
  });
  const tri = liste(
    (['date', 'nom', 'utilisation', 'modification', 'ajout'] as CleTri[]).map((t) => [t, `Trier : ${t === 'utilisation' ? 'dernière ouverture' : LIBELLES_TRI[t].toLowerCase()}`] as const),
    etat.tri,
    { 'aria-label': 'Trier' },
  );
  tri.addEventListener('change', () => {
    etat.tri = tri.value as CleTri;
    afficher();
  });

  conteneur.replaceChildren(
    h(
      'div',
      { class: 'ecran-biblio' },
      h(
        'div',
        { class: 'barre-outils' },
        h('strong', { class: 'titre-ecran' }, 'Livrets'),
        h('span', { class: 'espace' }),
        h('button', { onclick: () => void importerFichier() }, 'Importer un fichier .ambon'),
        h('button', { class: 'principal', onclick: () => void nouveau() }, 'Nouveau livret'),
      ),
      h('div', { class: 'barre-filtres' }, recherche, favoris, choixEtiquette, statut, tri),
      h('div', { class: 'corps-livrets' }, zoneCats, zoneListe),
    ),
  );
  afficher();
}
