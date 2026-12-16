#!/usr/bin/env python3
"""Génère le fonds d'images originales d'Ambon (SVG) et leur manifeste (source, auteur, licence).

Toutes les images sont des créations originales dessinées par ce script : aucune n'est copiée
d'une œuvre existante. Relancer le script régénère les fichiers à l'identique.
Usage : python3 scripts/generer_images.py
"""
import json
import math
import os

DOSSIER = os.path.join(os.path.dirname(__file__), '..', 'public', 'bibliotheque', 'images')
ENCRE = '#2b2b2b'
AUTEUR = 'Projet Ambon (dessin vectoriel original généré par programme, avec l’aide de Claude, IA d’Anthropic)'
SOURCE = 'Création originale Ambon, scripts/generer_images.py'
LICENCE = 'CC0 1.0 (domaine public)'
URL_LICENCE = 'https://creativecommons.org/publicdomain/zero/1.0/deed.fr'
DATE = '2026-12-16'


def svg(largeur, hauteur, corps, trait=3.2):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {largeur} {hauteur}" width="{largeur}" height="{hauteur}">\n'
        f'<g fill="none" stroke="{ENCRE}" stroke-width="{trait}" stroke-linecap="round" stroke-linejoin="round">\n'
        f'{corps}\n</g>\n</svg>\n'
    )


def f(x):
    return f'{x:.1f}'.rstrip('0').rstrip('.')


def rayons(cx, cy, r1, r2, n, sauf=(), decalage=0.0):
    lignes = []
    for i in range(n):
        a = 2 * math.pi * i / n + decalage
        deg = round(math.degrees(a)) % 360
        if any(abs(deg - s) < 8 or abs(deg - s) > 352 for s in sauf):
            continue
        lignes.append(
            f'<path d="M{f(cx + r1 * math.cos(a))} {f(cy + r1 * math.sin(a))}L{f(cx + r2 * math.cos(a))} {f(cy + r2 * math.sin(a))}"/>'
        )
    return '\n'.join(lignes)


# ---------- Illustrations au trait ----------

def croix_glorieuse():
    croix = 'M92 26H108V64H142V80H108V186H92V80H58V64H92Z'
    return svg(200, 200, rayons(100, 72, 44, 66, 24, sauf=(0, 90, 180, 270)) + f'\n<path d="{croix}" fill="#fff"/>')


AILE = 'M90 108C72 88 46 68 16 56C30 74 40 84 48 92C40 92 32 90 24 88C38 102 54 112 70 116C62 118 54 118 46 118C60 126 74 128 88 124'


def colombe(remplie=False):
    corps = []
    rempl = f' fill="{ENCRE}"' if remplie else ' fill="#fff"'
    corps.append(f'<path d="{AILE}Z"{rempl}/>')
    corps.append(f'<path d="{AILE}Z" transform="translate(200 0) scale(-1 1)"{rempl}/>')
    if not remplie:
        for d in ('M78 100C62 88 46 78 30 70', 'M76 110C62 104 50 100 38 98'):
            corps.append(f'<path d="{d}"/>')
            corps.append(f'<path d="{d}" transform="translate(200 0) scale(-1 1)"/>')
    corps.append(f'<path d="M100 52L86 60L90 88C92 98 92 106 88 116C86 130 90 144 100 150C110 144 114 130 112 116C108 106 108 98 110 88L114 60Z"{rempl}/>')
    corps.append(f'<circle cx="100" cy="156" r="10"{rempl}/>')
    corps.append(f'<path d="M95 164L100 174L105 164"{rempl}/>')
    if not remplie:
        corps.append('<path d="M94 62L96 84M106 62L104 84M100 56V84"/>')
    return svg(200, 200, '\n'.join(corps))


def epi(cx=100, base=188, haut=38, echelle=1.0, remplie=False, feuille=True):
    e = echelle
    corps = [f'<path d="M{cx} {base}C{cx} {base - 60 * e} {cx + 2 * e} {haut + 70 * e} {cx} {haut + 20 * e}"/>']
    rempl = f' fill="{ENCRE}"' if remplie else ' fill="#fff"'
    for i in range(6):
        y = haut + 30 * e + i * 17 * e
        for cote in (-1, 1):
            gx = cx + cote * 9 * e
            corps.append(
                f'<ellipse cx="{f(gx)}" cy="{f(y)}" rx="{f(6.5 * e)}" ry="{f(12 * e)}" transform="rotate({cote * 28} {f(gx)} {f(y)})"{rempl}/>'
            )
            corps.append(
                f'<path d="M{f(gx + cote * 5 * e)} {f(y - 10 * e)}L{f(gx + cote * 22 * e)} {f(y - 44 * e)}" stroke-width="{f(1.8 * e)}"/>'
            )
    corps.append(f'<ellipse cx="{cx}" cy="{f(haut + 14 * e)}" rx="{f(6 * e)}" ry="{f(12 * e)}"{rempl}/>')
    corps.append(f'<path d="M{cx} {f(haut + 2 * e)}V{f(haut - 30 * e)}" stroke-width="{f(1.8 * e)}"/>')
    if feuille:
        corps.append(
            f'<path d="M{cx} {f(base - 30 * e)}C{f(cx - 20 * e)} {f(base - 44 * e)} {f(cx - 36 * e)} {f(base - 70 * e)} {f(cx - 40 * e)} {f(base - 96 * e)}'
            f'C{f(cx - 26 * e)} {f(base - 76 * e)} {f(cx - 12 * e)} {f(base - 60 * e)} {cx} {f(base - 46 * e)}"{rempl}/>'
        )
    return '\n'.join(corps)


def epi_de_ble():
    return svg(200, 200, epi())


def cierge():
    corps = [
        '<path d="M78 78C84 74 92 76 96 72C100 78 106 74 112 76C116 74 120 76 122 78V182H78Z" fill="#fff"/>',
        '<path d="M112 76C113 86 116 92 115 100"/>',
        '<path d="M66 182H134C134 188 130 192 124 192H76C70 192 66 188 66 182Z" fill="#fff"/>',
        '<path d="M100 72V62"/>',
        '<path d="M100 22C108 34 114 44 112 52C110 60 104 64 100 64C96 64 90 60 88 52C86 44 92 34 100 22Z" fill="#fff"/>',
        '<path d="M100 40C103 46 104 52 100 56C96 52 97 46 100 40Z"/>',
        rayons(100, 46, 30, 40, 12, sauf=(90,)),
        '<path d="M88 110H112M88 118H112M100 104V126"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def chrisme(trait=3.2):
    corps = [
        '<circle cx="100" cy="100" r="82"/>',
        '<path d="M50 50L150 150M150 50L50 150"/>',
        '<path d="M100 26V174"/>',
        '<path d="M100 28H118C130 28 138 36 138 48C138 60 130 68 118 68H100"/>',
        '<path d="M30 118L40 88L50 118M34 108H46"/>',
        '<path d="M150 96C150 110 155 118 160 118C165 118 167 112 167 104C167 112 169 118 174 118C179 118 184 110 184 96"/>',
    ]
    return svg(200, 200, '\n'.join(corps), trait)


def ichthus(trait=3.4):
    return svg(220, 140, '<path d="M28 112Q110 -6 196 70Q110 146 28 28"/>\n<circle cx="172" cy="64" r="3.5" fill="#2b2b2b"/>', trait)


def calice():
    corps = [
        '<circle cx="100" cy="46" r="24" fill="#fff"/>',
        '<path d="M100 32V60M88 44H112" stroke-width="2.4"/>',
        rayons(100, 46, 30, 40, 16, sauf=(90,)),
        '<path d="M60 82H140C140 116 124 136 100 140C76 136 60 116 60 82Z" fill="#fff"/>',
        '<path d="M66 96H134"/>',
        '<path d="M100 140V170"/>',
        '<ellipse cx="100" cy="154" rx="9" ry="5" fill="#fff"/>',
        '<path d="M68 186C72 174 86 168 100 168C114 168 128 174 132 186Z" fill="#fff"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def raisin():
    corps = [
        '<path d="M104 58C104 44 110 32 122 24"/>',
        '<path d="M122 24C136 18 156 22 164 36C150 34 140 40 138 50C132 42 124 40 116 44C122 38 124 30 122 24Z" fill="#fff"/>',
        '<path d="M122 24L146 38"/>',
        '<path d="M98 50C88 42 80 44 78 52C76 60 84 62 88 56"/>',
    ]
    rangs = [4, 4, 3, 3, 2, 1]
    r = 11
    for i, n in enumerate(rangs):
        y = 72 + i * 19
        x0 = 104 - (n - 1) * r
        for j in range(n):
            corps.append(f'<circle cx="{f(x0 + j * 2 * r + (i % 2) * 2)}" cy="{f(y)}" r="{r}" fill="#fff"/>')
    return svg(200, 200, '\n'.join(corps))


def etoile_points(cx, cy, n, ext, inte, long_bas=None):
    pts = []
    for i in range(2 * n):
        a = -math.pi / 2 + math.pi * i / n
        r = ext if i % 2 == 0 else inte
        if long_bas and i == n:
            r = long_bas
        pts.append(f'{f(cx + r * math.cos(a))} {f(cy + r * math.sin(a))}')
    return 'M' + 'L'.join(pts) + 'Z'


def etoile():
    corps = [
        f'<path d="{etoile_points(100, 82, 8, 62, 14, long_bas=104)}" fill="#fff"/>',
        f'<path d="{etoile_points(100, 82, 4, 30, 8)}"/>',
        f'<path d="{etoile_points(36, 40, 4, 10, 3)}"/>',
        f'<path d="{etoile_points(164, 132, 4, 9, 3)}"/>',
        f'<path d="{etoile_points(158, 36, 4, 6, 2)}"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def couronne_avent():
    corps = ['<ellipse cx="100" cy="160" rx="82" ry="24"/>', '<ellipse cx="100" cy="160" rx="62" ry="14"/>']
    for i in range(18):
        a = 2 * math.pi * i / 18
        x = 100 + 72 * math.cos(a)
        y = 160 + 19 * math.sin(a)
        corps.append(f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="7" ry="3.5" transform="rotate({f(math.degrees(a) + 60)} {f(x)} {f(y)})"/>')
    bougies = [(52, 150, 62), (82, 168, 70), (118, 168, 70), (148, 150, 62)]
    for x, bas, haut in bougies:
        sommet = bas - haut
        corps.append(f'<path d="M{x - 8} {bas}V{sommet}H{x + 8}V{bas}" fill="#fff"/>')
        corps.append(f'<path d="M{x} {sommet}V{sommet - 6}"/>')
        corps.append(
            f'<path d="M{x} {sommet - 26}C{x + 5} {sommet - 18} {x + 6} {sommet - 12} {x} {sommet - 6}C{x - 6} {sommet - 12} {x - 5} {sommet - 18} {x} {sommet - 26}Z" fill="#fff"/>'
        )
    return svg(200, 200, '\n'.join(corps))


def livre_ouvert():
    page = 'M100 62C80 50 50 50 24 58V152C50 144 80 144 100 156Z'
    corps = [f'<path d="{page}" fill="#fff"/>', f'<path d="{page}" fill="#fff" transform="translate(200 0) scale(-1 1)"/>']
    for i in range(6):
        y = 76 + i * 12
        corps.append(f'<path d="M36 {y}C56 {y - 4} 76 {y - 4} 90 {y + 2}" stroke-width="2"/>')
    corps.append('<path d="M140 74V124M126 90H154" stroke-width="3.6"/>')
    corps.append('<path d="M100 156V176M92 176H108"/>')
    return svg(200, 200, '\n'.join(corps))


def coquille():
    corps = []
    cx, cy, r = 100, 132, 78
    pts = []
    n = 9
    for i in range(n + 1):
        a = math.pi + math.pi * i / n
        pts.append((cx + r * math.cos(a), cy + r * 0.92 * math.sin(a)))
    d = f'M{cx} {cy}L{f(pts[0][0])} {f(pts[0][1])}'
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[i + 1]
        d += f'A{f(r * 0.18)} {f(r * 0.18)} 0 0 1 {f(x2)} {f(y2)}'
    d += 'Z'
    corps.append(f'<path d="{d}" fill="#fff"/>')
    for x, y in pts[1:-1]:
        corps.append(f'<path d="M{cx} {cy}L{f(x)} {f(y)}" stroke-width="2"/>')
    corps.append(f'<path d="M80 132H120L114 146H86Z" fill="#fff"/>')
    for x, y in ((84, 166), (100, 176), (116, 166)):
        corps.append(f'<path d="M{x} {y - 10}C{x + 4} {y - 4} {x + 5} {y} {x} {y + 4}C{x - 5} {y} {x - 4} {y - 4} {x} {y - 10}Z"/>')
    return svg(200, 200, '\n'.join(corps))


def alliances():
    corps = [
        '<circle cx="80" cy="118" r="38"/>',
        '<circle cx="80" cy="118" r="31"/>',
        '<circle cx="120" cy="118" r="38" fill="none"/>',
        '<circle cx="120" cy="118" r="31"/>',
        '<path d="M100 22V62M86 36H114"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def rameau_olivier():
    p0, p1, p2, p3 = (30, 170), (70, 140), (110, 100), (170, 40)

    def bez(t):
        u = 1 - t
        x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
        dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0])
        dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1])
        return x, y, math.atan2(dy, dx)

    corps = [f'<path d="M{p0[0]} {p0[1]}C{p1[0]} {p1[1]} {p2[0]} {p2[1]} {p3[0]} {p3[1]}"/>']
    for i in range(10):
        t = 0.12 + i * 0.088
        x, y, a = bez(t)
        cote = 1 if i % 2 == 0 else -1
        angle = a + cote * math.radians(40)
        lx = x + 17 * math.cos(angle)
        ly = y + 17 * math.sin(angle)
        corps.append(f'<ellipse cx="{f(lx)}" cy="{f(ly)}" rx="17" ry="5.5" transform="rotate({f(math.degrees(angle))} {f(lx)} {f(ly)})" fill="#fff"/>')
    for t, cote in ((0.3, 1), (0.55, -1), (0.75, 1)):
        x, y, a = bez(t)
        n = a + cote * math.pi / 2
        corps.append(f'<ellipse cx="{f(x + 10 * math.cos(n))}" cy="{f(y + 10 * math.sin(n))}" rx="6" ry="8" fill="#fff"/>')
    corps.append(f'<ellipse cx="174" cy="36" rx="12" ry="4.5" transform="rotate(-48 174 36)" fill="#fff"/>')
    return svg(200, 200, '\n'.join(corps))


# ---------- Filigranes (formes pleines ou traits épais : l'opacité se règle dans Ambon) ----------

def filigrane_croix():
    d = (
        'M88 10H112L108 52Q118 60 130 58L174 54V80L130 76Q118 74 108 82L114 188H86L92 82Q82 74 70 76L26 80V54L70 58Q82 60 92 52Z'
    )
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200"><path d="{d}" fill="{ENCRE}"/></svg>\n'


def filigrane_epis():
    corps = []
    for angle in (-32, 0, 32):
        corps.append(f'<g transform="rotate({angle} 100 190)">{epi(remplie=True, feuille=False)}</g>')
    return svg(200, 200, '\n'.join(corps), 2.2)


def filigrane_rosace():
    corps = ['<circle cx="100" cy="100" r="90"/>', '<circle cx="100" cy="100" r="45"/>']
    for i in range(12):
        a = 2 * math.pi * i / 12
        corps.append(f'<circle cx="{f(100 + 45 * math.cos(a))}" cy="{f(100 + 45 * math.sin(a))}" r="45"/>')
    corps.append('<circle cx="100" cy="100" r="10"/>')
    return svg(200, 200, '\n'.join(corps), 2.6)


# ---------- Ornements (séparateurs horizontaux) ----------

def separateur_fleuron():
    corps = [
        '<path d="M20 30H250M350 30H580"/>',
        '<path d="M300 12L318 30L300 48L282 30Z" fill="#fff"/>',
        '<path d="M300 22V38M292 30H308" stroke-width="2.4"/>',
        '<path d="M250 30C262 18 270 18 278 30M350 30C338 18 330 18 322 30"/>',
        '<path d="M250 30C262 42 270 42 278 30M350 30C338 42 330 42 322 30"/>',
        '<circle cx="232" cy="30" r="3" fill="#2b2b2b"/><circle cx="368" cy="30" r="3" fill="#2b2b2b"/>',
    ]
    return svg(600, 60, '\n'.join(corps), 2.6)


def separateur_epis():
    corps = ['<path d="M30 40H230M370 40H570"/>']
    corps.append(f'<g transform="translate(300 40) rotate(-90) scale(0.42) translate(-100 -188)">{epi(feuille=False)}</g>')
    corps.append(f'<g transform="translate(300 40) rotate(90) scale(0.42) translate(-100 -188)">{epi(feuille=False)}</g>')
    corps.append('<circle cx="300" cy="40" r="5" fill="#2b2b2b"/>')
    return svg(600, 80, '\n'.join(corps), 2.6)


def separateur_croix():
    corps = ['<path d="M40 30H270M330 30H560"/>', '<path d="M300 8V52M286 22H314" stroke-width="3.4"/>', '<circle cx="300" cy="30" r="20"/>']
    return svg(600, 60, '\n'.join(corps), 2.6)


IMAGES = [
    # id, titre, fonction, thèmes, usages
    ('croix-glorieuse', 'Croix glorieuse', croix_glorieuse, ['croix', 'Pâques', 'temps ordinaire'], ['illustration']),
    ('colombe', 'Colombe', colombe, ['Esprit Saint', 'Pentecôte', 'baptême', 'confirmation'], ['illustration']),
    ('epi-de-ble', 'Épi de blé', epi_de_ble, ['eucharistie', 'moisson', 'communion'], ['illustration']),
    ('cierge', 'Cierge', cierge, ['lumière', 'Pâques', 'baptême', 'défunts'], ['illustration']),
    ('chrisme', 'Chrisme alpha oméga', chrisme, ['Christ', 'Pâques'], ['illustration']),
    ('ichthus', 'Poisson (ichthus)', ichthus, ['Christ', 'symbole ancien'], ['illustration']),
    ('calice-hostie', 'Calice et hostie', calice, ['eucharistie', 'communion', 'Jeudi saint'], ['illustration']),
    ('grappe-raisin', 'Grappe de raisin', raisin, ['eucharistie', 'vigne'], ['illustration']),
    ('etoile', 'Étoile', etoile, ['Noël', 'Épiphanie'], ['illustration']),
    ('couronne-avent', 'Couronne de l’Avent', couronne_avent, ['Avent'], ['illustration']),
    ('livre-ouvert', 'Livre ouvert', livre_ouvert, ['Parole', 'lectures', 'Évangile'], ['illustration']),
    ('coquille', 'Coquille et eau', coquille, ['baptême'], ['illustration']),
    ('alliances', 'Alliances et croix', alliances, ['mariage'], ['illustration']),
    ('rameau-olivier', 'Rameau d’olivier', rameau_olivier, ['paix', 'Rameaux'], ['illustration']),
    ('filigrane-croix', 'Croix (filigrane)', filigrane_croix, ['croix'], ['filigrane']),
    ('filigrane-chrisme', 'Chrisme (filigrane)', lambda: chrisme(9), ['Christ', 'Pâques'], ['filigrane']),
    ('filigrane-colombe', 'Colombe (filigrane)', lambda: colombe(remplie=True), ['Esprit Saint', 'Pentecôte'], ['filigrane']),
    ('filigrane-epis', 'Trois épis (filigrane)', filigrane_epis, ['eucharistie', 'moisson'], ['filigrane']),
    ('filigrane-rosace', 'Rosace (filigrane)', filigrane_rosace, ['décor'], ['filigrane']),
    ('filigrane-ichthus', 'Poisson (filigrane)', lambda: ichthus(10), ['Christ'], ['filigrane']),
    ('separateur-fleuron', 'Séparateur fleuron', separateur_fleuron, ['décor'], ['ornement']),
    ('separateur-epis', 'Séparateur épis', separateur_epis, ['décor', 'eucharistie'], ['ornement']),
    ('separateur-croix', 'Séparateur croix', separateur_croix, ['décor', 'croix'], ['ornement']),
]


def ratio(contenu):
    import re

    m = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', contenu)
    return round(float(m.group(1)) / float(m.group(2)), 4)


def main():
    os.makedirs(DOSSIER, exist_ok=True)
    manifeste = []
    for ident, titre, fonction, themes, usages in IMAGES:
        contenu = fonction()
        fichier = f'{ident}.svg'
        with open(os.path.join(DOSSIER, fichier), 'w', encoding='utf-8') as sortie:
            sortie.write(contenu)
        manifeste.append(
            {
                'id': ident,
                'titre': titre,
                'fichier': fichier,
                'theme': themes,
                'usage': usages,
                'ratio': ratio(contenu),
                'auteur': AUTEUR,
                'source': SOURCE,
                'licence': LICENCE,
                'urlLicence': URL_LICENCE,
                'creditObligatoire': False,
                'statutDroits': 'libre',
                'dateAjout': DATE,
            }
        )
    with open(os.path.join(DOSSIER, 'manifest.json'), 'w', encoding='utf-8') as sortie:
        json.dump({'version': 1, 'images': manifeste}, sortie, ensure_ascii=False, indent=2)
        sortie.write('\n')
    print(f'{len(manifeste)} images écrites dans {os.path.normpath(DOSSIER)}')


if __name__ == '__main__':
    main()
