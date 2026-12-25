"""Uren controleren: één filter, één optelling en de export naar Excel en PDF.
Het scherm, de totalen, Excel en PDF rekenen allemaal met `select` en `total`."""
import re
from datetime import date, datetime, time, timedelta
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

import xlsxwriter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Image, KeepTogether, LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle
from sqlalchemy.orm import Session

from ..config import LOGO_PATH
from ..core import TZ
from ..models import Customer, Employee, Location
from .clock import labels
from .documents import BRAND
from .invoicing import company_info

DAYS = ("maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag")
MONTHS = ("januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december")
STATUS = {"ingediend": "te controleren", "goedgekeurd": "goedgekeurd", "afgekeurd": "afgekeurd"}
KEYS = {"medewerker": "employee_id", "klant": "customer_id", "object": "location_id"}
FILTERS = {"medewerkers": "employee_id", "klanten": "customer_id", "objecten": "location_id", "statussen": "status"}
# kolom: (naam, soort)
COLUMNS = {
    "week": ("Week", "getal"), "dag": ("Dag", "tekst"), "datum": ("Datum", "datum"), "medewerker": ("Medewerker", "tekst"), "klant": ("Klant", "tekst"),
    "object": ("Object", "tekst"), "in": ("Begin", "tijd"), "uit": ("Einde", "tijd"), "pauze": ("Pauze (min)", "getal"),
    "gepland": ("Gepland", "uren"), "geklokt": ("Geklokt", "uren"), "gecorrigeerd": ("Gecorrigeerd", "uren"), "uren": ("Uren", "uren"),
    "methode": ("Registratie", "tekst"), "status": ("Status", "tekst"), "bijzonderheden": ("Bijzonderheden", "tekst"),
    "regels": ("Regels", "getal"), "goedgekeurd": ("Goedgekeurd", "uren"), "ingediend": ("Te controleren", "uren"),
    "boven_contract": ("Boven contract", "uren"), "zaterdag": ("Zaterdag", "uren"), "zondag": ("Zondag", "uren"),
}
SUMS = ("regels", "goedgekeurd", "ingediend", "gepland", "geklokt", "gecorrigeerd")
# rapport: (titel, standaardkolommen, extra kolommen); 'uren' staat er altijd in
REPORTS = {
    "uitgebreid": ("Urenoverzicht", ("week", "dag", "datum", "medewerker", "klant", "object", "in", "uit", "pauze", "uren", "methode", "status", "bijzonderheden"),
                   ("gepland", "geklokt", "gecorrigeerd")),
    "medewerker": ("Samenvatting per medewerker", ("medewerker", "klant", "object", "uren"), SUMS),
    "klant": ("Samenvatting per klant", ("klant", "object", "medewerker", "uren"), SUMS),
    "eenvoudig": ("Eenvoudig overzicht", ("medewerker", "klant", "uren"), ("object", *SUMS)),
    "loon": ("Loonadministratie", ("medewerker", "uren", "boven_contract", "zaterdag", "zondag"), ("klant", "object", "regels")),
}
LOON = ("Alleen goedgekeurde uren. Boven contract: uren per week boven de contracturen; weken die deels buiten de periode of selectie vallen, "
        "tellen alleen voor het geselecteerde deel. Zaterdag- en zondaguren zijn de basis voor een toeslag; percentages en bedragen zijn niet berekend.")


# ------------------------------------------------------------------ filter en optelling
def match(r: dict, c, skip: str = "") -> bool:
    return all(f == skip or not getattr(c, f) or r[k] in getattr(c, f) for f, k in FILTERS.items())


def select(rows: list[dict], c) -> list[dict]:
    if c.omvang == "alles":
        return rows
    ids = set(c.regels)
    return [r for r in rows if match(r, c) and (c.omvang == "gefilterd" or r["id"] in ids)]


def options(db: Session, rows: list[dict], c) -> dict:
    """Per filter alle keuzes, met het aantal regels dat bij de ándere filters past."""
    count: dict[str, dict] = {f: {} for f in FILTERS}
    for f, k in FILTERS.items():
        for r in rows:
            count[f].setdefault(r[k], 0)
            count[f][r[k]] += match(r, c, f)
    emps, custs, locs = db.query(Employee).all(), db.query(Customer).all(), db.query(Location).all()
    en, cn, ln = labels(emps), labels(custs), labels(locs)

    def out(f, xs, names, active, **extra):
        keep = [x for x in xs if active(x) or x.id in count[f]]
        return sorted(({"id": x.id, "naam": names[x.id], "regels": count[f].get(x.id, 0), **{k: v(x) for k, v in extra.items()}} for x in keep),
                      key=lambda x: x["naam"].casefold())
    return {"medewerkers": out("medewerkers", emps, en, lambda e: e.active), "klanten": out("klanten", custs, cn, lambda k: k.status == "actief"),
            "objecten": out("objecten", locs, ln, lambda l: l.active, klant_id=lambda l: l.customer_id, extra=lambda l: cn.get(l.customer_id, "")),
            "statussen": [{"id": s, "naam": n.capitalize(), "regels": count["statussen"].get(s, 0)} for s, n in STATUS.items()]}


def total(rows: list[dict], field: str = "uren", status: str | None = None) -> float:
    """Afgekeurde uren tellen nooit mee."""
    return round(sum(r[field] or 0 for r in rows if r["status"] != "afgekeurd" and (not status or r["status"] == status)), 2)


def group(rows: list[dict], key) -> dict:
    out: dict = {}
    for r in rows:
        out.setdefault(key(r), []).append(r)
    return out


def periods(rows: list[dict], kind: str) -> list[tuple[str, date, date, list[dict]]]:
    def span(r):
        d = date.fromisoformat(r["datum"])
        if kind == "dag":
            return d, d
        if kind == "week":
            a = d - timedelta(days=d.weekday())
            return a, a + timedelta(days=6)
        a = d.replace(day=1)
        return a, (a + timedelta(days=32)).replace(day=1) - timedelta(days=1)

    def name(a):
        return {"dag": f"{DAYS[a.weekday()]} {a:%d-%m-%Y}", "week": f"Week {a.isocalendar().week} ({a.isocalendar().year})", "maand": f"{MONTHS[a.month - 1].capitalize()} {a.year}"}[kind]
    return [(name(a), a, b, x) for (a, b), x in sorted(group(rows, span).items())]


def ready(r: dict) -> bool:
    """Mag mee met 'alles goedkeuren'; de rest beoordeelt iemand zelf."""
    return r["status"] == "ingediend" and not r["signalen"] and not r["afwijkingen"]


def names(rows: list[dict], key: str) -> list[str]:
    return sorted({r[key] for r in rows}, key=str.casefold)


def totals(rows: list[dict]) -> dict:
    line = lambda n, x: {"naam": n, "regels": len(x), "uren": total(x), "goedgekeurd": total(x, status="goedgekeurd")}
    return {"regels": len(rows), "medewerkers": len({r["employee_id"] for r in rows}), "klanten": len({r["customer_id"] for r in rows}),
            "objecten": len({r["location_id"] for r in rows}), "uren": total(rows),
            **{s: total(rows, status=s) for s in ("ingediend", "goedgekeurd")}, "afgekeurd": round(sum(r["uren"] for r in rows if r["status"] == "afgekeurd"), 2),
            **{f: total(rows, f) for f in ("gepland", "geklokt", "gecorrigeerd")},
            "zonder_signaal": sum(1 for r in rows if ready(r)), "met_afwijking": sum(1 for r in rows if r["afwijkingen"]), "met_signaal": sum(1 for r in rows if r["signalen"]),
            "per": {**{k: [line(n, x) for n, x in sorted(group(rows, lambda r: f"{r['klant']} – {r['object']}" if k == "object" else r[k]).items(), key=lambda t: t[0].casefold())] for k in KEYS},
                    **{k: [line(n, x) for n, _, _, x in periods(rows, k)] for k in ("dag", "week", "maand")}}}


def catalog() -> list[dict]:
    return [{"id": k, "naam": t if k != "uitgebreid" else "Uitgebreid rapport",
             "kolommen": [{"id": c, "naam": COLUMNS[c][0], "aan": c in std, "vast": c == "uren"} for c in (*std, *extra)]} for k, (t, std, extra) in REPORTS.items()]


# ------------------------------------------------------------------ rapportregels
def remarks(r: dict) -> str:
    note = re.sub(r"^(Geklokt|Zelf ingevuld) [\d:]+-[\d:]+(, pauze \d+ min)?(\. |$)", "", r["notitie"] or "").strip()
    parts = [x[:1].upper() + x[1:] for x in (*r["signalen"], *(f"let op: {a}" for a in r["afwijkingen"]))]
    if r["tijdbron"] == "rooster":
        parts.append("Tijden uit het rooster, niet geklokt")
    return ". ".join([*parts, *([note] if note else [])])


def columns(c, rows: list[dict]) -> list[str]:
    _, std, extra = REPORTS[c.rapport]
    allowed = (*std, *extra)
    if set(c.kolommen) - set(allowed):
        raise ValueError("Onbekende kolom")
    cols = [k for k in (COLUMNS if c.rapport == "uitgebreid" else allowed) if k in {*(c.kolommen or std), "uren"}]
    if c.rapport == "uitgebreid" and "status" not in cols and any(r["status"] == "afgekeurd" for r in rows):
        cols.append("status")  # anders is niet te zien waarom een regel niet meetelt
    return cols


def detail(r: dict, col: str):
    d = date.fromisoformat(r["datum"])
    return {"dag": DAYS[d.weekday()], "datum": d, "status": STATUS[r["status"]], "bijzonderheden": remarks(r)}.get(col) if col in ("dag", "datum", "status", "bijzonderheden") \
        else time.fromisoformat(r[col]) if col in ("in", "uit") and r[col] else r[col]


def summary(rows: list[dict], cols: list[str], contract: dict[int, float], payroll: bool) -> list[list]:
    keys = [k for k in cols if k in KEYS]
    if payroll:
        rows = [r for r in rows if r["status"] == "goedgekeurd"]
    over: dict[int, float] = {}  # laatste regels van de week zijn de uren boven contract, zo klopt het ook per klant
    week: dict[tuple, float] = {}
    for r in rows:
        k = (r["employee_id"], date.fromisoformat(r["datum"]).isocalendar()[:2])
        before, week[k] = week.get(k, 0), week.get(k, 0) + r["uren"]
        limit = contract.get(r["employee_id"], 0)
        over[r["id"]] = max(0, week[k] - max(limit, before))
    weekend = lambda x, n: round(sum(r["uren"] for r in x if date.fromisoformat(r["datum"]).weekday() == n), 2)
    value = {"regels": len, "goedgekeurd": lambda x: total(x, status="goedgekeurd"), "ingediend": lambda x: total(x, status="ingediend"), "uren": total,
             "boven_contract": lambda x: round(sum(over[r["id"]] for r in x), 2), "zaterdag": lambda x: weekend(x, 5), "zondag": lambda x: weekend(x, 6),
             **{f: (lambda x, f=f: total(x, f)) for f in ("gepland", "geklokt", "gecorrigeerd")}}
    g = group(rows, lambda r: tuple(r[k] for k in keys))
    return [[dict(zip(keys, k))[c] if c in keys else value[c](x) for c in cols] for k, x in sorted(g.items(), key=lambda t: [n.casefold() for n in t[0]])]


def visible_keys(c, cols: list[str]) -> list[str]:
    """Wie een kolom medewerker, klant of object uitzet, krijgt die ook niet te zien in de totalen."""
    std = REPORTS[c.rapport][1]
    return [k for k in KEYS if k in cols or k not in std]


def about(c, rows: list[dict], keys: list[str]) -> list[tuple[str, str]]:
    def some(k):
        n = names(rows, k)
        return ", ".join(n[:12]) + (f" en {len(n) - 12} andere" if len(n) > 12 else "")
    out = [("Periode", f"{c.start:%d-%m-%Y} t/m {c.end:%d-%m-%Y}")]
    out += [(f"{ {'medewerker': 'Medewerkers', 'klant': 'Klanten', 'object': 'Objecten'}[k]} ({len(names(rows, k))})", some(k)) for k in keys]
    scope = {"selectie": f"{len(rows)} aangevinkte urenregels", "gefilterd": f"alle {len(rows)} gefilterde urenregels", "alles": f"alle {len(rows)} urenregels in de periode"}[c.omvang]
    return [*out, ("Inhoud", scope), ("Aangemaakt", f"{datetime.now(TZ):%d-%m-%Y %H:%M}")]


def export(db: Session, rows: list[dict], c) -> tuple[bytes, str, str]:
    if not rows:
        raise ValueError("Er zijn geen uren in deze selectie")
    if c.rapport == "loon" and not any(r["status"] == "goedgekeurd" for r in rows):
        raise ValueError("Er zijn nog geen goedgekeurde uren in deze selectie")
    cols = columns(c, rows)
    contract = dict(db.query(Employee.id, Employee.contract_hours_week).all())
    name = f"uren-{c.rapport}-{c.start}-{c.end}"
    parts = sorted(group(rows, lambda r: r[c.apart]).items(), key=lambda t: t[0].casefold()) if c.apart else []
    if c.soort == "xlsx":
        return _xlsx(db, rows, c, cols, contract, parts), f"{name}.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    if c.rapport == "loon":
        parts = [p for p in parts if any(r["status"] == "goedgekeurd" for r in p[1])]
    if not parts:
        return _pdf(db, rows, c, cols, contract), f"{name}.pdf", "application/pdf"
    files, used = [], set()
    for label, x in parts:
        files.append((f"{name}-{_unique(re.sub(r'[^A-Za-z0-9]+', '-', label).strip('-') or c.apart, used, 60)}.pdf", _pdf(db, x, c, cols, contract)))
    if len(files) == 1:
        return files[0][1], files[0][0], "application/pdf"
    buf = BytesIO()
    with ZipFile(buf, "w", ZIP_DEFLATED) as z:
        for n, b in files:
            z.writestr(n, b)
    return buf.getvalue(), f"{name}-per-{c.apart}.zip", "application/zip"


def _unique(name: str, used: set[str], size: int) -> str:
    base, n, name = name, 2, name[:size]
    while name.casefold() in used:
        name, n = f"{base[:size - 4]} {n}", n + 1
    used.add(name.casefold())
    return name


# ------------------------------------------------------------------ Excel
def _xlsx(db: Session, rows, c, cols, contract, parts) -> bytes:
    buf = BytesIO()
    wb = xlsxwriter.Workbook(buf, {"in_memory": True})
    wb.set_properties({"title": REPORTS[c.rapport][0], "author": company_info(db)["naam"]})
    base = {"font_name": "Arial", "font_size": 10, "valign": "top"}
    num = {"tekst": {"text_wrap": True}, "getal": {"num_format": "0", "align": "center"}, "uren": {"num_format": "#,##0.00"}, "datum": {"num_format": "dd-mm-yyyy", "align": "left"}, "tijd": {"num_format": "hh:mm"}}
    fmt = {k: wb.add_format({**base, **v}) for k, v in num.items()}
    bold = {k: wb.add_format({**base, **v, "bold": True, "top": 1, "bg_color": "#EAF2F8"}) for k, v in num.items()}
    head = wb.add_format({**base, "bold": True, "font_color": "#FFFFFF", "bg_color": f"#{BRAND}", "valign": "vcenter", "text_wrap": True})
    heads_fmt = {"uren": wb.add_format({**base, "bold": True, "font_color": "#FFFFFF", "bg_color": f"#{BRAND}", "valign": "vcenter", "align": "right"}),
                 "getal": wb.add_format({**base, "bold": True, "font_color": "#FFFFFF", "bg_color": f"#{BRAND}", "valign": "vcenter", "align": "center"})}
    title = wb.add_format({**base, "bold": True, "font_size": 16, "font_color": f"#{BRAND}"})
    strong = wb.add_format({**base, "bold": True})
    used: set[str] = set()

    def sheet(name):
        ws = wb.add_worksheet(_unique(re.sub(r"[\[\]:*?/\\']", " ", name).strip() or "Blad", used, 31))
        ws.set_landscape()
        ws.set_paper(9)
        ws.fit_to_pages(1, 0)
        ws.set_footer("&L" + company_info(db)["naam"].replace("&", "&&") + "&RPagina &P van &N")
        return ws

    def put(ws, y, x, v, kind, style=fmt):
        if v is None or v == "":
            ws.write_blank(y, x, None, style[kind])
        elif kind == "tekst":
            ws.write_string(y, x, v, style[kind])  # nooit als formule
        elif kind in ("datum", "tijd"):
            ws.write_datetime(y, x, v, style[kind])
        else:
            ws.write_number(y, x, v, style[kind])

    def table(ws, y0, heads, kinds, data):
        """Kop en regels; een (formule, uitkomst) wordt een echte formule met de uitkomst erbij, voor voorbeeldweergaven."""
        for x, h in enumerate(heads):
            ws.write_string(y0, x, h, heads_fmt.get(kinds[x], head))
        for y, r in enumerate(data, y0 + 1):
            for x, v in enumerate(r):
                if isinstance(v, tuple):
                    ws.write_formula(y, x, v[0], fmt[kinds[x]], v[1])
                else:
                    put(ws, y, x, v, kinds[x])
        return y0 + 1, y0 + len(data)

    def widths(ws, heads, kinds, data):
        for x, h in enumerate(heads):
            size = max([len(h) + 3] + [len(r[x]) + 2 for r in data if isinstance(r[x], str)])
            ws.set_column(x, x, min(max(size, 11 if kinds[x] != "tekst" else 12), 60 if h == "Bijzonderheden" else 38))

    letter = xlsxwriter.utility.xl_col_to_name

    def details(ws, x_rows, dcols):
        kinds, heads = [COLUMNS[k][1] for k in dcols], [COLUMNS[k][0] for k in dcols]
        data = [[detail(r, k) for k in dcols] for r in x_rows]
        a, b = table(ws, 0, heads, kinds, data)
        widths(ws, heads, kinds, data)
        ws.freeze_panes(1, 0)
        ws.repeat_rows(0)
        ws.autofilter(0, 0, b, len(dcols) - 1)
        ref = {k: f"${letter(i)}${a + 1}:${letter(i)}${b + 1}" for i, k in enumerate(dcols)}
        for i, k in enumerate(dcols):
            if kinds[i] == "uren":
                ws.write_formula(b + 1, i, formula(ref, "", [], k), bold["uren"], total(x_rows, k))
            else:
                put(ws, b + 1, i, "Totaal" if i == 0 else None, "tekst", bold)
        return ref

    def formula(ref, at, conds, field="uren", status=None):
        """SOMPRODUCT vergelijkt exact, ook bij namen met * of ?. Afgekeurde uren tellen niet mee."""
        f = [f"({at}{ref[k]}{op}{cell})" for k, op, cell in conds]
        if "status" in ref:
            f.append(f'({at}{ref["status"]}="{STATUS[status]}")' if status else f'({at}{ref["status"]}<>"{STATUS["afgekeurd"]}")')
        return f"=ROUND(SUMPRODUCT({'*'.join([*f, '1'])}*{at}{ref[field]}),2)"

    keys = visible_keys(c, cols)
    main = None
    if c.rapport != "uitgebreid":  # het gekozen rapport staat vooraan
        main = sheet(REPORTS[c.rapport][0])
        dcols = [k for k in REPORTS["uitgebreid"][1] if k not in KEYS or k in keys]
        dcols[dcols.index("uren"):dcols.index("uren")] = ["gepland", "geklokt", "gecorrigeerd"]
    else:
        dcols = cols
    ref = details(sheet("Gedetailleerde uren"), rows, dcols)
    at = "'Gedetailleerde uren'!"
    fields = [f for f in ("gepland", "geklokt", "gecorrigeerd") if f in ref]
    split = ["goedgekeurd", "ingediend"] if "status" in ref else []

    def closing(ws, y, a, b, kinds, data):
        for x, k in enumerate(kinds):
            if k in ("uren", "getal"):
                ws.write_formula(y, x, f"=SUM({letter(x)}{a + 1}:{letter(x)}{b + 1})", bold[k], round(sum((v[1] if isinstance(v, tuple) else v) or 0 for v in (r[x] for r in data)), 2))
            else:
                put(ws, y, x, "Totaal" if x == 0 else None, "tekst", bold)

    def summed(ws, lead, x_rows_by, y0=0):
        """Totaalblad: lead = kolommen met namen, x_rows_by = {namen: regels}."""
        heads = [COLUMNS[k][0] for k in lead] + ["Regels", "Uren", *(COLUMNS[k][0] for k in (*split, *fields))]
        kinds = ["tekst"] * len(lead) + ["getal"] + ["uren"] * (len(heads) - len(lead) - 1)
        data = []
        for y, (n, x) in enumerate(sorted(x_rows_by.items(), key=lambda t: [s.casefold() for s in t[0]]), y0 + 2):
            cond = [(k, "=", f"${letter(i)}{y}") for i, k in enumerate(lead)]
            data.append([*n, len(x), (formula(ref, at, cond), total(x)), *((formula(ref, at, cond, status=s), total(x, status=s)) for s in split),
                         *((formula(ref, at, cond, f), total(x, f)) for f in fields)])
        a, b = table(ws, y0, heads, kinds, data)
        closing(ws, b + 1, a, b, kinds, data)
        widths(ws, heads, kinds, data)
        ws.freeze_panes(y0 + 1, 0)

    if main:
        heads, kinds = [COLUMNS[k][0] for k in cols], [COLUMNS[k][1] for k in cols]
        if c.rapport == "loon":
            heads[cols.index("uren")] = "Goedgekeurde uren"
        lead, data = [k for k in cols if k in KEYS], summary(rows, cols, contract, c.rapport == "loon")
        for y, r in enumerate(data, 2):
            cond = [(k, "=", f"${letter(cols.index(k))}{y}") for k in lead]
            for x, k in enumerate(cols):
                status = "goedgekeurd" if c.rapport == "loon" or k == "goedgekeurd" else "ingediend" if k == "ingediend" else None
                if k in ("uren", "goedgekeurd", "ingediend", *fields):
                    r[x] = (formula(ref, at, cond, k if k in fields else "uren", status), r[x])
        a, b = table(main, 0, heads, kinds, data)
        closing(main, b + 1, a, b, kinds, data)
        widths(main, heads, kinds, data)
        main.freeze_panes(1, 0)
        if c.rapport == "loon":
            main.write_string(b + 3, 0, LOON, wb.add_format(base))
    for k in keys:
        lead = ["klant", "object"] if k == "object" and "klant" in keys else [k]
        summed(sheet(f"Totaal per {k}"), lead, group(rows, lambda r: tuple(r[x] for x in lead)))

    ws = sheet("Algemeen totaal")
    ws.set_column(0, 0, 30)
    ws.set_column(1, 3, 16)
    ws.write_string(0, 0, REPORTS[c.rapport][0], title)
    ws.write_string(1, 0, company_info(db)["naam"], strong)
    y = 3
    for k, v in about(c, rows, keys):
        ws.write_string(y, 0, k, strong)
        ws.write_string(y, 1, v, wb.add_format({**base, "text_wrap": False}))
        y += 1
    y += 1
    lines = [("Totaal uren", formula(ref, at, []), total(rows))]
    lines += [(COLUMNS[s][0], formula(ref, at, [], status=s), total(rows, status=s)) for s in split]
    lines += [(f"{COLUMNS[f][0]}e uren" if f != "gecorrigeerd" else "Handmatig gecorrigeerde uren", formula(ref, at, [], f), total(rows, f)) for f in fields]
    for i, (n, f, v) in enumerate(lines):
        ws.write_string(y, 0, n, bold["tekst"] if not i else fmt["tekst"])
        ws.write_formula(y, 1, f, (bold if not i else fmt)["uren"], v)
        y += 1
    if any(r["status"] == "afgekeurd" for r in rows):
        ws.write_string(y, 0, "Afgekeurde uren tellen niet mee in de totalen.", wb.add_format({**base, "italic": True}))
        y += 1
    for kind in ("maand", "week", "dag"):
        y += 1
        data = []
        for i, (n, a, b, x) in enumerate(periods(rows, kind), y + 2):
            v = total(x)
            data.append([n, a, b, (formula(ref, at, [("datum", ">=", f"$B{i}"), ("datum", "<=", f"$C{i}")]), v) if "datum" in ref else v])
        kinds = ["tekst", "datum", "datum", "uren"]
        a, b = table(ws, y, [f"Per {kind}", "Van", "Tot en met", "Uren"], kinds, data)
        closing(ws, b + 1, a, b, kinds, data)
        y = b + 2
    for label, x in parts:
        details(sheet(label), x, dcols)
    wb.close()
    return buf.getvalue()


# ------------------------------------------------------------------ PDF
class _Pages(Canvas):
    """Schrijft 'Pagina x van y' zodra het aantal pagina's bekend is."""
    foot = ""

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.saved = []

    def showPage(self):
        self.saved.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        for i, state in enumerate(self.saved, 1):
            self.__dict__.update(state)
            w = self._pagesize[0]
            self.setStrokeColor(colors.HexColor("#c9d3dd"))
            self.line(1.2 * cm, 1.25 * cm, w - 1.2 * cm, 1.25 * cm)
            self.setFillColor(colors.HexColor("#5b6b7a"))
            self.setFont("Tekst", 7.5)
            self.drawString(1.2 * cm, .85 * cm, self.foot)
            self.drawRightString(w - 1.2 * cm, .85 * cm, f"Pagina {i} van {len(self.saved)}")
            super().showPage()
        super().save()


def _text(v, kind: str) -> str:
    if v is None or v == "":
        return ""
    if kind == "datum":
        return f"{v:%d-%m-%Y}"
    if kind == "tijd":
        return f"{v:%H:%M}"
    if kind == "uren":
        return f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return str(v)


def _pdf(db: Session, rows, c, cols, contract) -> bytes:
    co, brand, keys = company_info(db), colors.HexColor(f"#{BRAND}"), visible_keys(c, cols)
    head, payroll = REPORTS[c.rapport][0], c.rapport == "loon"
    page = landscape(A4) if len(cols) > 6 else A4
    width = page[0] - 2.4 * cm - 12  # 12: binnenmarge van de pagina, zo lijnt de tabel uit met de tekst
    esc = lambda v: str(v).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    normal = ParagraphStyle("n", fontName="Tekst", fontSize=9, leading=12)
    h1 = ParagraphStyle("h1", fontName="Tekst-Bold", fontSize=17, leading=21, textColor=brand)
    h2 = ParagraphStyle("h2", fontName="Tekst-Bold", fontSize=11, leading=14, textColor=brand, spaceBefore=12, spaceAfter=5)

    def table(heads, kinds, data, last, w, size):
        """Vaste breedte voor getallen en tijden; namen en opmerkingen delen de rest, zodat niets buiten de pagina valt."""
        body = [[_text(v, k) for v, k in zip(r, kinds)] for r in data]
        need = [max(stringWidth(h, "Tekst-Bold", size), *(stringWidth(r[i], "Tekst-Bold", size) for r in (*body, last))) + 8 for i, h in enumerate(heads)]
        flex = [i for i, k in enumerate(kinds) if k == "tekst" and heads[i] not in ("Dag", "Status")]
        room = w - sum(n for i, n in enumerate(need) if i not in flex)
        want = {i: min(need[i], w * (.3 if heads[i] == "Bijzonderheden" else .5)) for i in flex}
        ws = [room * want[i] / sum(want.values()) if i in want else n for i, n in enumerate(need)]
        cell = ParagraphStyle("c", fontName="Tekst", fontSize=size, leading=size + 2)
        fat = ParagraphStyle("f", parent=cell, fontName="Tekst-Bold")
        wrap = lambda r, st: [Paragraph(esc(v), st) if i in flex else v for i, v in enumerate(r)]
        t = LongTable([heads, *(wrap(r, cell) for r in body), wrap(last, fat)], colWidths=ws, repeatRows=1)
        t.setStyle(TableStyle([
            ("FONT", (0, 0), (-1, 0), "Tekst-Bold", size), ("FONT", (0, 1), (-1, -2), "Tekst", size), ("FONT", (0, -1), (-1, -1), "Tekst-Bold", size),
            ("LEADING", (0, 0), (-1, -1), size + 2), ("BACKGROUND", (0, 0), (-1, 0), brand), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#eaf2f8")), ("LINEBELOW", (0, 1), (-1, -2), .3, colors.HexColor("#c9d3dd")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3),
            ("TOPPADDING", (0, 0), (-1, -1), 2.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
            *(("ALIGN", (i, 0), (i, -1), "RIGHT") for i, k in enumerate(kinds) if k in ("uren", "getal"))]))
        return t

    kinds, heads = [COLUMNS[k][1] for k in cols], [COLUMNS[k][0] for k in cols]
    if payroll:
        heads[cols.index("uren")] = "Goedgekeurde uren"
    if c.rapport == "uitgebreid":
        data = [[detail(r, k) for k in cols] for r in rows]
        sums = {k: total(rows, k) for k in cols if COLUMNS[k][1] == "uren"}
    else:
        data = summary(rows, cols, contract, payroll)
        sums = {k: round(sum(r[i] for r in data), 2) for i, k in enumerate(cols) if kinds[i] in ("uren", "getal")}
    last = [_text(sums[k], COLUMNS[k][1]) if k in sums else "" for k in cols]
    if cols[0] not in sums:
        last[0] = "Totaal"
    img = [Image(str(LOGO_PATH), width=4.6 * cm, height=4.6 * cm * 142 / 360, hAlign="LEFT"), Spacer(1, 6)] if LOGO_PATH.exists() else []
    info = "<br/>".join(f"<font name='Tekst-Bold'>{esc(k)}:</font> {esc(v)}" for k, v in about(c, rows, keys))
    els = [*img, Paragraph(esc(head), h1), Paragraph(esc(co["naam"]), normal), Spacer(1, 5), Paragraph(info, normal), Spacer(1, 10),
           table(heads, kinds, data, last, width, 7 if len(cols) > 13 else 7.5 if len(cols) > 6 else 9)]
    counted = [r for r in rows if r["status"] == "goedgekeurd"] if payroll else rows
    small = width if page == A4 else 17 * cm

    def block(title, labels_hours):
        if labels_hours:
            t = table([title, "Uren"], ["tekst", "uren"], labels_hours, ["Totaal", _text(total(counted), "uren")], small, 8.5)
            t.hAlign = "LEFT"
            els.extend([KeepTogether([Paragraph(f"Totaal per {title.lower()}", h2), t]) if len(labels_hours) < 25 else Paragraph(f"Totaal per {title.lower()}", h2)] + ([t] if len(labels_hours) >= 25 else []))
    for k in keys:
        g = group(counted, lambda r: (r["klant"], r["object"]) if k == "object" and "klant" in keys else (r[k],))
        block(COLUMNS[k][0], [[" – ".join(n), total(x)] for n, x in sorted(g.items(), key=lambda t: [s.casefold() for s in t[0]])])
    for kind in ("dag", "week", "maand"):
        block(kind.capitalize(), [[f"{n}" + (f": {a:%d-%m} t/m {b:%d-%m-%Y}" if kind == "week" else ""), total(x)] for n, a, b, x in periods(counted, kind)])
    lines = [["Totaal uren" if not payroll else "Totaal goedgekeurde uren", total(counted)]]
    if not payroll:
        lines += [["Goedgekeurd", total(rows, status="goedgekeurd")], ["Te controleren", total(rows, status="ingediend")]]
        lines += [["Gepland (rooster)", total(rows, "gepland")], ["Daadwerkelijk geklokt", total(rows, "geklokt")], ["Handmatig gecorrigeerd", total(rows, "gecorrigeerd")]]
    t = LongTable([[n, _text(v, "uren")] for n, v in lines], colWidths=[small - 3 * cm, 3 * cm], hAlign="LEFT")
    t.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Tekst", 9), ("FONT", (0, 0), (-1, 0), "Tekst-Bold", 10.5), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eaf2f8")),
                           ("ALIGN", (1, 0), (1, -1), "RIGHT"), ("LINEBELOW", (0, 0), (-1, -1), .3, colors.HexColor("#c9d3dd"))]))
    els.append(KeepTogether([Paragraph("Algemeen totaal", h2), t]))
    notes = [LOON] if payroll else []
    waiting = total(rows, status="ingediend")
    if payroll and waiting:
        notes.append(f"{_text(waiting, 'uren')} uur in deze selectie is nog niet goedgekeurd en telt niet mee.")
    if any(r["status"] == "afgekeurd" for r in rows):
        notes.append("Afgekeurde uren tellen niet mee in de totalen.")
    if notes:
        els += [Spacer(1, 10), Paragraph(esc(" ".join(notes)), ParagraphStyle("s", parent=normal, fontSize=8, leading=10, textColor=colors.HexColor("#5b6b7a")))]
    buf = BytesIO()
    maker = type("Pages", (_Pages,), {"foot": f"{co['naam']}  ·  {head}  ·  {c.start:%d-%m-%Y} t/m {c.end:%d-%m-%Y}"})
    SimpleDocTemplate(buf, pagesize=page, leftMargin=1.2 * cm, rightMargin=1.2 * cm, topMargin=1.2 * cm, bottomMargin=1.6 * cm,
                      title=head, author=co["naam"]).build(els, canvasmaker=maker)
    return buf.getvalue()
