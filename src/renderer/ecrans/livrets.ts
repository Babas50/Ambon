// Bibliothèque des livrets : catégories modifiables, modèles, brouillons, recherche par titre, date, paroisse ou chant.

import type { Livret } from '../model';
import { nouveauLivret, nouvelId, REGLAGES_PAR_DEFAUT } from '../model';
import { charger, enregistrer, lire, maintenant, supprimer } from '../donnees/depot';
import { choixEtiquettes, choixTous, correspond, LIBELLES_TRI, toutesLesEtiquettes, trier, type CleTri } from '../donnees/recherche';
import type { Categorie, FicheLivret, Paroisse } from '../donnees/types';
import { fichesParoisse, nomParoisseDuLivret } from '../donnees/paroisse';
import type { ImageBibliotheque } from '../library/images';
import { enregistrerImagesPerso } from '../library/images';
import { champ, choisirFichier, confirmer, dateLisible, entree, h, informer, liste, modale, remplirListe, telecharger } from '../ui';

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

/**
 * Applique la paroisse au bloc titre : nom et commune en sous-titre, logo en haut à gauche.
 * `ancienLogo` est celui qu'Ambon avait placé : il s'en va même si la paroisse n'a plus de logo.
 */
function appliquerParoisse(l: Livret, p: Pick<Paroisse, 'nom' | 'logo'>, commune: string, ancienLogo: string | undefined, biblio: Map<string, ImageBibliotheque>) {
  const titre = l.blocs.find((b) => b.type === 'titre');
  if (!titre) return;
  titre.sousTitre = [p.nom, commune].filter(Boolean).join(', ');
  if (titre.images.some((i) => i.imageId === p.logo)) return;
  if (ancienLogo) titre.images = titre.images.filter((i) => i.imageId !== ancienLogo);
  if (p.logo && biblio.has(p.logo)) {
    titre.images = titre.images.filter((i) => !biblio.get(i.imageId)?.usage.includes('logo'));
    titre.images.unshift({ id: nouvelId('img'), imageId: p.logo, position: 'gauche', largeur: 24, opacite: 1 });
  }
}

function chantsDuLivret(f: FicheLivret): string[] {
  return f.livret.blocs.filter((b) => b.type === 'chant').map((b) => b.titre);
}

export async function ecranLivrets(conteneur: HTMLElement, biblio: Map<string, ImageBibliotheque>, ouvrirLivret: (f: FicheLivret) => void, ouvrirArchives: () => void, ouvrirConvertisseur: () => void, surSuppression: (id: string) => void) {
  let fiches = await charger('livrets');
  let cats = await categories();
  let paroisses = await fichesParoisse();
  const nombreArchives = (await charger('archives')).length;
  const etat = { categorie: '', recherche: '', favoris: false, etiquette: '', statut: '', tri: 'date' as CleTri };

  const zoneCats = h('nav', { class: 'categories', 'aria-label': 'Catégories' });
  const zoneListe = h('ul', { class: 'liste-livrets' });
  const choixEtiquette = h('select', { 'aria-label': 'Filtrer : Étiquette' }) as HTMLSelectElement;

  const recharger = async () => {
    fiches = await charger('livrets');
    cats = await categories();
    paroisses = await fichesParoisse();
    afficher();
  };

  const lieu = (f: FicheLivret) => [nomParoisseDuLivret(f, paroisses), f.commune].filter(Boolean).join(', ');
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
      h('button', { class: 'gerer', onclick: ouvrirArchives, title: 'Anciens livrets conservés en PDF' }, `Archives (${nombreArchives})`),
      h('button', { class: 'gerer', onclick: ouvrirConvertisseur, title: 'Un dossier de documents Word, converti en PDF légers' }, 'Convertir Word en PDF'),
    );
    const etiquettes = toutesLesEtiquettes(fiches);
    if (!etiquettes.includes(etat.etiquette)) etat.etiquette = '';
    remplirListe(choixEtiquette, choixEtiquettes(etiquettes), etat.etiquette);
    let visibles = fiches.filter(
      (f) =>
        (etat.categorie === '' || (etat.categorie === 'modeles' ? f.modele : f.categorie === etat.categorie)) &&
        correspond(etat.recherche, f.titre, f.date, dateLisible(f.date), lieu(f), chantsDuLivret(f), f.etiquettes) &&
        (!etat.favoris || f.favori) &&
        (!etat.etiquette || f.etiquettes.includes(etat.etiquette)) &&
        (!etat.statut || (etat.statut === 'modele' ? f.modele : !f.modele && f.statut === etat.statut)),
    );
    visibles = trier(visibles, etat.tri, { nom: (f) => f.titre, ajout: (f) => f.cree, modification: (f) => f.modifie, utilisation: (f) => f.derniereOuverture, date: (f) => f.date });
    zoneListe.replaceChildren();
    if (!visibles.length) zoneListe.append(h('li', { class: 'vide' }, fiches.length ? 'Aucun livret ne correspond.' : 'Aucun livret. Cliquez sur « Nouveau livret ».'));
    for (const f of visibles) {
      const infos = [f.date ? dateLisible(f.date) : '', f.modele ? 'modèle' : f.statut === 'termine' ? 'terminé' : 'brouillon', nomCategorie(f.categorie), lieu(f), `${f.livret.pages} pages`]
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
    // Un livret existant garde le nom et le logo de sa création, sauf choix explicite de la paroisse actuelle.
    const actuelle = paroisses.length === 1 ? paroisses[0] : undefined;
    const figee = !avecSource && f.paroisse ? nomParoisseDuLivret(f as FicheLivret, paroisses) : '';
    const aJour = !!actuelle && figee === actuelle.nom && (f.paroisseLogo ?? actuelle.logo) === actuelle.logo;
    const paroisse = liste(
      [
        ['', 'Aucune'],
        ...(figee ? [['figee', aJour ? figee : `${figee} (celle du livret)`] as const] : []),
        ...(actuelle && !aJour ? [['actuelle', figee ? `${actuelle.nom} (paroisse actuelle)` : actuelle.nom] as const] : []),
      ],
      figee ? 'figee' : avecSource && f.paroisse !== '' && actuelle ? 'actuelle' : '',
    );
    const communes = [...new Set([...(actuelle?.communes ?? []), ...(f.commune ? [f.commune] : [])])];
    const commune = liste([['', 'Non précisée'], ...communes.map((c) => [c, c] as const)], f.commune ?? '');
    const accorder = () => (commune.disabled = !paroisse.value);
    paroisse.addEventListener('change', accorder);
    accorder();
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
      h('div', { class: 'ligne-champs' }, champ('Paroisse', paroisse), champ('Commune', commune)),
      paroisses.length > 1 ? h('p', { class: 'aide' }, 'Plusieurs paroisses sont enregistrées : choisissez d’abord celle à garder dans l’onglet Paroisse.') : '',
      champ('Statut', statut),
      avecSource ? champ('À partir de (l’original n’est pas modifié)', source) : '',
      h('div', { class: 'ligne-champs' }, h('label', { class: 'case' }, modele, ' Modèle'), h('label', { class: 'case' }, favori, ' Favori')),
      champ('Étiquettes', etiquettes),
    ];
    const lire = () => ({
      titre: titre.value.trim(),
      date: date.value,
      categorie: categorie.value,
      choixParoisse: paroisse.value as '' | 'figee' | 'actuelle',
      commune: paroisse.value ? commune.value : '',
      actuelle,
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
          const p = v.choixParoisse ? v.actuelle : undefined;
          if (p) appliquerParoisse(livret, p, v.commune, source?.paroisseLogo ?? paroisses.find((x) => x.id === source?.paroisse)?.logo, biblio);
          const t = maintenant();
          const f: FicheLivret = { id: nouvelId('livret'), titre, date: v.date, categorie: v.categorie, paroisse: p?.id ?? '', paroisseNom: p?.nom ?? '', paroisseLogo: p?.logo ?? '', commune: v.commune, statut: v.statut, modele: v.modele, favori: v.favori, etiquettes: v.etiquettes, cree: t, modifie: t, derniereOuverture: t, livret };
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
          const ancienLogo = f.paroisseLogo ?? paroisses.find((p) => p.id === f.paroisse)?.logo ?? '';
          const nomFige = nomParoisseDuLivret(f, paroisses);
          if (v.choixParoisse === 'actuelle' && v.actuelle) {
            appliquerParoisse(f.livret, v.actuelle, v.commune, ancienLogo, biblio);
            Object.assign(f, { paroisse: v.actuelle.id, paroisseNom: v.actuelle.nom, paroisseLogo: v.actuelle.logo });
          } else if (v.choixParoisse === 'figee') {
            const titreBloc = f.livret.blocs.find((b) => b.type === 'titre');
            if (titreBloc && v.commune !== (f.commune ?? '')) titreBloc.sousTitre = [nomFige, v.commune].filter(Boolean).join(', ');
            Object.assign(f, { paroisseNom: nomFige, paroisseLogo: ancienLogo });
          } else Object.assign(f, { paroisse: '', paroisseNom: '', paroisseLogo: '' });
          Object.assign(f, { titre: v.titre || f.titre, date: v.date, categorie: v.categorie, commune: v.commune, statut: v.statut, modele: v.modele, favori: v.favori, etiquettes: v.etiquettes });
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
      choixTous('Statut'),
      ['brouillon', 'Brouillon'],
      ['termine', 'Terminé'],
      ['modele', 'Modèle'],
    ],
    '',
    { 'aria-label': 'Filtrer : Statut' },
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
      h('div', { class: 'barre-filtres' }, recherche, favoris, statut, choixEtiquette, tri),
      h('div', { class: 'corps-livrets' }, zoneCats, zoneListe),
    ),
  );
  afficher();
}
