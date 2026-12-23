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
DATE_AJOUTS = '2026-12-23'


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


# ---------- Illustrations ajoutées le 23/12/2026 ----------

def agneau(remplie=False):
    laine = (
        'M58 104C52 92 62 82 72 86C76 76 90 76 95 84C102 76 116 78 119 87C130 83 141 92 138 102C148 107 148 121 138 125'
        'C138 136 124 141 117 134C110 143 96 142 91 134C83 142 69 138 68 128C56 128 50 114 58 104Z'
    )
    pattes = ''.join(f'<path d="M{x} 130V170H{x + 10}V130" fill="{ENCRE if remplie else "#fff"}"/>' for x in (70, 84, 112, 126))
    tete = 'M58 74C48 72 36 80 27 92C24 98 30 104 38 102C48 106 62 106 68 96C74 86 70 76 58 74Z'
    oreille = 'M60 76C70 72 80 78 82 90C74 92 64 88 60 76Z'
    rempl = ENCRE if remplie else '#fff'
    corps = [
        # Hampe et étendard de la Résurrection, derrière l'agneau.
        '<path d="M108 172V20M98 32H118"/>',
        f'<path d="M108 44H164L152 57L164 70H108Z" fill="{rempl}"/>',
        '' if remplie else '<path d="M130 47V67M120 57H140"/>',
        pattes,
        f'<path d="{laine}" fill="{rempl}"/>',
        f'<path d="M138 104C150 100 156 108 152 118C146 120 140 118 138 114" fill="{rempl}"/>',
        '' if remplie else '<path d="M78 104C82 98 90 98 92 104M100 112C104 106 112 106 114 112M82 120C86 114 94 114 96 120M116 98C120 93 126 94 128 99"/>',
        f'<path d="{tete}" fill="{rempl}"/>',
        f'<path d="{oreille}" fill="{rempl}"/>',
        '' if remplie else f'<circle cx="48" cy="87" r="2.4" fill="{ENCRE}"/>',
        '<ellipse cx="54" cy="60" rx="22" ry="6"/>',
    ]
    return svg(200, 200, '\n'.join(c for c in corps if c))


def ancre():
    corps = [
        '<circle cx="100" cy="34" r="14"/>',
        '<path d="M94 48H106V166L100 176L94 166Z" fill="#fff"/>',
        '<path d="M66 66H134V76H66Z" fill="#fff"/>',
        '<path d="M96 172C70 168 50 150 44 124L34 138C30 128 32 112 42 100C54 108 62 120 62 132L52 128C58 146 76 158 96 160Z" fill="#fff"/>',
    ]
    corps.append(f'<g transform="translate(200 0) scale(-1 1)">{corps[-1]}</g>')
    return svg(200, 200, '\n'.join(corps))


def mains_jointes():
    # Deux mains vues de trois quarts, paume contre paume, doigts vers le haut.
    corps = [
        '<path d="M104 28C112 24 118 30 119 40L126 96C130 112 138 124 148 136L126 166C112 156 102 146 98 132Z" fill="#fff"/>',
        '<path d="M100 26C92 22 86 28 84 38L74 92C70 110 62 124 50 136L74 168C92 158 104 144 106 126L107 44C107 34 105 28 100 26Z" fill="#fff"/>',
        '<path d="M92 40L86 96M99 42L96 100"/>',
        '<path d="M76 104C84 96 92 102 90 112L82 132" />',
        '<path d="M44 130L80 172L66 186L30 144Z" fill="#fff"/>',
        '<path d="M154 130L120 170L134 186L168 144Z" fill="#fff"/>',
        rayons(100, 60, 52, 66, 24, sauf=(15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165)),
    ]
    return svg(200, 200, '<g transform="translate(7 12) scale(0.93)">' + '\n'.join(corps) + '</g>')


def palme():
    corps = []
    p0, p1, p2 = (50, 188), (70, 112), (134, 54)
    for i in range(15):
        t = 0.2 + i * 0.054
        x = (1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * p1[0] + t * t * p2[0]
        y = (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * p1[1] + t * t * p2[1]
        a = math.atan2(2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]))
        long = 60 * math.sin(math.pi * (0.2 + 0.72 * (1 - t))) + 8
        for cote in (-1, 1):
            b = a + cote * math.radians(46)
            n = b + math.pi / 2
            bx, by = x + long * math.cos(b), y + long * math.sin(b)
            mx, my = x + long * 0.45 * math.cos(b), y + long * 0.45 * math.sin(b)
            e = 4.6
            corps.append(
                f'<path d="M{f(x)} {f(y)}Q{f(mx + e * math.cos(n))} {f(my + e * math.sin(n))} {f(bx)} {f(by)}'
                f'Q{f(mx - e * math.cos(n))} {f(my - e * math.sin(n))} {f(x)} {f(y)}Z" fill="#fff" stroke-width="2.2"/>'
            )
    corps.append(f'<path d="M{p0[0]} {p0[1]}Q{p1[0]} {p1[1]} {p2[0]} {p2[1]}" stroke-width="4"/>')
    return svg(200, 200, '\n'.join(corps))


FLAMME = 'M0 -44C16 -26 26 -12 22 8C19 24 10 32 0 32C-10 32 -20 24 -22 8C-24 -4 -16 -12 -12 -22C-8 -16 -6 -12 -4 -8C-2 -20 -4 -32 0 -44Z'
FLAMME_COEUR = 'M1 -6C8 4 11 12 8 20C6 25 3 27 0 27C-4 27 -8 24 -9 18C-10 10 -3 4 1 -6Z'


def flammes(remplie=False):
    corps = []
    # Sept flammes, comme les sept dons de l'Esprit.
    for x, y, e in ((100, 58, 1.0), (56, 76, 0.8), (144, 76, 0.8), (28, 124, 0.68), (172, 124, 0.68), (76, 142, 0.86), (124, 142, 0.86)):
        t = f'transform="translate({x} {y}) scale({e})"'
        corps.append(f'<path d="{FLAMME}" {t} fill="{ENCRE if remplie else "#fff"}"/>')
        if not remplie:
            corps.append(f'<path d="{FLAMME_COEUR}" {t}/>')
    return svg(200, 200, '\n'.join(corps))


def pain_poissons():
    poisson = (
        '<path d="M22 0C36 -20 74 -22 98 -2L118 -16C114 -6 114 8 118 18L98 4C74 22 36 20 22 0Z" fill="#fff"/>'
        f'<circle cx="38" cy="-3" r="2.4" fill="{ENCRE}"/>'
        '<path d="M50 -12C56 -4 56 4 50 12M64 -8C68 -2 68 2 64 8M77 -7C81 -2 81 2 77 7"/>'
    )
    pain = '<ellipse cx="0" cy="0" rx="25" ry="14" fill="#fff"/><path d="M-10 -8L-4 6M0 -9L6 6M10 -8L15 4"/>'
    corps = [f'<g transform="translate({x} {y})">{pain}</g>' for x, y in ((76, 52), (124, 52), (52, 74), (100, 74), (148, 74))]
    corps.append('<path d="M20 92H180C176 112 164 122 146 124H54C36 122 24 112 20 92Z" fill="#fff"/>')
    corps.append('<path d="M28 104H172M48 92L58 122M76 92L82 123M100 92V123M124 92L118 123M152 92L142 122" stroke-width="2.2"/>')
    corps.append(f'<g transform="translate(-4 154) scale(0.82)">{poisson}</g>')
    corps.append(f'<g transform="translate(204 172) scale(-0.82 0.82)">{poisson}</g>')
    return svg(200, 200, '\n'.join(corps))


def ostensoir(remplie=False):
    rempl = ENCRE if remplie else '#fff'
    corps = []
    for i in range(24):
        a = 2 * math.pi * i / 24
        if abs(math.degrees(a) - 90) < 10:
            continue
        r = 62 if i % 2 == 0 else 50
        e = 0.075
        pts = [(34, a - e), (r, a), (34, a + e)]
        d = 'L'.join(f'{f(100 + q * math.cos(b))} {f(76 + q * math.sin(b))}' for q, b in pts)
        corps.append(f'<path d="M{d}" fill="{rempl}" stroke-width="2.4"/>')
    corps += [
        f'<circle cx="100" cy="76" r="34" fill="{rempl}"/>',
        '<circle cx="100" cy="76" r="24" fill="#fff"/>',
        '<path d="M100 64V88M90 74H110"/>',
        '<path d="M100 14V-2M93 5H107" transform="translate(0 4)"/>',
        f'<path d="M94 110H106L104 128H96Z" fill="{rempl}"/>',
        f'<ellipse cx="100" cy="136" rx="12" ry="8" fill="{rempl}"/>',
        f'<path d="M96 144H104V160H96Z" fill="{rempl}"/>',
        f'<path d="M62 188C64 172 80 162 100 162C120 162 136 172 138 188Z" fill="{rempl}"/>',
        f'<path d="M56 188H144V196H56Z" fill="{rempl}"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def lys():
    corps = [
        '<path d="M100 112C100 140 98 164 92 192"/>',
        '<path d="M97 160C76 158 58 144 50 122C72 126 90 138 98 152" fill="#fff"/>',
        '<path d="M96 176C116 172 134 158 144 138C122 140 106 152 97 166" fill="#fff"/>',
        # Pétales du fond, puis de côté, puis de face.
        '<path d="M88 92C76 66 78 40 88 18C100 36 102 60 98 88Z" fill="#fff"/>',
        '<path d="M112 92C124 66 122 40 112 18C100 36 98 60 102 88Z" fill="#fff"/>',
        '<path d="M96 114C70 106 44 84 28 48C24 44 20 44 16 48C22 36 34 34 42 42C62 54 84 74 100 100Z" fill="#fff"/>',
        '<path d="M104 114C130 106 156 84 172 48C176 44 180 44 184 48C178 36 166 34 158 42C138 54 116 74 100 100Z" fill="#fff"/>',
        '<path d="M100 118C84 102 78 78 100 44C122 78 116 102 100 118Z" fill="#fff"/>',
        '<path d="M100 60V100M48 58C64 74 78 88 90 102M152 58C136 74 122 88 110 102" stroke-width="2"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def cloche():
    corps = [
        '<circle cx="100" cy="28" r="10"/>',
        '<circle cx="100" cy="166" r="11" fill="#fff"/>',
        '<path d="M88 38H112V46C132 52 140 70 142 96C144 120 150 136 162 148V158H38V148C50 136 56 120 58 96C60 70 68 52 88 46Z" fill="#fff"/>',
        '<path d="M42 146H158M59 92H141M60 84H140"/>',
        '<path d="M100 102V132M90 112H110"/>',
        '<path d="M24 92C20 104 20 116 24 128M176 92C180 104 180 116 176 128M12 86C6 102 6 118 12 134M188 86C194 102 194 118 188 134"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def couronne_epines(trait=3.2, epines=22):
    corps = []
    # Trois tiges tressées autour d'un cercle, puis les épines.
    for k in range(3):
        pts = []
        for i in range(145):
            a = 2 * math.pi * i / 144
            r = 66 + 8 * math.cos(6 * a + 2 * math.pi * k / 3)
            pts.append(f'{f(100 + r * math.cos(a))} {f(100 + r * math.sin(a))}')
        corps.append(f'<path d="M{"L".join(pts)}Z"/>')
    for i in range(epines):
        a = 2 * math.pi * i / epines + 0.1
        dehors = i % 2 == 0
        r1, r2 = (74, 94) if dehors else (58, 42)
        b = a + (0.13 if dehors else -0.2)
        corps.append(f'<path d="M{f(100 + r1 * math.cos(a))} {f(100 + r1 * math.sin(a))}L{f(100 + r2 * math.cos(b))} {f(100 + r2 * math.sin(b))}"/>')
    return svg(200, 200, '\n'.join(corps), trait)


def croix_jerusalem(remplie=False):
    rempl = ENCRE if remplie else '#fff'

    def potencee(cx, cy, e):
        # Branche du haut, tournée quatre fois : largeur 14, barre de 44.
        pts = []
        for q in range(4):
            for x, y in ((-7, -7), (-7, -62), (-24, -62), (-24, -76), (24, -76), (24, -62), (7, -62)):
                for _ in range(q):
                    x, y = -y, x
                pts.append(f'{f(cx + e * x)} {f(cy + e * y)}')
        return f'<path d="M{"L".join(pts)}Z" fill="{rempl}"/>'

    def grecque(cx, cy):
        return f'<path d="M{cx - 5} {cy - 17}H{cx + 5}V{cy - 5}H{cx + 17}V{cy + 5}H{cx + 5}V{cy + 17}H{cx - 5}V{cy + 5}H{cx - 17}V{cy - 5}H{cx - 5}Z" fill="{rempl}"/>'

    corps = [potencee(100, 100, 1.12)] + [grecque(x, y) for x in (52, 148) for y in (52, 148)]
    return svg(200, 200, '\n'.join(corps))


def monogramme_marie():
    corps = [
        # A et M entrelacés, sous une couronne de douze étoiles.
        '<path d="M52 158V84L100 142L148 84V158" stroke-width="7"/>',
        '<path d="M64 158L100 66L136 158M74 132H126" stroke-width="4"/>',
        '<path d="M40 158H64M136 158H160M42 84H58M142 84H158"/>',
    ]
    for i in range(12):
        a = math.pi + math.pi * (i + 0.5) / 12
        corps.append(f'<path d="{etoile_points(100 + 84 * math.cos(a), 98 + 76 * math.sin(a), 5, 7, 3)}" stroke-width="1.8"/>')
    return svg(200, 200, '\n'.join(corps))


def sacre_coeur():
    corps = [
        '<path d="M100 8V38M90 18H110"/>',
        '<path d="M100 70C84 62 78 50 84 38C88 42 90 44 92 48C92 40 96 34 100 28C104 34 108 40 108 48C110 44 112 42 116 38C122 50 116 62 100 70Z" fill="#fff"/>',
        '<path d="M100 180C62 150 40 126 40 98C40 78 54 66 70 66C84 66 94 72 100 84C106 72 116 66 130 66C146 66 160 78 160 98C160 126 138 150 100 180Z" fill="#fff"/>',
        '<path d="M42 104C62 118 82 104 100 112C118 120 138 104 158 104M46 114C64 128 84 114 100 122C116 130 136 114 154 114"/>',
        '<path d="M60 108L54 98M78 108L82 98M96 112L92 102M114 116L120 106M134 108L130 98M68 120L66 130M88 117L92 128M108 124L104 134M128 119L132 130"/>',
        '<path d="M112 142L124 136"/>',
        rayons(100, 104, 72, 86, 28, sauf=(270, 257, 283, 90)),
    ]
    return svg(200, 200, '\n'.join(corps))


def eglise():
    corps = [
        '<path d="M58 8V28M50 15H66"/>',
        '<path d="M58 28L82 66H34Z" fill="#fff"/>',
        '<path d="M38 66H78V178H38Z" fill="#fff"/>',
        '<path d="M50 96V84C50 78 54 74 58 74C62 74 66 78 66 84V96Z"/>',
        '<circle cx="58" cy="114" r="8"/><path d="M58 109V114L62 116" stroke-width="2"/>',
        '<path d="M78 112L92 84H170L182 112Z" fill="#fff"/>',
        '<path d="M78 112H176V178H78Z" fill="#fff"/>',
        '<path d="M47 178V152C47 144 52 140 58 140C64 140 69 144 69 152V178"/>',
        ''.join(f'<path d="M{x} 160V136C{x} 129 {x + 5} 125 {x + 8} 125C{x + 11} 125 {x + 16} 129 {x + 16} 136V160Z"/>' for x in (90, 119, 148)),
        '<path d="M20 178H188"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def barque():
    corps = [
        '<path d="M100 18V138M88 30H112"/>',
        '<path d="M106 40C136 56 152 86 154 118H106Z" fill="#fff"/>',
        '<path d="M94 52C74 68 60 92 54 118H94Z" fill="#fff"/>',
        '<path d="M130 78V104M119 88H141"/>',
        '<path d="M24 128C40 134 160 134 178 126C174 148 162 162 146 164H56C40 162 28 148 24 128Z" fill="#fff"/>',
        '<path d="M34 146H168"/>',
    ]
    for y, x0 in ((174, 14), (188, 28)):
        d = f'M{x0} {y}'
        for i in range(6 if y == 174 else 5):
            x = x0 + i * 29
            d += f'C{x + 8} {y - 9} {x + 20} {y - 9} {x + 29} {y}'
        corps.append(f'<path d="{d}"/>')
    return svg(200, 200, '\n'.join(corps))


def cles():
    cle = (
        '<circle cx="0" cy="-62" r="20" fill="#fff"/><circle cx="0" cy="-62" r="9"/>'
        '<path d="M-5 -42H5V74H-5Z" fill="#fff"/>'
        '<path d="M5 40H28V52H20V58H28V70H5Z" fill="#fff"/>'
        '<path d="M-9 -36H9"/>'
    )
    corps = [f'<g transform="translate(100 100) rotate(40)">{cle}</g>', f'<g transform="translate(100 100) rotate(-40) scale(-1 1)">{cle}</g>']
    return svg(200, 200, '\n'.join(corps))


def tables_loi():
    corps = []
    for x in (22, 102):
        corps.append(f'<path d="M{x} 176V68C{x} 42 {x + 18} 30 {x + 38} 30C{x + 58} 30 {x + 76} 42 {x + 76} 68V176Z" fill="#fff"/>')
        corps.append(f'<path d="M{x + 9} 167V70C{x + 9} 50 {x + 22} 40 {x + 38} 40C{x + 54} 40 {x + 67} 50 {x + 67} 70V167Z" stroke-width="1.8"/>')
    # Dix lignes pour dix paroles.
    for i in range(5):
        for x in (42, 122):
            corps.append(f'<path d="M{x} {78 + i * 18}H{x + 36}"/>')
    return svg(200, 200, '\n'.join(corps))


def trinite():
    # Trois amandes nées de trois cercles de même rayon, chacun passant par le centre des deux autres, et un cercle.
    r, cx, cy = 74, 100, 110
    haut, bas = cy - r * 2 / math.sqrt(3), cy + r / math.sqrt(3)
    amande = f'<path d="M{cx} {f(haut)}A{r} {r} 0 0 1 {cx} {f(bas)}A{r} {r} 0 0 1 {cx} {f(haut)}Z"/>'
    corps = [f'<g transform="rotate({120 * k} {cx} {cy})">{amande}</g>' for k in range(3)]
    corps.append(f'<circle cx="{cx}" cy="{cy}" r="62"/>')
    return svg(200, 200, '\n'.join(corps), 5)


def croix_celtique():
    corps = [
        '<circle cx="100" cy="76" r="46" fill="#fff"/><circle cx="100" cy="76" r="33" fill="#fff"/>',
        '<path d="M90 12H110L107 66H107L162 63V89L107 86L114 178H86L93 86L38 89V63L93 66Z" fill="#fff"/>',
        '<path d="M100 24V56M100 98V166M50 76H82M118 76H150" stroke-width="2"/>',
        '<circle cx="100" cy="76" r="9"/>',
        '<path d="M70 178H130V190H70Z" fill="#fff"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def lampe():
    corps = [
        f'<path d="{FLAMME}" transform="translate(38 62) scale(0.72)" fill="#fff"/>',
        f'<path d="{FLAMME_COEUR}" transform="translate(38 62) scale(0.72)"/>',
        '<path d="M150 104C172 92 188 106 180 124C174 136 158 138 146 132" fill="none"/>',
        '<path d="M28 92C40 88 52 96 66 98C84 92 122 90 148 98C156 106 156 124 146 136C130 152 80 154 62 138C48 126 40 108 28 92Z" fill="#fff"/>',
        '<ellipse cx="106" cy="98" rx="22" ry="6" fill="#fff"/>',
        '<path d="M106 92V84M98 84H114"/>',
        '<path d="M104 112V134M94 121H114"/>',
        '<path d="M82 148L76 166H132L126 148" fill="#fff"/>',
        rayons(38, 56, 36, 46, 14, sauf=(77, 90, 103, 51, 129)),
    ]
    return svg(200, 200, '<g transform="translate(16 8) scale(0.9)">' + '\n'.join(corps) + '</g>')


def creche():
    corps = [
        f'<path d="{etoile_points(100, 28, 4, 20, 5)}" fill="#fff"/>',
        '<path d="M100 54L22 104H36L100 64L164 104H178Z" fill="#fff"/>',
        '<path d="M40 104V180M160 104V180M48 98V180M152 98V180"/>',
        # Mangeoire, paille et enfant emmailloté.
        '<path d="M66 138C80 130 120 130 134 138" />',
        '<path d="M66 142L58 130M80 138L74 124M122 138L128 124M134 142L142 130M108 136L112 122"/>',
        '<path d="M78 142C76 130 88 124 102 126C116 128 126 134 124 142Z" fill="#fff"/>',
        '<circle cx="84" cy="126" r="10" fill="#fff"/><ellipse cx="82" cy="110" rx="13" ry="4"/>',
        '<path d="M100 127L96 141M110 129L106 141"/>',
        '<path d="M60 142H140L128 160H72Z" fill="#fff"/>',
        '<path d="M76 160L64 180M124 160L136 180M70 170H130"/>',
        '<path d="M22 180H178"/>',
    ]
    return svg(200, 200, '\n'.join(corps))


def soleil_levant():
    corps = [
        '<path d="M56 128A44 44 0 0 1 144 128Z" fill="#fff"/>',
        '<path d="M100 96V120M90 105H110"/>',
        '<path d="M16 128H184"/>',
        '<path d="M34 144H166M56 158H144M78 172H122"/>',
    ]
    for i in range(13):
        a = math.pi + math.pi * i / 12
        if i in (0, 12):
            continue
        r = 92 if i % 2 == 0 else 76
        corps.append(f'<path d="M{f(100 + 54 * math.cos(a))} {f(128 + 54 * math.sin(a))}L{f(100 + r * math.cos(a))} {f(128 + r * math.sin(a))}"/>')
    return svg(200, 200, '\n'.join(corps))


def encensoir():
    corps = [
        '<circle cx="100" cy="14" r="7"/>',
        '<path d="M100 21V64M98 21L62 108M102 21L138 108"/>',
        '<path d="M100 60L112 78H88Z" fill="#fff"/>',
        '<path d="M70 108C70 90 82 78 100 78C118 78 130 90 130 108Z" fill="#fff"/>',
        '<path d="M86 100V94M100 100V90M114 100V94"/>',
        '<path d="M58 108H142V118H58Z" fill="#fff"/>',
        '<path d="M62 118H138C136 140 122 152 100 152C78 152 64 140 62 118Z" fill="#fff"/>',
        '<path d="M100 124V144M91 132H109"/>',
        '<path d="M90 152H110L122 172H78Z" fill="#fff"/>',
        '<path d="M150 92C164 82 146 70 158 58C168 48 156 38 164 26M168 100C182 90 168 78 178 66"/>',
    ]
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


def separateur_vagues():
    corps = ['<circle cx="300" cy="30" r="5" fill="#2b2b2b"/>']
    for y in (24, 36):
        for x0, sens in ((280, -1), (320, 1)):
            d = f'M{x0} {y}'
            for i in range(9):
                x = x0 + sens * i * 28
                h = -9 if i % 2 == 0 else 9
                d += f'C{x + sens * 9} {y + h} {x + sens * 19} {y + h} {x + sens * 28} {y}'
            corps.append(f'<path d="{d}"/>')
    return svg(600, 60, '\n'.join(corps), 2.6)


def separateur_etoiles():
    corps = ['<path d="M40 30H226M374 30H560"/>', f'<path d="{etoile_points(300, 30, 8, 25, 8)}" fill="#fff"/>']
    corps += [f'<path d="{etoile_points(x, 30, 4, 12, 4)}" fill="#2b2b2b"/>' for x in (250, 350)]
    return svg(600, 60, '\n'.join(corps), 2.6)


def separateur_vigne():
    d = 'M30 40'
    corps = []
    feuille = 'M0 0C-9 -4 -15 -13 -11 -21C-7 -19 -5 -20 -4 -28C0 -26 3 -25 6 -28C7 -20 9 -19 13 -21C16 -12 9 -3 0 0Z'
    for i in range(9):
        x = 30 + i * 60
        h = -18 if i % 2 == 0 else 18
        d += f'C{x + 20} {40 + h} {x + 40} {40 + h} {x + 60} 40'
        cote = 1 if i % 2 == 0 else -1
        # Feuille à la crête de la vague, grappe dans le creux.
        corps.append(f'<path d="{feuille}" transform="translate({x + 30} {f(40 + h * 0.75)}) scale(0.8 {0.8 * cote})" fill="#fff"/>')
        for j, n in enumerate((3, 2, 1)):
            for m in range(n):
                corps.append(f'<circle cx="{f(x + 30 + (m - (n - 1) / 2) * 8)}" cy="{f(40 + cote * (0 + j * 7))}" r="3.8" fill="#fff" stroke-width="1.8"/>')
    return svg(600, 80, f'<path d="{d}"/>\n' + '\n'.join(corps), 2.4)


def separateur_colombe():
    corps = ['<path d="M40 40H236M364 40H560"/>', '<circle cx="250" cy="40" r="3" fill="#2b2b2b"/><circle cx="350" cy="40" r="3" fill="#2b2b2b"/>']
    interieur = colombe().split('stroke-linejoin="round">\n')[1].split('\n</g>')[0]
    corps.append(f'<g transform="translate(300 42) scale(0.44) translate(-100 -112)" stroke-width="5">{interieur}</g>')
    return svg(600, 80, '\n'.join(corps), 2.6)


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
    # Ajouts du 23/12/2026
    ('agneau', 'Agneau pascal', agneau, ['Christ', 'Pâques', 'Agneau de Dieu', 'eucharistie'], ['illustration']),
    ('ancre', 'Ancre', ancre, ['espérance', 'symbole ancien', 'défunts'], ['illustration']),
    ('mains-jointes', 'Mains jointes', mains_jointes, ['prière'], ['illustration']),
    ('palme', 'Palme', palme, ['Rameaux', 'martyrs'], ['illustration']),
    ('flammes-esprit', 'Flammes de l’Esprit', flammes, ['Esprit Saint', 'Pentecôte', 'confirmation'], ['illustration']),
    ('pain-poissons', 'Pains et poissons', pain_poissons, ['eucharistie', 'partage'], ['illustration']),
    ('ostensoir', 'Ostensoir', ostensoir, ['eucharistie', 'adoration', 'Fête-Dieu'], ['illustration']),
    ('lys', 'Lys', lys, ['Marie', 'saint Joseph', 'pureté'], ['illustration']),
    ('cloche', 'Cloche', cloche, ['Pâques', 'annonce', 'fête'], ['illustration']),
    ('couronne-epines', 'Couronne d’épines', couronne_epines, ['Passion', 'Vendredi saint', 'Carême'], ['illustration']),
    ('croix-jerusalem', 'Croix de Jérusalem', croix_jerusalem, ['croix', 'Terre sainte', 'pèlerinage'], ['illustration']),
    ('monogramme-marie', 'Monogramme de Marie', monogramme_marie, ['Marie', 'Assomption'], ['illustration']),
    ('sacre-coeur', 'Sacré-Cœur', sacre_coeur, ['Christ', 'Sacré-Cœur'], ['illustration']),
    ('eglise', 'Église', eglise, ['paroisse', 'dédicace'], ['illustration']),
    ('barque', 'Barque', barque, ['Église', 'saint Pierre', 'mission'], ['illustration']),
    ('cles', 'Clés de saint Pierre', cles, ['saint Pierre', 'Église'], ['illustration']),
    ('tables-loi', 'Tables de la Loi', tables_loi, ['Parole', 'Carême', 'Ancien Testament'], ['illustration']),
    ('trinite', 'Nœud de la Trinité', trinite, ['Trinité'], ['illustration']),
    ('croix-celtique', 'Croix celtique', croix_celtique, ['croix', 'défunts'], ['illustration']),
    ('lampe', 'Lampe à huile', lampe, ['lumière', 'veille', 'baptême'], ['illustration']),
    ('creche', 'Crèche', creche, ['Noël'], ['illustration']),
    ('soleil-levant', 'Soleil levant', soleil_levant, ['Pâques', 'Résurrection', 'lumière'], ['illustration']),
    ('encensoir', 'Encensoir', encensoir, ['prière', 'liturgie', 'Épiphanie'], ['illustration']),
    ('filigrane-agneau', 'Agneau pascal (filigrane)', lambda: agneau(remplie=True), ['Christ', 'Pâques'], ['filigrane']),
    ('filigrane-ostensoir', 'Ostensoir (filigrane)', lambda: ostensoir(remplie=True), ['eucharistie', 'adoration'], ['filigrane']),
    ('filigrane-flammes', 'Flammes de l’Esprit (filigrane)', lambda: flammes(remplie=True), ['Esprit Saint', 'Pentecôte'], ['filigrane']),
    ('filigrane-croix-jerusalem', 'Croix de Jérusalem (filigrane)', lambda: croix_jerusalem(remplie=True), ['croix', 'Terre sainte'], ['filigrane']),
    ('filigrane-couronne-epines', 'Couronne d’épines (filigrane)', lambda: couronne_epines(5.5), ['Passion', 'Carême'], ['filigrane']),
    ('separateur-vagues', 'Séparateur vagues', separateur_vagues, ['décor', 'baptême'], ['ornement']),
    ('separateur-etoiles', 'Séparateur étoiles', separateur_etoiles, ['décor', 'Noël'], ['ornement']),
    ('separateur-vigne', 'Séparateur vigne', separateur_vigne, ['décor', 'eucharistie'], ['ornement']),
    ('separateur-colombe', 'Séparateur colombe', separateur_colombe, ['décor', 'Esprit Saint'], ['ornement']),
]
AJOUTS = 'agneau'  # première image de la seconde série : elle fixe la date d'ajout des suivantes


def ratio(contenu):
    import re

    m = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', contenu)
    return round(float(m.group(1)) / float(m.group(2)), 4)


def main():
    os.makedirs(DOSSIER, exist_ok=True)
    manifeste = []
    date = DATE
    for ident, titre, fonction, themes, usages in IMAGES:
        if ident == AJOUTS:
            date = DATE_AJOUTS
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
                'dateAjout': date,
            }
        )
    with open(os.path.join(DOSSIER, 'manifest.json'), 'w', encoding='utf-8') as sortie:
        json.dump({'version': 1, 'images': manifeste}, sortie, ensure_ascii=False, indent=2)
        sortie.write('\n')
    print(f'{len(manifeste)} images écrites dans {os.path.normpath(DOSSIER)}')


if __name__ == '__main__':
    main()
