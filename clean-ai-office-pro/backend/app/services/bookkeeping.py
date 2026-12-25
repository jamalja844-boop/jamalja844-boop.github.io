"""Boekhouding: leveranciers en inkoopfacturen, btw-overzicht, winst-en-verliesrekening, openstaande posten,
rapportages (PDF/Excel) en urenimport uit Clean Tijdregistratie. Dient zelf geen aangifte in en betaalt niets."""
import re
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import httpx
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from ..config import LOGO_PATH, settings
from ..core import get_setting, log, put_setting, today
from ..models import (AccountingLink, BankTransaction, Customer, Employee, Invoice, Location, PurchaseInvoice, Supplier,
                      SupplierPayment, TimeEntry)
from ..security import get_secret
from . import finance
from .documents import BRAND, eur, excel, register
from .invoicing import company_info

# Onderdelen van het boekhoudersportaal die de directeur per boekhouder vrijgeeft
PORTAL_PARTS = {"verkoop": "Verkoopfacturen en debiteuren", "inkoop": "Inkoopfacturen en crediteuren",
                "bank": "Banktransacties", "btw": "Btw-overzicht", "rapportages": "Winst en verlies"}
VAT_TYPES = {"normaal": "Btw op de factuur", "verlegd": "Btw verlegd (binnenland)", "eu": "Uit een EU-land", "buiten_eu": "Van buiten de EU"}
FILE_TYPES = {b"%PDF": ".pdf", b"\xff\xd8\xff": ".jpg", b"\x89PNG": ".png"}


class BookError(ValueError):
    pass


def categories(db: Session) -> dict[str, dict]:
    return {c["code"]: c for c in get_setting(db, "boekhouding")["categorieen"]}


# ------------------------------------------------------------------ inkoop
def next_number(db: Session, year: int) -> str:
    nums = [int(n.split("-")[1]) for (n,) in db.query(PurchaseInvoice.number).filter(PurchaseInvoice.number.like(f"I{year}-%"))]
    return f"I{year}-{max(nums, default=0) + 1:04d}"


def refresh_purchases(db: Session) -> None:
    t = today()
    for p in db.query(PurchaseInvoice).filter(PurchaseInvoice.status != "betaald").all():
        if p.paid_amount * p.amount_incl >= 0 and abs(p.paid_amount) >= abs(p.amount_incl) - 0.01:
            p.status = "betaald"
        elif p.due_date < t:
            p.status = "vervallen"
        else:
            p.status = "deels_betaald" if p.paid_amount else "open"
    db.flush()


def clean_lines(db: Session, lines: list[dict], vat_type: str) -> list[dict]:
    cats, out = categories(db), []
    for l in lines:
        amount, pct = round(float(l.get("bedrag") or 0), 2), float(l.get("btw_pct") if l.get("btw_pct") is not None else 21)
        if not amount:
            continue
        if pct not in (0, 9, 21):
            raise BookError("Kies 0, 9 of 21% btw")
        if l.get("categorie") not in cats:
            raise BookError("Kies bij elke regel een categorie")
        calc = round(amount * pct / 100, 2)
        vat = calc if l.get("btw") is None else round(float(l["btw"]), 2)
        # De leverancier kan per regel anders afronden; grotere verschillen zijn een tikfout
        if abs(vat - calc) > 0.05:
            raise BookError(f"De btw bij {eur(amount)} hoort rond {eur(calc)} te zijn, niet {eur(vat)}")
        # Bij verlegde btw staat er geen btw op de factuur; het tarief is nodig voor de eigen aangifte
        out.append({"omschrijving": str(l.get("omschrijving") or cats[l["categorie"]]["naam"])[:300], "categorie": l["categorie"],
                    "bedrag": amount, "btw_pct": pct, "btw": vat if vat_type == "normaal" else 0.0})
    if not out:
        raise BookError("Vul minstens één regel met een bedrag in")
    return out


def _key(number: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", number.upper())[:80]


def _locked(db: Session, p: PurchaseInvoice) -> None:
    if p.paid_amount or db.query(SupplierPayment).filter_by(purchase_id=p.id).first():
        raise BookError("Op deze inkoopfactuur is al een betaling geboekt. Maak die eerst los.")
    if db.query(AccountingLink).filter_by(kind="inkoop", local_id=p.id).first():
        raise BookError("Deze inkoopfactuur staat al in uw boekhoudpakket. Boek een correctie met een creditfactuur.")


def save_purchase(db: Session, data: dict, actor: str, p: PurchaseInvoice | None = None) -> PurchaseInvoice:
    sup = db.get(Supplier, data.get("supplier_id") or 0)
    if not sup:
        raise BookError("Kies een leverancier")
    number, key = str(data.get("invoice_number") or "").strip()[:80], _key(str(data.get("invoice_number") or ""))
    if not key:
        raise BookError("Vul het factuurnummer van de leverancier in")
    dup = db.query(PurchaseInvoice).filter_by(supplier_id=sup.id, invoice_key=key).first()
    if dup and (p is None or dup.id != p.id):
        raise BookError(f"Factuur {number} van {sup.name} is al geboekt als {dup.number}")
    vat_type = data.get("vat_type") or "normaal"
    if vat_type not in VAT_TYPES:
        raise BookError("Onbekende btw-soort")
    if p:
        _locked(db, p)
    lines = clean_lines(db, data.get("lines") or [], vat_type)
    excl, vat = round(sum(l["bedrag"] for l in lines), 2), round(sum(l["btw"] for l in lines), 2)
    d = data["invoice_date"]
    new = p is None
    if new:
        p = PurchaseInvoice(number=next_number(db, d.year), paid_amount=0)
        db.add(p)
    p.supplier_id, p.invoice_number, p.invoice_key, p.invoice_date = sup.id, number, key, d
    p.due_date = data.get("due_date") or d + timedelta(days=sup.payment_days)
    p.lines, p.vat_type, p.vat_deductible = lines, vat_type, data.get("vat_deductible", True)
    p.amount_excl, p.vat_amount, p.amount_incl = excl, vat, round(excl + vat, 2)
    p.notes = data.get("notes") or None
    p.status = "open"
    sup.default_category = lines[0]["categorie"]
    db.flush()
    refresh_purchases(db)
    db.commit()
    log(db, actor, "inkoopfactuur_geboekt" if new else "inkoopfactuur_gewijzigd", "purchase_invoice", p.id,
        {"nummer": p.number, "totaal_incl": p.amount_incl})
    return p


def delete_purchase(db: Session, p: PurchaseInvoice, actor: str) -> None:
    _locked(db, p)
    if p.file_path:
        Path(p.file_path).unlink(missing_ok=True)
        from ..models import Document
        db.query(Document).filter_by(entity="purchase_invoice", entity_id=p.id).delete()
    log(db, actor, "inkoopfactuur_verwijderd", "purchase_invoice", p.id, {"nummer": p.number, "leveranciersnummer": p.invoice_number})
    db.delete(p)
    db.commit()


def attach_file(db: Session, p: PurchaseInvoice, data: bytes, filename: str, actor: str) -> PurchaseInvoice:
    suffix = next((s for magic, s in FILE_TYPES.items() if data.startswith(magic)), None)
    if not suffix:
        raise BookError("Kies een pdf, jpg of png")
    if p.file_path:
        raise BookError("Er zit al een bestand bij deze factuur")
    out = settings.documents_dir / "inkoop" / f"{p.number}{suffix}"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(data)
    p.file_path, p.file_name = str(out), Path(filename).name[:200]
    db.commit()
    register(db, out, f"{p.number} {p.file_name}"[:200], "inkoopfactuur", actor, "purchase_invoice", p.id, ["directeur", "administratie"],
             mime={".jpg": "image/jpeg", ".png": "image/png"}.get(suffix))
    return p


def pay_purchase(db: Session, p: PurchaseInvoice, amount: float, d: date, reference: str, actor: str) -> PurchaseInvoice:
    """Legt een al gedane betaling vast. Het programma maakt zelf nooit geld over."""
    open_amt, amount = round(p.amount_incl - p.paid_amount, 2), round(amount, 2)
    if amount * open_amt <= 0 or abs(amount) > abs(open_amt) + 0.005:
        raise BookError(f"Er staat nog {eur(open_amt)} open")
    db.add(SupplierPayment(purchase_id=p.id, amount=amount, date=d, reference=reference[:300]))
    p.paid_amount = round(p.paid_amount + amount, 2)
    db.flush()
    refresh_purchases(db)
    db.commit()
    log(db, actor, "leveranciersbetaling_vastgelegd", "purchase_invoice", p.id, {"bedrag": amount})
    return p


# ------------------------------------------------------------------ overzichten
def _sales(db: Session, start: date, end: date) -> list[Invoice]:
    return db.query(Invoice).filter(Invoice.status.notin_(finance.NOT_SENT), Invoice.invoice_date >= start,
                                    Invoice.invoice_date <= end).order_by(Invoice.invoice_date, Invoice.id).all()


def _purchases(db: Session, start: date, end: date) -> list[PurchaseInvoice]:
    return db.query(PurchaseInvoice).filter(PurchaseInvoice.invoice_date >= start, PurchaseInvoice.invoice_date <= end) \
        .order_by(PurchaseInvoice.invoice_date, PurchaseInvoice.id).all()


def sale_vat(inv: Invoice) -> dict[float, tuple[float, float]]:
    """{tarief: (grondslag, btw)}, met dezelfde afronding per tarief als op de factuur."""
    if not inv.lines:  # oude facturen zonder regels
        pct = inv.vat_rate if inv.vat_rate is not None else round(inv.vat_amount / inv.amount_excl * 100) if inv.amount_excl else 0
        return {float(pct): (inv.amount_excl, inv.vat_amount)}
    per: dict[float, float] = defaultdict(float)
    for l in inv.lines:
        per[float(l["btw_pct"])] += l["bedrag"]
    return {r: (round(b, 2), round(b * r / 100, 2)) for r, b in per.items()}


def vat_report(db: Session, start: date, end: date) -> dict:
    """Btw-overzicht volgens het factuurstelsel, ingedeeld in de rubrieken van de Nederlandse aangifte."""
    r = {k: [0.0, 0.0] for k in ("1a", "1b", "1e", "2a", "4a", "4b")}
    voorbelasting, attention = 0.0, []
    for inv in _sales(db, start, end):
        for pct, (base, vat) in sale_vat(inv).items():
            box = {21.0: "1a", 9.0: "1b"}.get(pct, "1e")
            r[box][0] += base
            r[box][1] += vat
            if pct == 0 and base and not inv.vat_reverse:
                attention.append(f"{inv.number}: 0% btw zonder 'btw verlegd'. Vrijgestelde omzet hoort niet in rubriek 1e; controleer dit.")
    for p in _purchases(db, start, end):
        if p.vat_type == "normaal":
            voorbelasting += p.vat_amount if p.vat_deductible else 0
            continue
        box = {"verlegd": "2a", "eu": "4b", "buiten_eu": "4a"}[p.vat_type]
        vat = round(sum(l["bedrag"] * l["btw_pct"] / 100 for l in p.lines), 2)
        r[box][0] += p.amount_excl
        r[box][1] += vat
        voorbelasting += vat if p.vat_deductible else 0
    names = {"1a": "Leveringen/diensten belast met hoog tarief", "1b": "Leveringen/diensten belast met laag tarief",
             "1e": "Leveringen/diensten belast met 0% of niet bij u belast (o.a. verlegd)",
             "2a": "Leveringen/diensten waarbij de btw naar u is verlegd",
             "4a": "Leveringen/diensten uit landen buiten de EU", "4b": "Leveringen/diensten uit landen binnen de EU"}
    due = round(sum(v[1] for v in r.values()), 2)
    total = round(due - voorbelasting, 2)
    return {"van": start, "tot": end, "rubrieken": [{"rubriek": k, "naam": names[k], "grondslag": round(v[0], 2), "btw": round(v[1], 2)}
                                                    for k, v in r.items()],
            "verschuldigd": due, "voorbelasting": round(voorbelasting, 2), "totaal": total, "aandacht": attention,
            "toelichting": "Factuurstelsel: op factuurdatum. Overzicht ter voorbereiding; u of uw boekhouder dient de aangifte zelf in. "
                           "In de aangifte vult u hele euro's in en mag u in uw voordeel afronden."}


def profit_loss(db: Session, start: date, end: date) -> dict:
    cats = categories(db)
    costs, other, months = defaultdict(float), defaultdict(float), defaultdict(lambda: [0.0, 0.0])
    revenue = 0.0
    for inv in _sales(db, start, end):
        revenue += inv.amount_excl
        months[f"{inv.invoice_date:%Y-%m}"][0] += inv.amount_excl

    def book(code: str, cost: float, d: date) -> None:  # cost: positief = kosten, negatief = opbrengst
        kind = cats.get(code, {}).get("soort", "kosten")
        if kind == "balans":
            return
        if kind == "kosten":
            costs[code] += cost
            months[f"{d:%Y-%m}"][1] += cost
        else:
            other[code] -= cost
            months[f"{d:%Y-%m}"][0] -= cost
    for p in _purchases(db, start, end):
        for l in p.lines:
            vat = l["btw"] if p.vat_type == "normaal" else l["bedrag"] * l["btw_pct"] / 100
            book(l["categorie"], l["bedrag"] + (0 if p.vat_deductible else vat), p.invoice_date)  # niet-aftrekbare btw is een kostenpost
    for tx in db.query(BankTransaction).filter(BankTransaction.date >= start, BankTransaction.date <= end,
                                               BankTransaction.status != "nieuw").all():
        for a in tx.allocations or []:
            if a["soort"] == "categorie":
                book(a["code"], -a["bedrag"], tx.date)
    m, d = [], start.replace(day=1)
    while d <= end:
        o, k = months[f"{d:%Y-%m}"]
        m.append({"maand": f"{d:%Y-%m}", "omzet": round(o, 2), "kosten": round(k, 2), "winst": round(o - k, 2)})
        d = (d + timedelta(days=32)).replace(day=1)
    total_other, total_costs = sum(other.values()), sum(costs.values())
    open_tx = db.query(BankTransaction).filter(BankTransaction.date >= start, BankTransaction.date <= end, BankTransaction.status == "nieuw").count()

    def rows(x):
        return [{"code": c, "naam": cats.get(c, {"naam": c})["naam"], "bedrag": round(v, 2)} for c, v in sorted(x.items(), key=lambda i: -i[1])]
    return {"van": start, "tot": end, "omzet": round(revenue, 2), "overige_opbrengsten": rows(other), "kosten": rows(costs),
            "totaal_opbrengsten": round(revenue + total_other, 2), "totaal_kosten": round(total_costs, 2),
            "winst": round(revenue + total_other - total_costs, 2), "maanden": m, "onverwerkte_banktransacties": open_tx,
            "toelichting": "Bedragen exclusief btw, op factuurdatum. Afschrijvingen, voorraden en belasting over de winst boekt uw boekhouder."}


def open_items(db: Session, kind: str) -> dict:
    """Openstaande posten per relatie, verdeeld naar ouderdom."""
    t = today()
    if kind == "debiteuren":
        finance.refresh_status(db)
        names = {c.id: c.name for c in db.query(Customer)}
        rows = [(i.customer_id, i.number, i) for i in db.query(Invoice).filter(Invoice.status.notin_(("betaald",) + finance.NOT_SENT))]
    else:
        refresh_purchases(db)
        names = {s.id: s.name for s in db.query(Supplier)}
        rows = [(p.supplier_id, p.invoice_number, p) for p in db.query(PurchaseInvoice).filter(PurchaseInvoice.status != "betaald")]
    out: dict[int, dict] = {}
    for rid, number, x in rows:
        o, late = round(x.amount_incl - x.paid_amount, 2), (t - x.due_date).days
        r = out.setdefault(rid, {"id": rid, "naam": names[rid], "totaal": 0, "niet_vervallen": 0, "d30": 0, "d60": 0, "d60plus": 0, "facturen": []})
        bucket = "niet_vervallen" if late <= 0 else "d30" if late <= 30 else "d60" if late <= 60 else "d60plus"
        r[bucket] = round(r[bucket] + o, 2)
        r["totaal"] = round(r["totaal"] + o, 2)
        r["facturen"].append({"id": x.id, "nummer": number, "datum": x.invoice_date, "vervaldatum": x.due_date, "open": o, "dagen_te_laat": max(late, 0)})
    res = sorted(out.values(), key=lambda r: -r["totaal"])
    return {"per": t, "relaties": res, "totaal": round(sum(r["totaal"] for r in res), 2),
            "vervallen": round(sum(r["d30"] + r["d60"] + r["d60plus"] for r in res), 2)}


def summary(db: Session) -> dict:
    t = today()
    q = date(t.year, 3 * ((t.month - 1) // 3) + 1, 1)
    pl, vat = profit_loss(db, date(t.year, 1, 1), t), vat_report(db, q, t)
    deb, cred = open_items(db, "debiteuren"), open_items(db, "crediteuren")
    return {"jaar": t.year, "omzet": pl["totaal_opbrengsten"], "kosten": pl["totaal_kosten"], "winst": pl["winst"], "maanden": pl["maanden"],
            "btw_kwartaal": vat["totaal"], "kwartaal": (t.month - 1) // 3 + 1, "debiteuren_open": deb["totaal"], "debiteuren_vervallen": deb["vervallen"],
            "crediteuren_open": cred["totaal"], "crediteuren_vervallen": cred["vervallen"],
            "bank_te_verwerken": db.query(BankTransaction).filter_by(status="nieuw").count()}


# ------------------------------------------------------------------ export
REPORTS = {"winst-verlies": "Winst en verlies", "btw": "Btw-overzicht", "debiteuren": "Debiteuren", "crediteuren": "Crediteuren",
           "verkoop": "Verkoopfacturen", "inkoop": "Inkoopfacturen", "bank": "Banktransacties"}


def report_rows(db: Session, name: str, start: date, end: date) -> tuple[list[list], set[int], str]:
    """(tabel met koprij, 1-gebaseerde bedragkolommen, toelichting)"""
    if name == "winst-verlies":
        p = profit_loss(db, start, end)
        rows = [["Post", "Bedrag"], ["Omzet (verkoopfacturen)", p["omzet"]]] + [[r["naam"], r["bedrag"]] for r in p["overige_opbrengsten"]]
        rows += [["Totaal opbrengsten", p["totaal_opbrengsten"]]] + [[r["naam"], r["bedrag"]] for r in p["kosten"]]
        return rows + [["Totaal kosten", p["totaal_kosten"]], ["Resultaat", p["winst"]]], {2}, p["toelichting"]
    if name == "btw":
        v = vat_report(db, start, end)
        rows = [["Rubriek", "Omschrijving", "Grondslag", "Btw"]] + [[r["rubriek"], r["naam"], r["grondslag"], r["btw"]] for r in v["rubrieken"]]
        rows += [["5a", "Verschuldigde btw", "", v["verschuldigd"]], ["5b", "Voorbelasting", "", v["voorbelasting"]],
                 ["", "Te betalen" if v["totaal"] >= 0 else "Terug te vragen", "", v["totaal"]]]
        return rows, {3, 4}, " ".join([v["toelichting"], *v["aandacht"]])
    if name in ("debiteuren", "crediteuren"):
        o = open_items(db, name)
        rows = [["Relatie", "Factuur", "Datum", "Vervaldatum", "Dagen te laat", "Open"]]
        rows += [[r["naam"], f["nummer"], f["datum"], f["vervaldatum"], f["dagen_te_laat"], f["open"]] for r in o["relaties"] for f in r["facturen"]]
        return rows + [["Totaal", "", "", "", "", o["totaal"]]], {6}, f"Stand per {o['per']:%d-%m-%Y}."
    if name == "bank":
        txs = db.query(BankTransaction).filter(BankTransaction.date >= start, BankTransaction.date <= end).order_by(BankTransaction.date, BankTransaction.id)
        return [["Datum", "Naam", "Omschrijving", "Status", "Bedrag"]] + [[t.date, t.counterparty, t.description[:120], t.status, t.amount] for t in txs], {5}, ""
    if name == "verkoop":
        names = {c.id: c.name for c in db.query(Customer)}
        data = [[i.invoice_date, i.number, names[i.customer_id], i.status, i.amount_excl, i.vat_amount, i.amount_incl] for i in _sales(db, start, end)]
    elif name == "inkoop":
        names = {s.id: s.name for s in db.query(Supplier)}
        data = [[p.invoice_date, f"{p.number} / {p.invoice_number}", names[p.supplier_id], p.status, p.amount_excl, p.vat_amount, p.amount_incl]
                for p in _purchases(db, start, end)]
    else:
        raise BookError("Onbekend rapport")
    rows = [["Datum", "Nummer", "Relatie", "Status", "Excl. btw", "Btw", "Incl. btw"], *data]
    return rows + [["Totaal", "", "", ""] + [round(sum(r[i] for r in data), 2) for i in (4, 5, 6)]], {5, 6, 7}, ""


def export(db: Session, name: str, start: date, end: date, fmt: str, actor: str) -> Path:
    if name not in REPORTS:
        raise BookError("Onbekend rapport")
    rows, money, note = report_rows(db, name, start, end)
    out = settings.documents_dir / "rapportages" / f"{name}-{start}-{end}.{'xlsx' if fmt == 'xlsx' else 'pdf'}"
    if fmt == "xlsx":
        # Tekst uit bank of factuur die met = + - @ begint mag in Excel geen formule worden
        safe = [[("'" + c if isinstance(c, str) and c[:1] in "=+-@" and c else c) for c in r] for r in rows]
        excel({REPORTS[name]: safe}, out, {REPORTS[name]: money})
    else:
        _pdf(db, REPORTS[name], start, end, rows, money, note, out)
    log(db, actor, "rapport_geexporteerd", details={"rapport": name, "van": str(start), "tot": str(end), "soort": fmt})
    return out


def _pdf(db: Session, title: str, start: date, end: date, rows: list[list], money: set[int], note: str, out: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    co, ss, brand = company_info(db), getSampleStyleSheet(), colors.HexColor("#" + BRAND)
    ss["Heading1"].textColor = brand
    small = ss["Normal"].clone("small", fontName="Tekst", fontSize=8, leading=10)
    wide = len(rows[0]) > 4
    width = (25.7 if wide else 17) * cm

    def esc(v) -> str:
        return str(v).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    def cell(v, i):
        if isinstance(v, date):
            return f"{v:%d-%m-%Y}"
        return eur(v) if i + 1 in money and v != "" else Paragraph(esc(v), small)
    n = len(rows[0])
    mw = 2.9 * cm
    longest = [max(min(len(str(r[i])), 25) for r in rows) + 5 for i in range(n)]  # +5: celmarge, anders breken korte kolommen af
    rest = width - mw * len(money)
    tot = sum(longest[i] for i in range(n) if i + 1 not in money)
    widths = [mw if i + 1 in money else rest * longest[i] / tot for i in range(n)]
    tbl = Table([rows[0]] + [[cell(v, i) for i, v in enumerate(r)] for r in rows[1:]], colWidths=widths, repeatRows=1)
    bold = [i for i, r in enumerate(rows) if str(r[0]).startswith(("Totaal", "Resultaat")) or (len(r) > 1 and r[1] in ("Te betalen", "Terug te vragen"))]
    tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), brand), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                             ("FONTSIZE", (0, 0), (-1, -1), 8), ("LINEBELOW", (0, 1), (-1, -1), 0.3, colors.HexColor("#c9d3dd")),
                             ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]
                            + [("ALIGN", (i - 1, 0), (i - 1, -1), "RIGHT") for i in money]
                            + [x for b in bold for x in (("BACKGROUND", (0, b), (-1, b), colors.HexColor("#eaf2f8")), ("FONTNAME", (0, b), (-1, b), "Helvetica-Bold"))]))
    els = [Image(str(LOGO_PATH), width=5 * cm, height=5 * cm * 142 / 360, hAlign="LEFT")] if LOGO_PATH.exists() else []
    els += [Paragraph(esc(title), ss["Heading1"]), Paragraph(f"{esc(co['naam'])} · {start:%d-%m-%Y} t/m {end:%d-%m-%Y}", ss["Normal"]), Spacer(1, 10), tbl]
    if note:
        els += [Spacer(1, 10), Paragraph(esc(note), small)]
    SimpleDocTemplate(str(out), pagesize=landscape(A4) if wide else A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.5 * cm,
                      title=title, author=co["naam"]).build(els)


# ------------------------------------------------------------------ uren uit Clean Tijdregistratie
def fetch_hours(db: Session, start: date, end: date) -> list[dict]:
    url, key = get_setting(db, "tijdregistratie")["url"], get_secret(db, "tijdregistratie_key")
    if not url or not key:
        raise BookError("Stel eerst het adres en de API-sleutel van Clean Tijdregistratie in")
    try:
        r = httpx.get(f"{url}/api/v1/hours", params={"start": str(start), "end": str(end)}, headers={"X-API-Key": key}, timeout=30)
    except httpx.HTTPError:
        raise BookError("Clean Tijdregistratie is niet bereikbaar op het ingestelde adres")
    if r.status_code in (401, 403):
        raise BookError("De API-sleutel van Clean Tijdregistratie is ongeldig of mist het recht 'registraties:lezen'")
    if r.status_code != 200:
        raise BookError(f"Clean Tijdregistratie gaf een fout ({r.status_code})")
    return r.json()["regels"]


def import_hours(db: Session, start: date, end: date, mapping: dict | None, actor: str) -> dict:
    """Neemt goedgekeurde uren over. Onbekende namen worden teruggegeven zodat de gebruiker ze zelf koppelt."""
    cfg = get_setting(db, "tijdregistratie")
    if mapping:
        for k in ("medewerkers", "objecten"):
            cfg[k] = {**cfg.get(k, {}), **{str(a): int(b) for a, b in (mapping.get(k) or {}).items() if b}}
        put_setting(db, "tijdregistratie", cfg)
    emps = {e.name.strip().lower(): e.id for e in db.query(Employee)}
    locs = {(l.customer.name.strip().lower(), l.name.strip().lower()): l.id for l in db.query(Location) if l.customer}
    valid_e, valid_l = set(emps.values()), {i for (i,) in db.query(Location.id)}
    res = {"nieuw": 0, "bijgewerkt": 0, "ongewijzigd": 0, "dubbel": 0, "onbekende_medewerkers": set(), "onbekende_objecten": set()}
    for r in fetch_hours(db, start, end):
        obj = f"{r['klant']} - {r['object']}"
        e = cfg["medewerkers"].get(r["medewerker"]) or emps.get(r["medewerker"].strip().lower())
        l = cfg["objecten"].get(obj) or locs.get(((r["klant"] or "").strip().lower(), (r["object"] or "").strip().lower()))
        if e not in valid_e:
            res["onbekende_medewerkers"].add(r["medewerker"])
        if l not in valid_l:
            res["onbekende_objecten"].add(obj)
        if e not in valid_e or l not in valid_l:
            continue
        d, ext, hours = date.fromisoformat(str(r["datum"])[:10]), f"tijdregistratie:{r['id']}", round(float(r["uren"]), 2)
        t = db.query(TimeEntry).filter_by(external_id=ext).first()
        if t:
            changed = (t.employee_id, t.location_id, t.date, t.hours) != (e, l, d, hours)
            t.employee_id, t.location_id, t.date, t.hours = e, l, d, hours
            res["bijgewerkt" if changed else "ongewijzigd"] += 1
        elif db.query(TimeEntry).filter(TimeEntry.employee_id == e, TimeEntry.location_id == l, TimeEntry.date == d,
                                        TimeEntry.external_id.is_(None), TimeEntry.status != "afgekeurd").first():
            res["dubbel"] += 1  # al met de hand ingevoerd: niet dubbel factureren
        else:
            db.add(TimeEntry(employee_id=e, location_id=l, date=d, hours=hours, status="goedgekeurd", external_id=ext,
                             note="Uit Clean Tijdregistratie"))
            res["nieuw"] += 1
    db.commit()
    log(db, actor, "uren_geimporteerd", details={k: v for k, v in res.items() if isinstance(v, int)})
    return {k: sorted(v) if isinstance(v, set) else v for k, v in res.items()}
