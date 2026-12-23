"""Fabrique les fichiers d'essai de l'import Word et PDF (scripts/fixtures/import/).

Texte de remplissage seulement : aucun texte liturgique, aucun chant réel.
Dépendances : python-docx, reportlab, pillow, pypdf. Les fichiers produits sont dans le dépôt ;
ce script ne sert qu'à les refaire.
"""

import io
import shutil
import sys
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image
from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

SORTIE = Path(__file__).parent / "fixtures" / "import"


def image() -> io.BytesIO:
    tampon = io.BytesIO()
    Image.new("RGB", (120, 80), (180, 190, 200)).save(tampon, "PNG")
    tampon.seek(0)
    return tampon


def word(chemin: str, remplir) -> None:
    d = Document()
    remplir(d)
    fichier = SORTIE / chemin
    fichier.parent.mkdir(parents=True, exist_ok=True)
    d.save(fichier)


def lignes(p, *textes, **style) -> None:
    for i, t in enumerate(textes):
        r = p.add_run(t)
        for cle, valeur in style.items():
            setattr(r, cle, valeur)
        if i < len(textes) - 1:
            r.add_break()


def chant_lignes_vides(d):
    """Titre répété, refrain gras marqué et répété, numéros tapés, lignes vides, insécable."""
    d.add_paragraph("CHANT D'ESSAI À LIGNES VIDES")
    d.add_paragraph()
    lignes(d.add_paragraph(), "R/ Refrain pour essai,", "seconde ligne du refrain\u00a0!", bold=True)
    d.add_paragraph()
    p = d.add_paragraph("1. Premier vers avec ")
    p.add_run("un italique").italic = True
    p.add_run(" et ")
    p.add_run("un souligné").underline = True
    d.add_paragraph("deuxième vers du couplet un")
    d.add_paragraph()
    lignes(d.add_paragraph(), "R/ Refrain pour essai,", "seconde ligne du refrain\u00a0!", bold=True)
    d.add_paragraph()
    d.add_paragraph("2. Premier vers du couplet deux")
    d.add_paragraph("deuxième vers du couplet deux")


def chant_sans_lignes_vides(d):
    for t in ("Refrain : Ligne unique du refrain", "1 - Couplet un, vers un", "couplet un, vers deux", "2 - Couplet deux, vers un", "couplet deux, vers deux"):
        d.add_paragraph(t)


def chant_numerote(d):
    for t in ("Vers numéroté par Word, un", "Vers numéroté par Word, deux"):
        lignes(d.add_paragraph(style="List Number"), t, "suite du vers")
        d.add_paragraph()


def chant_sans_repere(d):
    for t in ("Ligne alpha", "ligne bêta", "ligne gamma"):
        d.add_paragraph(t)


def texte_paragraphes(d):
    d.add_paragraph("Première ligne différente du nom")
    d.add_paragraph("Un paragraphe de remplissage assez long pour occuper la ligne.")
    p = d.add_paragraph("Un lien : ")
    lien = OxmlElement("w:hyperlink")
    lien.set(qn("w:anchor"), "nulle-part")
    r = OxmlElement("w:r")
    t = OxmlElement("w:t")
    t.text = "<img src=x onerror=\"window.piege=1\"><script>window.piege=1</script>"
    r.append(t)
    lien.append(r)
    p._p.append(lien)


def texte_tableau_image(d):
    d.add_paragraph("Texte avant le tableau.")
    t = d.add_table(rows=2, cols=2)
    for i, c in enumerate(c for ligne in t.rows for c in ligne.cells):
        c.text = f"Case {i + 1}"
    d.add_picture(image())


def pdf(chemin: str, remplir, protege=False) -> None:
    fichier = SORTIE / chemin
    fichier.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(fichier), pagesize=A4, invariant=1)
    remplir(c)
    c.save()
    if protege:
        sortie = PdfWriter(clone_from=PdfReader(fichier))
        sortie.encrypt("secret")
        sortie.write(fichier)


def ecrire(c, x, y, textes, police="Helvetica", corps=11, pas=14):
    for t in textes:
        if t:
            c.setFont(police, corps)
            c.drawString(x, y, t)
        y -= pas
    return y


def pdf_chant(c):
    y = ecrire(c, 70, 760, ["R/ Refrain du chant en PDF,", "suite du refrain"], "Helvetica-Bold")
    ecrire(c, 70, y - 14, ["1. Couplet un du PDF", "vers deux du couplet un", "", "2. Couplet deux du PDF", "vers deux du couplet deux"])


def pdf_texte(c):
    for page in (1, 2):
        ecrire(c, 70, 810, ["En-tête de remplissage"], corps=8)
        if page == 1:
            ecrire(c, 70, 760, ["Un paragraphe de remplissage dont les lignes sont cou-", "pées par la largeur de la page, et non par son auteur,", "peut-", "être sur trois ou quatre lignes.", "", "Second paragraphe de la page un."])
        else:
            ecrire(c, 70, 760, ["Paragraphe de la page deux."])
        ecrire(c, 290, 30, [f"Page {page}"], corps=8)
        c.showPage()


def pdf_colonnes(c):
    ecrire(c, 70, 790, ["Une ligne de titre qui traverse toute la largeur de la page, d'un bord à l'autre"])
    ecrire(c, 70, 760, ["1. Gauche un", "gauche deux", "gauche trois", "", "2. Gauche quatre", "gauche cinq"])
    ecrire(c, 320, 760, ["3. Droite un", "droite deux", "droite trois", "", "4. Droite quatre", "droite cinq"])


def pdf_scan(c):
    c.drawImage(ImageReader(image()), 50, 100, 480, 640)


def pdf_mixte(c):
    ecrire(c, 70, 760, ["Page de texte, première ligne.", "Page de texte, seconde ligne."])
    c.showPage()
    pdf_scan(c)


def main():
    if SORTIE.exists():
        shutil.rmtree(SORTIE)
    word("Chant d_essai à lignes vides.docx", chant_lignes_vides)
    word("Avent/Sans lignes vides.docx", chant_sans_lignes_vides)
    word("Avent/Couplets numérotés.docx", chant_numerote)
    word("Sans repère.docx", chant_sans_repere)
    word("Paragraphes.docx", texte_paragraphes)
    word("Tableau et image.docx", texte_tableau_image)
    word("Vide.docx", lambda d: None)
    pdf("Chant en PDF.pdf", pdf_chant)
    pdf("Texte en PDF.pdf", pdf_texte)
    pdf("Deux colonnes.pdf", pdf_colonnes)
    pdf("Scan.pdf", pdf_scan)
    pdf("Mixte.pdf", pdf_mixte)
    pdf("Protégé.pdf", pdf_chant, protege=True)
    (SORTIE / "Abîmé.docx").write_bytes(b"PK\x03\x04 pas un vrai document")
    (SORTIE / "Abîmé.pdf").write_bytes(b"%PDF-1.7 pas un vrai document")
    (SORTIE / "Ancien.doc").write_bytes(b"\xd0\xcf\x11\xe0 ancien format")
    (SORTIE / "~$Temporaire.docx").write_bytes(b"verrou de Word")


if __name__ == "__main__":
    sys.exit(main())
