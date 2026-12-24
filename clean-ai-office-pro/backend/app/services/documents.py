"""Documentgeneratie: offertes (Word + PDF met officieel logo), herinneringen en Excel-exports."""
from datetime import date
from pathlib import Path

from docx import Document as DocxDocument
from docx.shared import Cm, Pt, RGBColor
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from ..config import COMPANY, LOGO_PATH, settings
from ..models import Document

BRAND = "13517C"
# Zelfde maten als Helvetica, maar met Turkse, Poolse en andere Europese letters in namen
for _naam, _bestand in (("Tekst", "Regular"), ("Tekst-Bold", "Bold")):
    pdfmetrics.registerFont(TTFont(_naam, Path(__file__).parent.parent / "fonts" / f"LiberationSans-{_bestand}.ttf"))


def eur(v: float) -> str:
    s = f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"€ {s}"


def register(db: Session, path: Path, name: str, category: str, created_by: str, entity: str | None = None,
             entity_id: int | None = None, roles: list[str] | None = None, mime: str | None = None) -> Document:
    d = Document(name=name, category=category, path=str(path), size=path.stat().st_size, created_by=created_by,
                 entity=entity, entity_id=entity_id, access_roles=roles or ["directeur"],
                 mime=mime or {".pdf": "application/pdf",
                               ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                               ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
                 .get(path.suffix, "application/octet-stream"))
    db.add(d)
    db.commit()
    return d


def quote_docx(quote, customer_name: str, contact: str | None, address: str, out: Path) -> Path:
    doc = DocxDocument()
    sec = doc.sections[0]
    sec.left_margin = sec.right_margin = Cm(2.2)
    if LOGO_PATH.exists():
        doc.add_picture(str(LOGO_PATH), width=Cm(6))
    p = doc.add_paragraph(f"{COMPANY['naam']} · {COMPANY['adres']} · {COMPANY['postcode']} {COMPANY['plaats']} · {COMPANY['website']}")
    p.runs[0].font.size = Pt(8)
    doc.add_paragraph()
    doc.add_paragraph(f"{customer_name}\n" + (f"t.a.v. {contact}\n" if contact else "") + address)
    doc.add_paragraph(f"Zeist, {date.today():%d-%m-%Y}")
    h = doc.add_heading(f"Offerte {quote.number}: {quote.title}", level=1)
    for r in h.runs:
        r.font.color.rgb = RGBColor.from_string(BRAND)
    doc.add_paragraph(f"Geachte {contact or 'heer/mevrouw'},\n\nHartelijk dank voor uw aanvraag. Op basis van de door u "
                      "verstrekte gegevens bieden wij u graag het volgende aan.")
    calc = quote.calculation or {}
    t = doc.add_table(rows=1, cols=4)
    t.style = "Light Grid Accent 1"
    hdr = t.rows[0].cells
    for i, txt in enumerate(["Omschrijving", "Aantal", "Prijs", "Per maand"]):
        hdr[i].text = txt
    for ln in quote.lines:
        row = t.add_row().cells
        row[0].text = ln["omschrijving"]
        row[1].text = f"{ln['aantal']:g} {ln.get('eenheid', '')}".strip()
        row[2].text = eur(ln["prijs"])
        row[3].text = eur(ln["bedrag_maand"])
    doc.add_paragraph()
    doc.add_paragraph(f"Subtotaal per maand: {eur(quote.subtotal_month)}\n"
                      f"Btw {quote.vat_rate:g}%: {eur(quote.vat_month)}\n"
                      f"Totaal per maand incl. btw: {eur(quote.total_month)}").runs[0].bold = True
    if calc:
        doc.add_paragraph(f"Uitgangspunten: {calc.get('oppervlakte_m2', 0):g} m² {calc.get('gebouwtype', '')}, "
                          f"{calc.get('bezoeken_per_week', 0)} bezoek(en) per week, "
                          f"{calc.get('uren_per_bezoek', 0):g} uur per bezoek, {calc.get('uren_per_week', 0):g} uur per week.")
    doc.add_paragraph(f"Deze offerte is geldig tot {quote.valid_until:%d-%m-%Y}. Op al onze diensten zijn onze algemene "
                      "voorwaarden van toepassing.")
    doc.add_paragraph(f"Met vriendelijke groet,\n\n{COMPANY['directeur']}\nDirecteur, {COMPANY['naam']}")
    out.parent.mkdir(parents=True, exist_ok=True)
    doc.save(out)
    return out


def quote_pdf(quote, customer_name: str, contact: str | None, address: str, out: Path) -> Path:
    out.parent.mkdir(parents=True, exist_ok=True)
    ss = getSampleStyleSheet()
    brand = colors.HexColor("#" + BRAND)
    ss["Heading1"].textColor = brand
    els = []
    if LOGO_PATH.exists():
        els.append(Image(str(LOGO_PATH), width=6 * cm, height=6 * cm * 142 / 360, hAlign="LEFT"))
    els.append(Paragraph(f"<font size=8>{COMPANY['naam']} · {COMPANY['adres']} · {COMPANY['postcode']} "
                         f"{COMPANY['plaats']} · {COMPANY['website']}</font>", ss["Normal"]))
    els.append(Spacer(1, 14))
    els.append(Paragraph(f"{customer_name}<br/>" + (f"t.a.v. {contact}<br/>" if contact else "") +
                         address.replace("\n", "<br/>"), ss["Normal"]))
    els.append(Spacer(1, 8))
    els.append(Paragraph(f"Zeist, {date.today():%d-%m-%Y}", ss["Normal"]))
    els.append(Paragraph(f"Offerte {quote.number}: {quote.title}", ss["Heading1"]))
    els.append(Paragraph(f"Geachte {contact or 'heer/mevrouw'},<br/><br/>Hartelijk dank voor uw aanvraag. Op basis van de "
                         "door u verstrekte gegevens bieden wij u graag het volgende aan.", ss["Normal"]))
    els.append(Spacer(1, 10))
    data = [["Omschrijving", "Aantal", "Prijs", "Per maand"]]
    for ln in quote.lines:
        data.append([Paragraph(ln["omschrijving"], ss["Normal"]), f"{ln['aantal']:g} {ln.get('eenheid', '')}".strip(),
                     eur(ln["prijs"]), eur(ln["bedrag_maand"])])
    data += [["", "", "Subtotaal", eur(quote.subtotal_month)],
             ["", "", f"Btw {quote.vat_rate:g}%", eur(quote.vat_month)],
             ["", "", "Totaal p/m", eur(quote.total_month)]]
    tbl = Table(data, colWidths=[8.5 * cm, 2.5 * cm, 2.8 * cm, 3 * cm])
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), brand), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, len(quote.lines)), 0.4, colors.HexColor("#c9d3dd")),
        ("FONTNAME", (2, -1), (-1, -1), "Helvetica-Bold"), ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    els.append(tbl)
    els.append(Spacer(1, 10))
    calc = quote.calculation or {}
    if calc:
        els.append(Paragraph(f"Uitgangspunten: {calc.get('oppervlakte_m2', 0):g} m² {calc.get('gebouwtype', '')}, "
                             f"{calc.get('bezoeken_per_week', 0)} bezoek(en) per week, {calc.get('uren_per_bezoek', 0):g} "
                             f"uur per bezoek, {calc.get('uren_per_week', 0):g} uur per week.", ss["Normal"]))
    els.append(Paragraph(f"Deze offerte is geldig tot {quote.valid_until:%d-%m-%Y}. Op al onze diensten zijn onze "
                         "algemene voorwaarden van toepassing.", ss["Normal"]))
    els.append(Spacer(1, 16))
    els.append(Paragraph(f"Met vriendelijke groet,<br/><br/>{COMPANY['directeur']}<br/>Directeur, {COMPANY['naam']}",
                         ss["Normal"]))
    SimpleDocTemplate(str(out), pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.5 * cm,
                      title=f"Offerte {quote.number}", author=COMPANY["naam"]).build(els)
    return out


def excel(sheets: dict[str, list[list]], out: Path, money_cols: dict[str, set[int]] | None = None) -> Path:
    """sheets: {naam: [[koprij...], [rij...], ...]}"""
    wb = Workbook()
    wb.remove(wb.active)
    for name, rows in sheets.items():
        ws = wb.create_sheet(name[:31])
        for r in rows:
            ws.append(r)
        if rows:
            for c in ws[1]:
                c.font = Font(bold=True, color="FFFFFF")
                c.fill = PatternFill("solid", fgColor=BRAND)
            for i, col in enumerate(ws.columns, start=1):
                width = max(len(str(c.value or "")) for c in col) + 2
                ws.column_dimensions[col[0].column_letter].width = min(max(width, 10), 50)
                if money_cols and i in money_cols.get(name, set()):
                    for c in col[1:]:
                        c.number_format = '€ #,##0.00'
            ws.freeze_panes = "A2"
    out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out)
    return out


def doc_path(*parts: str) -> Path:
    p = settings.documents_dir.joinpath(*parts)
    p.parent.mkdir(parents=True, exist_ok=True)
    return p
