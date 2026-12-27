"""Documents Word d'essai du convertisseur : de vrais .docx, avec ce qui se convertit mal d'habitude.

Usage : python3 generer_documents.py <dossier de sortie>
Demande python-docx, Pillow et numpy. Les textes et les images sont fabriqués ici.
"""
import io
import re
import sys
import zipfile
from pathlib import Path

import numpy as np
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image, ImageDraw, ImageFilter

LECTURE = (
    "En ces jours-là, le peuple se rassembla au pied de la montagne. Les anciens se levèrent et dirent : "
    "« Voici la lumière que nous attendions, elle vient éclairer nos chemins. » Et tous répondirent d'une seule voix, "
    "depuis le plus petit jusqu'au plus grand, car leur cœur était dans la joie. "
)
REFRAIN = "Lumière dans la nuit, chante, ô terre entière !"
COUPLETS = [
    ["Sur les chemins de l'hiver,", "une étoile s'est levée ;", "nos mains se sont ouvertes", "à la paix retrouvée."],
    ["Au creux de la vallée,", "la cloche a répondu ;", "la joie nous est donnée,", "l'enfant nous est venu."],
    ["Marchons vers la lumière,", "portons-la dans nos maisons ;", "que chante notre prière", "au cœur de la saison."],
]


def photo(largeur, hauteur, graine=1):
    """Image détaillée et lourde, comme une photo d'appareil."""
    alea = np.random.default_rng(graine)
    y = np.linspace(0, 1, hauteur)[:, None]
    x = np.linspace(0, 1, largeur)[None, :]
    base = np.stack([200 - 120 * y + 40 * np.sin(6 * x), 150 - 60 * y + 50 * np.cos(5 * x + y), 90 + 110 * y + 0 * x], axis=2)
    base += alea.normal(0, 9, (hauteur, largeur, 1))
    im = Image.fromarray(base.clip(0, 255).astype("uint8"))
    d = ImageDraw.Draw(im)
    for i in range(12):
        cx, r = largeur * (i + 0.5) / 12, largeur / 40
        d.rectangle([cx - r / 3, hauteur * 0.45, cx + r / 3, hauteur * 0.9], fill=(245, 235, 210))
        d.ellipse([cx - r / 4, hauteur * 0.36, cx + r / 4, hauteur * 0.45], fill=(255, 200, 60))
    return im


def jpeg(im, qualite=95):
    f = io.BytesIO()
    im.save(f, "JPEG", quality=qualite)
    f.seek(0)
    return f


def etoile_transparente():
    im = Image.new("RGBA", (1600, 1600), (0, 0, 0, 0))
    halo = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(halo).ellipse([300, 300, 1300, 1300], fill=(230, 180, 40, 150))
    im.alpha_composite(halo.filter(ImageFilter.GaussianBlur(120)))
    pts = [(800 + (700 if i % 2 == 0 else 220) * np.sin(i * np.pi / 8), 800 - (700 if i % 2 == 0 else 220) * np.cos(i * np.pi / 8)) for i in range(16)]
    ImageDraw.Draw(im).polygon(pts, fill=(160, 30, 40, 255))
    f = io.BytesIO()
    im.save(f, "PNG")
    f.seek(0)
    return f


def police(doc, nom, taille):
    st = doc.styles["Normal"]
    st.font.name = nom
    st.font.size = Pt(taille)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), nom)
    st.paragraph_format.space_after = Pt(4)


def colonnes(section, nombre, espace_cm, filet=False):
    c = section._sectPr.xpath("./w:cols")[0]
    c.set(qn("w:num"), str(nombre))
    c.set(qn("w:space"), str(int(espace_cm * 567)))
    if filet:
        c.set(qn("w:sep"), "1")


def champ(par, code):
    for genre, texte in (("begin", None), (None, code), ("end", None)):
        r = par.add_run()
        if genre:
            e = OxmlElement("w:fldChar")
            e.set(qn("w:fldCharType"), genre)
        else:
            e = OxmlElement("w:instrText")
            e.text = texte
        r._r.append(e)


def titre(doc, texte, taille=14):
    p = doc.add_paragraph()
    r = p.add_run(texte.upper())
    r.bold = True
    r.font.size = Pt(taille)
    r.font.color.rgb = RGBColor(0x9B, 0x1C, 0x2E)
    p.paragraph_format.keep_with_next = True
    return p


def chant(doc, nom):
    titre(doc, nom, 12)
    p = doc.add_paragraph()
    p.add_run("R/ " + REFRAIN).bold = True
    for i, c in enumerate(COUPLETS, 1):
        p = doc.add_paragraph(f"{i}. ")
        for j, vers in enumerate(c):
            r = p.add_run(vers)
            if j < len(c) - 1:
                r.add_break()


def ancrer(run, droite_cm, haut_cm):
    """Transforme une image « alignée sur le texte » en image flottante avec habillage carré."""
    inline = run._r.xpath(".//wp:inline")[0]
    ancre = parse_xml(
        f'<wp:anchor {nsdecls("wp", "a")} distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="2" '
        'behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>'
        f'<wp:positionH relativeFrom="column"><wp:posOffset>{int(droite_cm * 360000)}</wp:posOffset></wp:positionH>'
        f'<wp:positionV relativeFrom="paragraph"><wp:posOffset>{int(haut_cm * 360000)}</wp:posOffset></wp:positionV>'
        "</wp:anchor>"
    )
    enfants = list(inline)
    ancre.append(enfants[0])
    ancre.append(parse_xml(f'<wp:wrapSquare {nsdecls("wp")} wrapText="bothSides"/>'))
    for e in enfants[1:]:
        if e.tag != qn("wp:effectExtent"):
            ancre.append(e)
    inline.getparent().replace(inline, ancre)


def zone_de_texte(par, texte, largeur_cm, hauteur_cm):
    el, eh = int(largeur_cm * 360000), int(hauteur_cm * 360000)
    par.add_run()._r.append(
        parse_xml(
            f'<w:drawing {nsdecls("w", "wp", "a")} xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">'
            '<wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="5" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">'
            '<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="margin"><wp:align>right</wp:align></wp:positionH>'
            '<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>'
            f'<wp:extent cx="{el}" cy="{eh}"/><wp:wrapSquare wrapText="bothSides"/><wp:docPr id="90" name="Zone de texte"/>'
            '<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/>'
            f'<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{el}" cy="{eh}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>'
            '<a:solidFill><a:srgbClr val="FBF3DD"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="9B1C2E"/></a:solidFill></a:ln></wps:spPr>'
            f'<wps:txbx><w:txbxContent><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/></w:rPr><w:t>{texte}</w:t></w:r></w:p></w:txbxContent></wps:txbx>'
            '<wps:bodyPr anchor="ctr"/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing>'
        )
    )


def livret_plie(sortie):
    """A4 paysage, deux colonnes, sauts de colonne, grandes photos, pied de page numéroté : 2 pages attendues."""
    doc = Document()
    police(doc, "Calibri", 11)
    s = doc.sections[0]
    s.orientation, s.page_width, s.page_height = WD_ORIENT.LANDSCAPE, Cm(29.7), Cm(21)
    s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Cm(1.5)
    colonnes(s, 2, 2)
    pied = s.footer.paragraphs[0]
    pied.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pied.add_run("Paroisse d'essai, feuille ")
    champ(pied, "PAGE")
    # Quatrième de couverture, puis couverture.
    titre(doc, "Annonces")
    t = doc.add_table(rows=1, cols=3)
    t.style = "Table Grid"
    for c, x in zip(t.rows[0].cells, ("Jour", "Heure", "Lieu")):
        c.paragraphs[0].add_run(x).bold = True
    for ligne in (("Samedi 26", "18 h 30", "Église Saint-Martin"), ("Dimanche 27", "10 h 30", "Chapelle"), ("Jeudi 31", "18 h", "Église Saint-Martin")):
        for c, x in zip(t.add_row().cells, ligne):
            c.text = x
    for l in t.rows:
        for c in l.cells:
            c.width = Cm(4)
    for c in t.columns:
        c.width = Cm(4)
    doc.add_paragraph()
    doc.add_picture(jpeg(photo(3000, 2000, 2)), width=Cm(11))
    doc.add_paragraph().add_run().add_break(WD_BREAK.COLUMN)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("Nuit de Noël")
    r.font.size, r.font.name, r.italic = Pt(34), "Cambria", True
    doc.add_picture(jpeg(photo(4000, 3000, 1)), width=Cm(12))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    p = doc.add_paragraph("Messe du 24 décembre, 20 h")
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.add_run().add_break(WD_BREAK.PAGE)
    # Intérieur.
    chant(doc, "Chant d'entrée")
    doc.add_paragraph().add_run().add_break(WD_BREAK.COLUMN)
    titre(doc, "Première lecture", 12)
    for _ in range(3):
        doc.add_paragraph(LECTURE).alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    doc.save(sortie / "Livret plié Noël 24-12-2025.docx")


def feuille_habillee(sortie):
    """Image flottante, zone de texte, image transparente, tabulations à points de suite."""
    doc = Document()
    police(doc, "Georgia", 11)
    p = titre(doc, "Feuille du dimanche", 20)
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p = doc.add_paragraph()
    r = p.add_run()
    r.add_picture(jpeg(photo(3600, 2400, 3)), width=Cm(6.5))
    ancrer(r, 0, 0.1)
    p.add_run(LECTURE * 2)
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p = doc.add_paragraph()
    zone_de_texte(p, "Prière universelle : Seigneur, écoute-nous.", 5.5, 2.4)
    p.add_run(LECTURE * 2)
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p = doc.add_paragraph()
    p.paragraph_format.tab_stops.add_tab_stop(Cm(15), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
    p.add_run("Chant d'entrée\tpage 2")
    doc.add_picture(etoile_transparente(), width=Cm(5))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = doc.add_paragraph().add_run("Texte en petites capitales et ligne finale.")
    r.font.small_caps = True
    doc.save(sortie / "Feuille du dimanche.docx")


def tableau(sortie):
    doc = Document()
    police(doc, "Times New Roman", 11)
    titre(doc, "Planning des lecteurs")
    t = doc.add_table(rows=5, cols=4)
    t.style = "Light Grid Accent 1"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.cell(0, 0).merge(t.cell(0, 3)).text = "Janvier"
    t.cell(1, 0).merge(t.cell(4, 0)).text = "Équipe A"
    for i in range(1, 5):
        for j in range(1, 4):
            t.cell(i, j).text = f"Lecteur {i}.{j}"
    doc.save(sortie / "Planning.docx")


def police_absente(sortie):
    """Une police que personne n'a, employée ; une autre, seulement déclarée dans un style inutilisé."""
    doc = Document()
    police(doc, "Calibri", 12)
    doc.styles["Heading 5"].font.name = "Police Jamais Employée"
    doc.add_paragraph("Ce paragraphe est en Calibri.")
    r = doc.add_paragraph().add_run("Celui-ci est dans une police absente du poste.")
    r.font.name = "Gothique Imaginaire"
    r.font.size = Pt(24)
    doc.save(sortie / "Police absente.docx")


def chants(sortie):
    doc = Document()
    police(doc, "Calibri", 12)
    for i in range(1, 9):
        chant(doc, f"Chant numéro {i}")
    doc.save(sortie / "Sous-dossier" / "Recueil de chants, été & automne (n° 1).docx")


def suivi(sortie):
    """Modifications suivies non acceptées, et un nombre de pages annoncé par Word qui ne correspond pas."""
    doc = Document()
    police(doc, "Calibri", 12)
    p = doc.add_paragraph("Texte gardé. ")
    marque = 'w:id="{}" w:author="Essai" w:date="2025-12-24T10:00:00Z"'
    p._p.append(parse_xml(f'<w:ins {nsdecls("w")} {marque.format(1)}><w:r><w:t xml:space="preserve">Texte ajouté. </w:t></w:r></w:ins>'))
    p._p.append(parse_xml(f'<w:del {nsdecls("w")} {marque.format(2)}><w:r><w:delText>Texte supprimé.</w:delText></w:r></w:del>'))
    doc.save(sortie / "Modifications suivies.docx")
    pages(sortie / "Modifications suivies.docx", 3)


def pages(fichier, nombre):
    """Inscrit le nombre de pages que Word aurait compté."""
    with zipfile.ZipFile(fichier) as z:
        contenu = {n: z.read(n) for n in z.namelist()}
    contenu["docProps/app.xml"] = re.sub(rb"<Pages>\d+</Pages>", b"<Pages>%d</Pages>" % nombre, contenu["docProps/app.xml"])
    with zipfile.ZipFile(fichier, "w", zipfile.ZIP_DEFLATED) as z:
        for n, c in contenu.items():
            z.writestr(n, c)


def main():
    sortie = Path(sys.argv[1])
    (sortie / "Sous-dossier").mkdir(parents=True, exist_ok=True)
    for f in (livret_plie, feuille_habillee, tableau, police_absente, chants, suivi):
        f(sortie)
    pages(sortie / "Livret plié Noël 24-12-2025.docx", 2)
    pages(sortie / "Sous-dossier" / "Recueil de chants, été & automne (n° 1).docx", 4)
    (sortie / "Abîmé.docx").write_bytes(b"PK\x03\x04 ceci n'est pas un document")
    (sortie / "Protégé.docx").write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\0" * 600 + "EncryptedPackage".encode("utf-16le"))
    (sortie / "~$Planning.docx").write_bytes(b"verrou de Word")


main()
