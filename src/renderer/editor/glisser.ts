// Glisser-déposer d'images avec positions aimantées.
// L'image se dépose sur un bloc de l'aperçu ; la zone la plus proche s'allume pendant le glissement.

import type { PositionImage } from '../model';

export type SourceGlisser = { type: 'bloc'; blocId: string; imageBlocId: string; url: string } | { type: 'biblio'; imageId: string; url: string };

/** Sur un bloc, à une position aimantée ; ou entre deux blocs, après celui nommé. */
export type Depot = { blocId: string; position: PositionImage } | { apres: string };

interface Zone {
  position: PositionImage;
  libelle: string;
  aire: string;
}

function zonesPour(colonnes: number): { gabarit: string; lignes: string; hauteurMin: number; zones: Zone[] } {
  const zones: Zone[] = [
    { position: 'gauche', libelle: 'Haut gauche', aire: 'hg' },
    { position: 'droite', libelle: 'Haut droite', aire: 'hd' },
    { position: 'milieu-gauche', libelle: 'Milieu gauche', aire: 'mg' },
    { position: 'centre-milieu', libelle: 'Centre milieu', aire: 'cm' },
    { position: 'milieu-droite', libelle: 'Milieu droite', aire: 'md' },
    { position: 'bas-gauche', libelle: 'Bas gauche', aire: 'bg' },
    { position: 'bas-droite', libelle: 'Bas droite', aire: 'bd' },
    { position: 'dessus', libelle: 'Au-dessus', aire: 'h' },
    { position: 'dessous', libelle: 'En dessous', aire: 'b' },
    { position: 'filigrane', libelle: 'Filigrane', aire: 'f' },
  ];
  if (colonnes === 2)
    return {
      gabarit: `"h h h" "hg ch hd" "mg cm md" "bg cb bd" "b b b" "f f f"`,
      lignes: '1fr 1.3fr 1.3fr 1.3fr 1fr 1fr',
      hauteurMin: 170,
      zones: [...zones, { position: 'centre', libelle: 'Centre haut', aire: 'ch' }, { position: 'centre-bas', libelle: 'Centre bas', aire: 'cb' }],
    };
  return { gabarit: `"hg h hd" "mg cm md" "bg b bd" "f f f"`, lignes: '1fr 1fr 1fr 0.8fr', hauteurMin: 116, zones };
}

export function installerGlisser(options: {
  racine: HTMLElement;
  sourceDepuis: (cible: HTMLElement) => SourceGlisser | null;
  colonnesDuBloc: (blocId: string) => number;
  /** Un bloc qui n'est qu'une image n'a pas de positions : on dépose au-dessus ou au-dessous. */
  estImageSeule: (blocId: string) => boolean;
  deposer: (source: SourceGlisser, depot: Depot) => void;
  clic: (cible: HTMLElement, ev: PointerEvent) => void;
}) {
  let session: {
    source: SourceGlisser;
    x0: number;
    y0: number;
    cible: HTMLElement;
    bouge: boolean;
    fantome?: HTMLImageElement;
    calque?: HTMLDivElement;
    hauteurMin?: number;
    section?: HTMLElement;
    blocCourant?: string;
    depot?: Depot;
    trait?: HTMLDivElement;
  } | null = null;

  const nettoyer = () => {
    session?.fantome?.remove();
    session?.calque?.remove();
    session?.trait?.remove();
    session = null;
  };

  const sansZones = () => {
    session!.calque?.remove();
    session!.calque = undefined;
    session!.blocCourant = undefined;
  };

  /** Le pointeur est-il à la jointure de deux blocs ? Rien ne se place au-dessus du premier. */
  const jointure = (x: number, y: number): { apres: string; cadre: DOMRect; y: number } | undefined => {
    const sections = [...options.racine.querySelectorAll<HTMLElement>('.apercu .planche .bloc')];
    const ids = sections.map((s) => s.dataset.blocId!);
    const ordre = [...new Set(ids)];
    for (const [i, s] of sections.entries()) {
      const r = s.getBoundingClientRect();
      if (x < r.left || x > r.right) continue;
      // Un bloc coupé entre deux pages ne se joint aux autres que par son premier et son dernier morceau.
      if (ids.lastIndexOf(ids[i]) === i && y >= r.bottom - 9 && y <= r.bottom + 14) return { apres: ids[i], cadre: r, y: r.bottom + 2 };
      const avant = ordre[ordre.indexOf(ids[i]) - 1];
      if (avant && ids.indexOf(ids[i]) === i && y >= r.top - 10 && y <= r.top + 8) return { apres: avant, cadre: r, y: r.top - 3 };
    }
    return undefined;
  };

  const afficherZones = (section: HTMLElement) => {
    if (!session) return;
    const blocId = section.dataset.blocId!;
    if (session.blocCourant !== blocId) {
      session.calque?.remove();
      const { gabarit, lignes, hauteurMin, zones } = zonesPour(options.colonnesDuBloc(blocId));
      const calque = document.createElement('div');
      calque.className = 'zones-aimant';
      calque.style.gridTemplateAreas = gabarit;
      calque.style.gridTemplateRows = lignes;
      calque.style.gridTemplateColumns = '1fr 1.3fr 1fr';
      zones.forEach((z) => {
        const d = document.createElement('div');
        d.style.gridArea = z.aire;
        d.dataset.position = z.position;
        d.textContent = z.libelle;
        calque.appendChild(d);
      });
      document.body.appendChild(calque);
      session.calque = calque;
      session.hauteurMin = hauteurMin;
      session.blocCourant = blocId;
    }
    const r = section.getBoundingClientRect();
    const h = Math.max(r.height, session.hauteurMin!);
    Object.assign(session.calque!.style, {
      left: `${r.left}px`,
      top: `${r.top + r.height / 2 - h / 2}px`,
      width: `${r.width}px`,
      height: `${h}px`,
    });
  };

  options.racine.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const cible = ev.target as HTMLElement;
    const source = options.sourceDepuis(cible);
    if (!source) return;
    ev.preventDefault();
    session = { source, x0: ev.clientX, y0: ev.clientY, cible, bouge: false };
    cible.setPointerCapture(ev.pointerId);
  });

  options.racine.addEventListener('pointermove', (ev) => {
    if (!session) return;
    if (!session.bouge && Math.hypot(ev.clientX - session.x0, ev.clientY - session.y0) < 5) return;
    if (!session.bouge) {
      session.bouge = true;
      const f = document.createElement('img');
      f.className = 'fantome';
      f.src = session.source.url;
      f.alt = '';
      document.body.appendChild(f);
      session.fantome = f;
    }
    session.fantome!.style.left = `${ev.clientX}px`;
    session.fantome!.style.top = `${ev.clientY}px`;
    const j = jointure(ev.clientX, ev.clientY);
    if (j) {
      sansZones();
      session.trait ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'trait-depot' }));
      Object.assign(session.trait.style, { left: `${j.cadre.left}px`, top: `${j.y}px`, width: `${j.cadre.width}px` });
      session.depot = { apres: j.apres };
      return;
    }
    session.trait?.remove();
    session.trait = undefined;
    // Sur un bloc peu haut, les zones dépassent du bloc : tant que le pointeur y reste, on garde ce bloc.
    const c = session.calque?.getBoundingClientRect();
    const surZones = !!c && ev.clientX >= c.left && ev.clientX <= c.right && ev.clientY >= c.top && ev.clientY <= c.bottom;
    const section = (
      surZones
        ? session.section
        : document.elementsFromPoint(ev.clientX, ev.clientY).find((e) => (e as HTMLElement).matches?.('.apercu .bloc'))
    ) as HTMLElement | undefined;
    if (!section || options.estImageSeule(section.dataset.blocId!)) {
      sansZones();
      session.depot = undefined;
      return;
    }
    session.section = section;
    afficherZones(section);
    let trouve: PositionImage | undefined;
    session.calque!.querySelectorAll<HTMLElement>('div').forEach((z) => {
      const r = z.getBoundingClientRect();
      const dedans = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      z.classList.toggle('active', dedans);
      if (dedans) trouve = z.dataset.position as PositionImage;
    });
    session.depot = trouve ? { blocId: section.dataset.blocId!, position: trouve } : undefined;
  });

  const fin = (ev: PointerEvent) => {
    if (!session) return;
    const s = session;
    nettoyer();
    if (!s.bouge) options.clic(s.cible, ev);
    else if (s.depot) options.deposer(s.source, s.depot);
  };
  options.racine.addEventListener('pointerup', fin);
  options.racine.addEventListener('pointercancel', () => nettoyer());
}
