# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Rapportages: één specificatie -> A4-PDF (reportlab) én XLSX (openpyxl) met dezelfde cijfers.

Totalen worden één keer in Python berekend (`Table.totals()`); de PDF toont die waarden, de XLSX gebruikt
SUBTOTAAL-formules over precies dezelfde cellen. Tests vergelijken beide met het dashboard.
"""
import io
from dataclasses import dataclass, field
from datetime import date, datetime, time
from decimal import Decimal, ROUND_HALF_UP

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.drawing.image import Image as XLImage
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer,
                                Table as RLTable, TableStyle)

from .config import COMPANY, LOGO
from .db import local_now

NAVY = colors.HexColor("#0B2545")
BLUE = colors.HexColor("#1D6FD8")
GREEN = colors.HexColor("#16A34A")
LIGHT = colors.HexColor("#EEF3FA")
SERIES = ["#1D6FD8", "#16A34A", "#F59E0B", "#7C3AED", "#DC2626", "#0891B2"]


@dataclass
class Col:
    key: str
    label: str
    kind: str = "text"  # text|int|num|money|hours|km|date|time|datetime|pct
    total: bool = False
    width: float | None = None  # mm in PDF


@dataclass
class Table:
    title: str
    cols: list[Col]
    rows: list[dict]
    sheet: str | None = None
    note: str = ""

    def totals(self) -> dict:
        out = {}
        for c in self.cols:
            if c.total:
                s = sum((Decimal(str(r.get(c.key) or 0)) for r in self.rows), Decimal("0"))
                out[c.key] = float(s.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
        return out


@dataclass
class Chart:
    title: str
    labels: list[str]
    series: list[tuple[str, list[float]]]
    unit: str = ""


@dataclass
class KeyValues:
    title: str
    items: list[tuple[str, str]]


@dataclass
class Text:
    text: str


@dataclass
class Report:
    title: str
    period: str
    sections: list = field(default_factory=list)
    signatures: list[str] = field(default_factory=list)
    photos: list[tuple[str, bytes]] = field(default_factory=list)
    landscape: bool = False
    subject: str = ""  # bv. naam medewerker of voertuig


# ------------------------------------------------------------------ opmaak
def fmt_money(v) -> str:
    v = float(v or 0)
    s = f"{abs(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"€ {'-' if v < 0 else ''}{s}"


def fmt_num(v, d=2) -> str:
    s = f"{float(v or 0):,.{d}f}"
    return s.replace(",", "X").replace(".", ",").replace("X", ".")


def fmt_hours(v) -> str:
    v = float(v or 0)
    m = round(abs(v) * 60)
    return f"{'-' if v < 0 else ''}{m // 60}:{m % 60:02d}"


def fmt_cell(v, kind: str) -> str:
    if v is None or v == "":
        return ""
    if kind == "money":
        return fmt_money(v)
    if kind == "hours":
        return fmt_hours(v)
    if kind in ("num", "km"):
        return fmt_num(v, 1 if kind == "km" else 2)
    if kind == "int":
        return f"{int(v):,}".replace(",", ".")
    if kind == "pct":
        return fmt_num(v, 1) + "%"
    if kind == "date":
        d = v if isinstance(v, date) else date.fromisoformat(str(v)[:10])
        return d.strftime("%d-%m-%Y")
    if kind == "time":
        if isinstance(v, (datetime, time)):
            return v.strftime("%H:%M")
        return str(v)[:5] if len(str(v)) <= 8 else datetime.fromisoformat(str(v)).strftime("%H:%M")
    if kind == "datetime":
        d = v if isinstance(v, datetime) else datetime.fromisoformat(str(v))
        return d.strftime("%d-%m-%Y %H:%M")
    return str(v)


# ------------------------------------------------------------------ PDF
def _styles():
    ss = getSampleStyleSheet()
    return {
        "title": ParagraphStyle("t", parent=ss["Title"], textColor=NAVY, fontSize=17, spaceAfter=2, alignment=0),
        "period": ParagraphStyle("p", parent=ss["Normal"], textColor=BLUE, fontSize=11, spaceAfter=8),
        "h2": ParagraphStyle("h2", parent=ss["Heading2"], textColor=NAVY, fontSize=12, spaceBefore=8, spaceAfter=4),
        "cell": ParagraphStyle("c", parent=ss["Normal"], fontSize=7.5, leading=9),
        "cellb": ParagraphStyle("cb", parent=ss["Normal"], fontSize=7.5, leading=9, fontName="Helvetica-Bold",
                                textColor=colors.white),
        "normal": ParagraphStyle("n", parent=ss["Normal"], fontSize=9, leading=12),
        "small": ParagraphStyle("s", parent=ss["Normal"], fontSize=7, textColor=colors.grey),
    }


class _NumberedCanvasMixin:
    pass


def _make_canvas_class(report: Report):
    from reportlab.pdfgen import canvas as rl_canvas

    class NumberedCanvas(rl_canvas.Canvas):
        def __init__(self, *a, **k):
            super().__init__(*a, **k)
            self._saved = []

        def showPage(self):
            self._saved.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            total = len(self._saved)
            for state in self._saved:
                self.__dict__.update(state)
                self._decorate(total)
                super().showPage()
            super().save()

        def _decorate(self, total):
            w, h = self._pagesize
            self.saveState()
            if LOGO.exists():
                self.drawImage(str(LOGO), 15 * mm, h - 25 * mm, width=36 * mm, height=14 * mm, mask="auto",
                               preserveAspectRatio=True)
            self.setFont("Helvetica-Bold", 8.5)
            self.setFillColor(NAVY)
            self.drawRightString(w - 15 * mm, h - 14 * mm, COMPANY["name"])
            self.setFont("Helvetica", 7.5)
            self.setFillColor(colors.HexColor("#475569"))
            self.drawRightString(w - 15 * mm, h - 18 * mm, f"{COMPANY['address']}, {COMPANY['postal']} {COMPANY['city']}")
            self.drawRightString(w - 15 * mm, h - 22 * mm, f"{COMPANY['phone']} · {COMPANY['email']} · {COMPANY['website']}")
            self.setStrokeColor(BLUE)
            self.setLineWidth(1.2)
            self.line(15 * mm, h - 28 * mm, w - 15 * mm, h - 28 * mm)
            self.setFont("Helvetica", 7)
            self.setFillColor(colors.grey)
            self.drawString(15 * mm, 10 * mm, f"{report.title} · {report.period} · aangemaakt {local_now():%d-%m-%Y %H:%M}")
            self.drawRightString(w - 15 * mm, 10 * mm, f"Pagina {self._pageNumber} van {total}")
            self.restoreState()

    return NumberedCanvas


def _pdf_table(t: Table, st, avail_w: float):
    head = [Paragraph(c.label, st["cellb"]) for c in t.cols]
    body = [[Paragraph(fmt_cell(r.get(c.key), c.kind), st["cell"]) for c in t.cols] for r in t.rows]
    data = [head] + body
    tot = t.totals()
    if tot:
        row = []
        for i, c in enumerate(t.cols):
            if c.key in tot:
                row.append(Paragraph(f"<b>{fmt_cell(tot[c.key], c.kind)}</b>", st["cell"]))
            else:
                row.append(Paragraph("<b>Totaal</b>" if i == 0 else "", st["cell"]))
        data.append(row)
    fixed = sum((c.width or 0) * mm for c in t.cols)
    free = [c for c in t.cols if not c.width]
    rest = max(avail_w - fixed, 20 * mm)
    widths = [(c.width * mm) if c.width else rest / max(len(free), 1) for c in t.cols]
    tbl = RLTable(data, colWidths=widths, repeatRows=1)
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1 if not tot else -2), [colors.white, LIGHT]),
        ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3),
    ]
    if tot:
        style += [("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#DCFCE7")),
                  ("LINEABOVE", (0, -1), (-1, -1), 1, GREEN)]
    for i, c in enumerate(t.cols):
        if c.kind in ("int", "num", "money", "hours", "km", "pct"):
            style.append(("ALIGN", (i, 1), (i, -1), "RIGHT"))
    tbl.setStyle(TableStyle(style))
    return tbl


def _pdf_chart(ch: Chart, avail_w: float):
    h = 62 * mm
    d = Drawing(avail_w, h)
    d.add(String(0, h - 10, ch.title + (f" ({ch.unit})" if ch.unit else ""), fontName="Helvetica-Bold", fontSize=9,
                 fillColor=NAVY))
    bc = VerticalBarChart()
    bc.x, bc.y, bc.width, bc.height = 30, 28, avail_w - 40, h - 48
    bc.data = [tuple(float(v or 0) for v in vals) for _, vals in ch.series] or [(0,)]
    bc.categoryAxis.categoryNames = [str(l)[:12] for l in ch.labels]
    bc.categoryAxis.labels.fontSize = 6
    bc.categoryAxis.labels.angle = 30 if len(ch.labels) > 8 else 0
    bc.categoryAxis.labels.dy = -4
    bc.valueAxis.labels.fontSize = 6
    bc.valueAxis.valueMin = 0
    bc.valueAxis.gridStrokeColor = colors.HexColor("#E2E8F0")
    bc.valueAxis.visibleGrid = True
    bc.barSpacing = 1
    for i in range(len(bc.data)):
        bc.bars[i].fillColor = colors.HexColor(SERIES[i % len(SERIES)])
        bc.bars[i].strokeColor = None
    d.add(bc)
    x = 30
    for i, (name, _) in enumerate(ch.series):
        from reportlab.graphics.shapes import Rect
        d.add(Rect(x, 4, 7, 7, fillColor=colors.HexColor(SERIES[i % len(SERIES)]), strokeColor=None))
        d.add(String(x + 10, 5, name, fontSize=7))
        x += 14 + len(name) * 4
    return d


def to_pdf(report: Report) -> bytes:
    buf = io.BytesIO()
    size = landscape(A4) if report.landscape else A4
    doc = SimpleDocTemplate(buf, pagesize=size, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=33 * mm,
                            bottomMargin=17 * mm, title=report.title, author=COMPANY["name"])
    st = _styles()
    avail = size[0] - 30 * mm
    flow = [Paragraph(report.title, st["title"]),
            Paragraph(report.period + (f" · {report.subject}" if report.subject else ""), st["period"])]
    for s in report.sections:
        if isinstance(s, Table):
            flow.append(Paragraph(s.title, st["h2"]))
            if s.note:
                flow.append(Paragraph(s.note, st["small"]))
            if s.rows:
                flow.append(_pdf_table(s, st, avail))
            else:
                flow.append(Paragraph("Geen gegevens in deze periode.", st["normal"]))
        elif isinstance(s, Chart):
            flow.append(Spacer(1, 4))
            flow.append(_pdf_chart(s, avail))
        elif isinstance(s, KeyValues):
            flow.append(Paragraph(s.title, st["h2"]))
            data = [[Paragraph(k, st["cell"]), Paragraph(f"<b>{v}</b>", st["cell"])] for k, v in s.items]
            t = RLTable(data, colWidths=[avail * 0.55, avail * 0.45])
            t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
                                   ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, LIGHT])]))
            flow.append(t)
        elif isinstance(s, Text):
            flow.append(Paragraph(s.text, st["normal"]))
        flow.append(Spacer(1, 5))
    if report.signatures:
        cells = []
        for name in report.signatures:
            cells.append([Spacer(1, 18 * mm), Paragraph("_" * 34, st["normal"]), Paragraph(name, st["small"]),
                          Paragraph("Datum: ____-____-________", st["small"])])
        sig = RLTable([cells], colWidths=[avail / len(cells)] * len(cells))
        flow.append(KeepTogether([Paragraph("Ondertekening", st["h2"]), sig]))
    for i, (caption, data) in enumerate(report.photos):
        if i == 0:
            flow.append(PageBreak())
            flow.append(Paragraph("Bijlage: foto's", st["h2"]))
        try:
            img = Image(io.BytesIO(data))
            ratio = img.imageHeight / float(img.imageWidth or 1)
            w = min(avail, 120 * mm)
            img.drawWidth, img.drawHeight = w, min(w * ratio, 110 * mm)
            flow.append(KeepTogether([img, Paragraph(caption, st["small"]), Spacer(1, 4)]))
        except Exception:  # noqa: BLE001
            flow.append(Paragraph(f"{caption}: foto kon niet worden geladen", st["small"]))
    doc.build(flow, canvasmaker=_make_canvas_class(report))
    return buf.getvalue()


# ------------------------------------------------------------------ XLSX
XL_FORMATS = {
    "money": '[$€-413] #,##0.00;[Red][$€-413] -#,##0.00',
    "num": "#,##0.00", "km": "#,##0.0", "int": "#,##0", "hours": "#,##0.00", "pct": '0.0"%"',
    "date": "DD-MM-YYYY", "time": "HH:MM", "datetime": "DD-MM-YYYY HH:MM",
}
HEAD_FILL = PatternFill("solid", fgColor="0B2545")
TOTAL_FILL = PatternFill("solid", fgColor="DCFCE7")
THIN = Side(style="thin", color="CBD5E1")


def _xl_value(v, kind):
    if v is None or v == "":
        return None
    if kind == "date":
        return v if isinstance(v, date) else date.fromisoformat(str(v)[:10])
    if kind == "datetime":
        d = v if isinstance(v, datetime) else datetime.fromisoformat(str(v))
        return d.replace(tzinfo=None)
    if kind == "time":
        if isinstance(v, datetime):
            return v.replace(tzinfo=None).time()
        if isinstance(v, time):
            return v
        s = str(v)
        return datetime.fromisoformat(s).replace(tzinfo=None).time() if len(s) > 8 else time.fromisoformat(s)
    if kind in ("money", "num", "km", "hours", "pct"):
        return float(v)
    if kind == "int":
        return int(v)
    return str(v)


def _safe_sheet(name: str, used: set) -> str:
    base = "".join(ch for ch in name if ch not in '[]:*?/\\')[:31] or "Blad"
    n, i = base, 2
    while n in used:
        n = f"{base[:28]} {i}"
        i += 1
    used.add(n)
    return n


def _xl_header(ws, report: Report, title: str):
    if LOGO.exists():
        img = XLImage(str(LOGO))
        img.width, img.height = 150, 59
        ws.add_image(img, "A1")
    ws["C1"] = COMPANY["name"]
    ws["C1"].font = Font(bold=True, size=12, color="0B2545")
    ws["C2"] = f"{COMPANY['address']}, {COMPANY['postal']} {COMPANY['city']} · {COMPANY['phone']} · {COMPANY['email']}"
    ws["C2"].font = Font(size=9, color="475569")
    ws["A5"] = title
    ws["A5"].font = Font(bold=True, size=14, color="0B2545")
    ws["A6"] = report.period + (f" · {report.subject}" if report.subject else "")
    ws["A6"].font = Font(size=10, color="1D6FD8")
    ws["A7"] = f"Aangemaakt: {local_now():%d-%m-%Y %H:%M}"
    ws["A7"].font = Font(size=8, color="64748B")
    ws.row_dimensions[1].height = 24
    ws.row_dimensions[2].height = 20


def _xl_table(ws, t: Table, start_row: int) -> dict:
    """Schrijft tabel; geeft {key: celadres totaal} terug."""
    for ci, c in enumerate(t.cols, start=1):
        cell = ws.cell(row=start_row, column=ci, value=c.label)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD_FILL
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        cell.border = Border(top=THIN, bottom=THIN, left=THIN, right=THIN)
    r = start_row
    for row in t.rows:
        r += 1
        for ci, c in enumerate(t.cols, start=1):
            cell = ws.cell(row=r, column=ci, value=_xl_value(row.get(c.key), c.kind))
            if c.kind in XL_FORMATS:
                cell.number_format = XL_FORMATS[c.kind]
            cell.border = Border(bottom=THIN)
    first, last = start_row + 1, r
    refs = {}
    if any(c.total for c in t.cols):
        tr = r + 1
        ws.cell(row=tr, column=1, value="Totaal").font = Font(bold=True)
        for ci, c in enumerate(t.cols, start=1):
            cell = ws.cell(row=tr, column=ci)
            cell.fill = TOTAL_FILL
            if c.total:
                col = get_column_letter(ci)
                cell.value = f"=SUBTOTAL(9,{col}{first}:{col}{max(last, first)})" if t.rows else 0
                cell.number_format = XL_FORMATS.get(c.kind, "General")
                cell.font = Font(bold=True)
                refs[c.key] = f"{col}{tr}"
    if t.rows:
        ws.auto_filter.ref = f"A{start_row}:{get_column_letter(len(t.cols))}{last}"
    for ci, c in enumerate(t.cols, start=1):
        width = max([len(c.label)] + [len(fmt_cell(rw.get(c.key), c.kind)) for rw in t.rows[:200]] + [8])
        cur = ws.column_dimensions[get_column_letter(ci)].width or 0
        ws.column_dimensions[get_column_letter(ci)].width = max(cur, min(width + 2, 48))
    return refs


def to_xlsx(report: Report) -> bytes:
    wb = Workbook()
    used: set[str] = set()
    dash = wb.active
    dash.title = _safe_sheet("Dashboard", used)
    _xl_header(dash, report, report.title)
    row = 9
    charts = [s for s in report.sections if isinstance(s, Chart)]
    for s in report.sections:
        if isinstance(s, KeyValues):
            dash.cell(row=row, column=1, value=s.title).font = Font(bold=True, color="0B2545", size=11)
            row += 1
            for k, v in s.items:
                dash.cell(row=row, column=1, value=k)
                dash.cell(row=row, column=2, value=v).font = Font(bold=True)
                row += 1
            row += 1
        elif isinstance(s, Text):
            dash.cell(row=row, column=1, value=s.text)
            row += 2
    dash.column_dimensions["A"].width = max(dash.column_dimensions["A"].width or 0, 42)
    dash.column_dimensions["B"].width = max(dash.column_dimensions["B"].width or 0, 22)
    for ch in charts:
        # gegevens voor grafiek onder elkaar op het dashboard
        dash.cell(row=row, column=1, value=ch.title).font = Font(bold=True, color="0B2545")
        hdr = row + 1
        dash.cell(row=hdr, column=1, value="Categorie").font = Font(bold=True)
        for si, (name, _) in enumerate(ch.series, start=2):
            dash.cell(row=hdr, column=si, value=name).font = Font(bold=True)
        for li, label in enumerate(ch.labels, start=1):
            dash.cell(row=hdr + li, column=1, value=str(label))
            for si, (_, vals) in enumerate(ch.series, start=2):
                dash.cell(row=hdr + li, column=si, value=float(vals[li - 1] or 0)).number_format = "#,##0.00"
        bc = BarChart()
        bc.title = ch.title
        bc.y_axis.title = ch.unit or None
        bc.height, bc.width = 7.5, 16
        data = Reference(dash, min_col=2, max_col=1 + len(ch.series), min_row=hdr, max_row=hdr + len(ch.labels))
        cats = Reference(dash, min_col=1, min_row=hdr + 1, max_row=hdr + len(ch.labels))
        bc.add_data(data, titles_from_data=True)
        bc.set_categories(cats)
        dash.add_chart(bc, f"E{row}")
        row = hdr + max(len(ch.labels), 14) + 2
    for s in report.sections:
        if not isinstance(s, Table):
            continue
        ws = wb.create_sheet(_safe_sheet(s.sheet or s.title, used))
        _xl_header(ws, report, s.title)
        start = 9
        if s.note:
            ws.cell(row=8, column=1, value=s.note).font = Font(size=8, italic=True, color="64748B")
        _xl_table(ws, s, start)
        ws.freeze_panes = ws.cell(row=start + 1, column=1)
        ws.page_setup.orientation = "landscape"
        ws.page_setup.fitToWidth = 1
        ws.print_title_rows = f"{start}:{start}"
        ws.oddFooter.right.text = "Pagina &P van &N"
        ws.oddFooter.left.text = f"{COMPANY['name']} · {report.title}"
    if report.signatures:
        ws = dash
        row += 1
        dash.cell(row=row, column=1, value="Ondertekening").font = Font(bold=True, color="0B2545")
        for i, name in enumerate(report.signatures):
            dash.cell(row=row + 2, column=1 + i * 2, value="______________________")
            dash.cell(row=row + 3, column=1 + i * 2, value=name)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
