"""Facturatie: facturen maken (handmatig, uit gewerkte uren of uit een geaccepteerde offerte), PDF met logo
en versturen via het goedkeuringscentrum. Een factuur gaat nooit de deur uit zonder akkoord van de directeur."""
import re
from datetime import date, timedelta

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from ..config import COMPANY, LOGO_PATH
from ..core import get_setting, log, today
from ..models import Approval, Customer, Invoice, Location, Quote, QuoteRequest
from . import admin, documents
from .documents import BRAND, eur

MONTHS = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober",
          "november", "december"]
REQUIRED_COMPANY_FIELDS = {"kvk": "KvK-nummer", "btw_nummer": "btw-identificatienummer", "iban": "IBAN"}


class InvoiceError(ValueError):
    pass


# ------------------------------------------------------------------ nummering & bedragen
def next_number(db: Session, year: int | None = None) -> str:
    """Doorlopende nummering per jaar (fiscaal verplicht: uniek en opeenvolgend)."""
    y = year or today().year
    nums = [int(m.group(1)) for (n,) in db.query(Invoice.number).filter(Invoice.number.like(f"F{y}-%")).all()
            if (m := re.fullmatch(rf"F{y}-(\d+)", n))]
    return f"F{y}-{(max(nums) if nums else 0) + 1:04d}"


def clean_lines(lines: list[dict], default_vat: float) -> list[dict]:
    out = []
    for ln in lines:
        desc = str(ln.get("omschrijving", "")).strip()[:300]
        qty = float(ln.get("aantal") or 0)
        price = float(ln.get("prijs") or 0)
        if not desc or qty == 0:
            continue
        vat = float(ln.get("btw_pct", default_vat) if ln.get("btw_pct") is not None else default_vat)
        if vat not in (0, 9, 21):
            raise InvoiceError(f"Ongeldig btw-tarief {vat:g}% (toegestaan: 0, 9 of 21)")
        out.append({"omschrijving": desc, "aantal": round(qty, 2), "eenheid": str(ln.get("eenheid") or "")[:20],
                    "prijs": round(price, 2), "btw_pct": vat, "bedrag": round(qty * price, 2)})
    if not out:
        raise InvoiceError("Een factuur heeft minimaal één regel met omschrijving en aantal nodig")
    return out


def reverse_lines(lines: list[dict], vat_reverse: bool | None) -> list[dict]:
    return [{**l, "btw_pct": 0.0} for l in lines] if vat_reverse else lines


def totals(lines: list[dict]) -> tuple[float, float, float, dict]:
    excl = round(sum(l["bedrag"] for l in lines), 2)
    per_rate: dict[float, float] = {}
    for l in lines:
        per_rate[l["btw_pct"]] = per_rate.get(l["btw_pct"], 0) + l["bedrag"]
    vat_by_rate = {r: round(b * r / 100, 2) for r, b in per_rate.items()}
    vat = round(sum(vat_by_rate.values()), 2)
    return excl, vat, round(excl + vat, 2), {r: {"grondslag": round(per_rate[r], 2), "btw": v} for r, v in vat_by_rate.items()}


# ------------------------------------------------------------------ klanten
def create_customer(db: Session, data: dict, actor: str) -> Customer:
    name = (data.get("name") or "").strip()
    if not name:
        raise InvoiceError("Naam van de nieuwe klant is verplicht")
    c = Customer(name=name[:200], type=data.get("type") or "zakelijk", contact_name=data.get("contact_name") or None,
                 email=(data.get("email") or "").strip() or None, phone=data.get("phone") or None,
                 address=data.get("address") or None, postal_code=data.get("postal_code") or None,
                 city=data.get("city") or None, status="actief")
    db.add(c)
    db.commit()
    log(db, actor, "klant_aangemaakt", "customer", c.id, {"naam": c.name})
    return c


# ------------------------------------------------------------------ aanmaken
def create_invoice(db: Session, customer: Customer, lines: list[dict], actor: str, *, location_id: int | None = None,
                   period: str = "", invoice_date: date | None = None, notes: str = "", reference: str = "",
                   quote_id: int | None = None, email_to: str | None = None, vat_reverse: bool | None = None) -> Invoice:
    vat_default = get_setting(db, "btw")["toegepast_op_schoonmaak"]
    vat_reverse = bool(customer.vat_reverse) if vat_reverse is None else vat_reverse
    lines = reverse_lines(clean_lines(lines, vat_default), vat_reverse)
    excl, vat, incl, _ = totals(lines)
    d = invoice_date or today()
    term = get_setting(db, "debiteuren")["betalingstermijn_dagen"]
    rates = {l["btw_pct"] for l in lines}
    inv = Invoice(number=next_number(db, d.year), customer_id=customer.id, location_id=location_id,
                  period=period or f"{d:%Y-%m}", invoice_date=d, due_date=d + timedelta(days=term),
                  amount_excl=excl, vat_amount=vat, amount_incl=incl, paid_amount=0, status="concept",
                  lines=lines, vat_rate=rates.pop() if len(rates) == 1 else None, notes=notes[:2000] or None,
                  reference=reference[:200] or None, quote_id=quote_id, email_to=email_to or customer.email,
                  vat_reverse=vat_reverse)
    db.add(inv)
    db.commit()
    generate_pdf(db, inv, actor)
    log(db, actor, "factuur_concept_gemaakt", "invoice", inv.id, {"nummer": inv.number, "totaal_incl": inv.amount_incl})
    return inv


def update_invoice(db: Session, inv: Invoice, data: dict, actor: str) -> Invoice:
    if inv.status != "concept":
        raise InvoiceError("Alleen conceptfacturen kunnen worden gewijzigd. Maak voor een verstuurde factuur een creditfactuur.")
    if data.get("vat_reverse") is not None and bool(data["vat_reverse"]) != bool(inv.vat_reverse):
        if data.get("lines") is None:
            raise InvoiceError("Stuur de factuurregels mee als u 'btw verlegd' wijzigt")
        inv.vat_reverse = bool(data["vat_reverse"])
    if "lines" in data and data["lines"] is not None:
        inv.lines = reverse_lines(clean_lines(data["lines"], get_setting(db, "btw")["toegepast_op_schoonmaak"]), inv.vat_reverse)
        inv.amount_excl, inv.vat_amount, inv.amount_incl, _ = totals(inv.lines)
        rates = {l["btw_pct"] for l in inv.lines}
        inv.vat_rate = rates.pop() if len(rates) == 1 else None
    for k in ("notes", "reference", "email_to", "period"):
        if data.get(k) is not None:
            setattr(inv, k, str(data[k]).strip() or None)
    if data.get("invoice_date"):
        d = date.fromisoformat(str(data["invoice_date"]))
        inv.invoice_date = d
        inv.due_date = d + timedelta(days=get_setting(db, "debiteuren")["betalingstermijn_dagen"])
    db.commit()
    generate_pdf(db, inv, actor)
    log(db, actor, "factuur_concept_gewijzigd", "invoice", inv.id)
    return inv


def credit_invoice(db: Session, inv: Invoice, actor: str) -> Invoice:
    """Creditfactuur (negatieve regels) voor een al verstuurde factuur; facturen worden nooit verwijderd."""
    if inv.status in ("concept", "wacht_op_goedkeuring"):
        raise InvoiceError("Een conceptfactuur hoeft niet gecrediteerd te worden; pas hem aan of laat hem staan.")
    cust = db.get(Customer, inv.customer_id)
    lines = [{**l, "aantal": -l["aantal"]} for l in (inv.lines or [
        {"omschrijving": f"Factuur {inv.number}", "aantal": 1, "eenheid": "", "prijs": inv.amount_excl,
         "btw_pct": inv.vat_rate or 21}])]
    return create_invoice(db, cust, lines, actor, location_id=inv.location_id, period=inv.period,
                          vat_reverse=bool(inv.vat_reverse), notes=f"Creditfactuur voor factuur {inv.number}", reference=inv.number)


def month_label(year: int, month: int) -> str:
    return f"{MONTHS[month - 1]} {year}"


def invoices_from_hours(db: Session, year: int, month: int, actor: str) -> dict:
    """Conceptfacturen per klant uit goedgekeurde uren (max. contracturen; meerwerk alleen ter beoordeling)."""
    start, end = admin.month_range(year, month)
    period = f"{year}-{month:02d}"
    per_customer: dict[int, list] = {}
    skipped = []
    for row in admin.billable(db, start, end):
        if row["factureerbaar"] <= 0:
            continue
        loc = db.get(Location, row["location_id"])
        per_customer.setdefault(loc.customer_id, []).append((loc, row))
    made = []
    for cid, rows in per_customer.items():
        exists = db.query(Invoice).filter_by(customer_id=cid, period=period).first()
        cust = db.get(Customer, cid)
        if exists:
            skipped.append({"klant": cust.name, "reden": f"Er bestaat al factuur {exists.number} voor {period}"})
            continue
        lines = [{"omschrijving": f"Schoonmaakwerkzaamheden {loc.name}, {month_label(year, month)}",
                  "aantal": row["factureerbaar"], "eenheid": "uur", "prijs": row["uurtarief"]} for loc, row in rows]
        extra = [f"{loc.name}: {row['meerwerk_ter_beoordeling']:g} uur meerwerk boven contract (niet gefactureerd, ter beoordeling)"
                 for loc, row in rows if row["meerwerk_ter_beoordeling"] > 0]
        inv = create_invoice(db, cust, lines, actor, location_id=rows[0][0].id if len(rows) == 1 else None,
                             period=period, notes="\n".join(extra))
        made.append({**inv.to_dict(), "customer": cust.name, "meerwerk": extra})
    return {"periode": period, "aangemaakt": made, "overgeslagen": skipped}


# ------------------------------------------------------------------ offerte geaccepteerd
VISIT_PATTERNS = {1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5],
                  7: [0, 1, 2, 3, 4, 5, 6]}


def accept_quote(db: Session, q: Quote, actor: str, create_customer_flag: bool = True, make_invoice: bool = True,
                 customer_data: dict | None = None, start_date: date | None = None) -> dict:
    if q.status not in ("verzonden", "geaccepteerd", "concept", "goedgekeurd"):
        raise InvoiceError(f"Offerte met status '{q.status}' kan niet geaccepteerd worden")
    req = db.get(QuoteRequest, q.request_id) if q.request_id else None
    cust = db.get(Customer, q.customer_id) if q.customer_id else None
    created_customer = created_location = None
    if not cust and create_customer_flag:
        cd = {"name": (req.company or req.sender_name) if req else q.title, "contact_name": req.sender_name if req else None,
              "email": req.sender_email if req else None, "address": req.address if req else None,
              "city": req.city if req else None, **{k: v for k, v in (customer_data or {}).items() if v}}
        cust = create_customer(db, cd, actor)
        created_customer = cust
        q.customer_id = cust.id
        if req:
            req.customer_id = cust.id
    if cust and create_customer_flag and not db.query(Location).filter_by(customer_id=cust.id).count():
        calc = q.calculation or {}
        visits = int(calc.get("bezoeken_per_week") or (req.visits_per_week if req else 0) or 5)
        lat = lng = None
        if cust.address and cust.city:
            from ..routers.ops import geocode
            lat, lng = geocode(f"{cust.address}, {cust.city}")
        loc = Location(customer_id=cust.id, name=f"{cust.name} {cust.city or ''}".strip(), address=cust.address or "",
                       postal_code=cust.postal_code, city=cust.city or "", lat=lat, lng=lng,
                       building_type=calc.get("gebouwtype") or (req.building_type if req else "kantoor"),
                       surface_m2=float(calc.get("oppervlakte_m2") or (req.surface_m2 if req else 0) or 0),
                       visit_days=VISIT_PATTERNS.get(min(max(visits, 1), 7)), contract_hours_per_week=q.hours_per_week,
                       hourly_rate=q.hourly_rate, contract_start=start_date or today(), active=True)
        db.add(loc)
        db.commit()
        created_location = loc
        log(db, actor, "locatie_aangemaakt", "location", loc.id, {"uit_offerte": q.number})
    q.status = "geaccepteerd"
    db.commit()
    log(db, actor, "offerte_geaccepteerd", "quote", q.id, {"klant_aangemaakt": bool(created_customer)})
    inv = None
    if make_invoice:
        if not cust:
            raise InvoiceError("Er is geen klant gekoppeld; kies 'nieuwe klant aanmaken' om te kunnen factureren")
        d = start_date or today()
        lines = [{"omschrijving": f"{l['omschrijving']} ({month_label(d.year, d.month)})", "aantal": 1,
                  "eenheid": "maand", "prijs": l["bedrag_maand"], "btw_pct": q.vat_rate} for l in q.lines
                 if l.get("bedrag_maand")]
        inv = create_invoice(db, cust, lines, actor, location_id=created_location.id if created_location else None,
                             period=f"{d:%Y-%m}", quote_id=q.id, reference=q.number,
                             notes=f"Op basis van offerte {q.number}. Eerste termijn; daarna maandelijks uit gewerkte uren.")
    return {"quote": q.to_dict(), "customer": cust.to_dict() if cust else None,
            "klant_nieuw": bool(created_customer), "location": created_location.to_dict() if created_location else None,
            "invoice": inv.to_dict() if inv else None}


# ------------------------------------------------------------------ PDF
def company_info(db: Session) -> dict:
    return {**COMPANY, **{k: v for k, v in get_setting(db, "bedrijf").items() if v not in (None, "")}}


def missing_company_fields(db: Session) -> list[str]:
    b = get_setting(db, "bedrijf")
    return [label for k, label in REQUIRED_COMPANY_FIELDS.items() if not (b.get(k) or "").strip()]


def generate_pdf(db: Session, inv: Invoice, actor: str = "debiteuren") -> Invoice:
    cust = db.get(Customer, inv.customer_id)
    out = documents.doc_path("facturen", f"{inv.number}.pdf")
    invoice_pdf(inv, cust, company_info(db), out)
    inv.pdf_path = str(out)
    db.commit()
    from ..models import Document
    if not db.query(Document).filter_by(entity="invoice", entity_id=inv.id).first():
        documents.register(db, out, out.name, "factuur", actor, "invoice", inv.id, ["directeur", "administratie"])
    else:
        d = db.query(Document).filter_by(entity="invoice", entity_id=inv.id).first()
        d.size = out.stat().st_size
        db.commit()
    return inv


def _esc(s: str) -> str:
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def invoice_pdf(inv: Invoice, cust: Customer, co: dict, out) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    ss = getSampleStyleSheet()
    brand = colors.HexColor("#" + BRAND)
    ss["Heading1"].textColor = brand
    small = ss["Normal"].clone("small", fontSize=8, leading=10)
    els = []
    logo = Image(str(LOGO_PATH), width=6 * cm, height=6 * cm * 142 / 360) if LOGO_PATH.exists() else Paragraph("", small)
    sender = "<br/>".join(_esc(x) for x in [co["naam"], co["adres"], f"{co['postcode']} {co['plaats']}", co["website"],
                                             co.get("email_facturen", ""), co.get("telefoon", "")] if x)
    fiscal = "<br/>".join(x for x in [f"KvK: {_esc(co['kvk'])}" if co.get("kvk") else "",
                                      f"Btw-id: {_esc(co['btw_nummer'])}" if co.get("btw_nummer") else "",
                                      f"IBAN: {_esc(co['iban'])}" if co.get("iban") else "",
                                      f"BIC: {_esc(co['bic'])}" if co.get("bic") else ""] if x)
    head = Table([[logo, Paragraph(sender + ("<br/>" + fiscal if fiscal else ""), small)]], colWidths=[10 * cm, 7 * cm])
    head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    els += [head, Spacer(1, 16)]
    addr = "<br/>".join(_esc(x) for x in [cust.name, f"t.a.v. {cust.contact_name}" if cust.contact_name else "",
                                           cust.address or "", f"{cust.postal_code or ''} {cust.city or ''}".strip(),
                                           f"Btw-id: {cust.vat_number}" if cust.vat_number else ""] if x)
    els.append(Paragraph(addr, ss["Normal"]))
    els.append(Spacer(1, 10))
    title = "Creditfactuur" if inv.amount_incl < 0 else "Factuur"
    els.append(Paragraph(f"{title} {inv.number}", ss["Heading1"]))
    meta = [["Factuurdatum", f"{inv.invoice_date:%d-%m-%Y}", "Vervaldatum", f"{inv.due_date:%d-%m-%Y}"],
            ["Periode", inv.period or "", "Uw referentie", inv.reference or ""]]
    mt = Table(meta, colWidths=[3 * cm, 5 * cm, 3.2 * cm, 5.8 * cm])
    mt.setStyle(TableStyle([("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"), ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                            ("FONTSIZE", (0, 0), (-1, -1), 9)]))
    els += [mt, Spacer(1, 12)]
    data = [["Omschrijving", "Aantal", "Prijs", "Btw", "Bedrag"]]
    lines = inv.lines or [{"omschrijving": f"Schoonmaakdiensten {inv.period}", "aantal": 1, "eenheid": "",
                           "prijs": inv.amount_excl, "btw_pct": inv.vat_rate or 21, "bedrag": inv.amount_excl}]
    for l in lines:
        data.append([Paragraph(_esc(l["omschrijving"]), ss["Normal"]), f"{l['aantal']:g} {l.get('eenheid', '')}".strip(),
                     eur(l["prijs"]), "verlegd" if inv.vat_reverse else f"{l['btw_pct']:g}%", eur(l["bedrag"])])
    _, _, _, by_rate = totals(lines)
    n = len(data)
    data.append(["", "", "", "Subtotaal", eur(inv.amount_excl)])
    for r, v in sorted(by_rate.items()):
        data.append(["", "", "", "Btw verlegd" if inv.vat_reverse else f"Btw {r:g}%", eur(v["btw"])])
    data.append(["", "", "", "Totaal", eur(inv.amount_incl)])
    tbl = Table(data, colWidths=[7.6 * cm, 2.4 * cm, 2.4 * cm, 2.2 * cm, 2.4 * cm])
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), brand), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, n - 1), 0.4, colors.HexColor("#c9d3dd")),
        ("FONTNAME", (3, -1), (-1, -1), "Helvetica-Bold"), ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LINEABOVE", (3, -1), (-1, -1), 0.8, brand),
    ]))
    els += [tbl, Spacer(1, 14)]
    if inv.vat_reverse:
        els.append(Paragraph(f"<b>Btw verlegd</b> naar {_esc(cust.vat_number or '')}", ss["Normal"]))
    elif 0 in by_rate and by_rate[0]["grondslag"]:
        els.append(Paragraph("Btw 0%: vrijgesteld of verlegd volgens afspraak; zie toelichting.", small))
    if inv.notes:
        els.append(Paragraph(_esc(inv.notes).replace("\n", "<br/>"), ss["Normal"]))
        els.append(Spacer(1, 8))
    if inv.amount_incl > 0:
        pay = (f"Gelieve {eur(inv.amount_incl)} vóór {inv.due_date:%d-%m-%Y} over te maken"
               + (f" op {_esc(co['iban'])} t.n.v. {_esc(co['naam'])}" if co.get("iban") else "")
               + f" onder vermelding van <b>{inv.number}</b>.")
        els.append(Paragraph(pay, ss["Normal"]))
    if co.get("factuur_voettekst"):
        els += [Spacer(1, 6), Paragraph(_esc(co["factuur_voettekst"]), small)]
    els += [Spacer(1, 6), Paragraph("Op al onze diensten zijn onze algemene voorwaarden van toepassing.", small)]
    SimpleDocTemplate(str(out), pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.5 * cm,
                      title=f"{title} {inv.number}", author=co["naam"]).build(els)


# ------------------------------------------------------------------ versturen (via goedkeuring)
def request_send(db: Session, inv: Invoice, actor: str, to: str | None = None, message: str | None = None) -> Approval:
    if inv.status != "concept":
        raise InvoiceError(f"Factuur {inv.number} heeft status '{inv.status}' en kan niet (opnieuw) worden aangeboden")
    missing = missing_company_fields(db)
    if missing:
        raise InvoiceError("Vul eerst de verplichte factuurgegevens in bij Instellingen > Bedrijfsgegevens: " + ", ".join(missing))
    cust = db.get(Customer, inv.customer_id)
    if inv.vat_reverse and not (cust.vat_number or "").strip():
        raise InvoiceError(f"Bij 'btw verlegd' is het btw-nummer van {cust.name} verplicht op de factuur. Vul dit in bij Klanten.")
    to = (to or inv.email_to or cust.email or "").strip()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", to):
        raise InvoiceError("Geen geldig e-mailadres voor deze factuur")
    generate_pdf(db, inv, actor)
    body = message or (f"Beste {cust.contact_name or 'heer/mevrouw'},\n\nIn de bijlage vindt u factuur {inv.number} "
                       f"van {eur(inv.amount_incl)} (incl. btw) met vervaldatum {inv.due_date:%d-%m-%Y}.\n\n"
                       f"Met vriendelijke groet,\n{COMPANY['directeur']}\n{COMPANY['naam']}")
    a = Approval(action_type="invoice_send", requested_by="debiteuren", title=f"Factuur {inv.number} versturen naar {to}",
                 summary=f"{cust.name}: {eur(inv.amount_incl)} incl. btw, vervalt {inv.due_date:%d-%m-%Y}",
                 payload={"invoice_id": inv.id, "to": to, "subject": f"Factuur {inv.number} {COMPANY['naam']}",
                          "body": body, "attachments": [inv.pdf_path]})
    inv.status = "wacht_op_goedkeuring"
    inv.email_to = to
    db.add(a)
    db.commit()
    log(db, actor, "factuur_ter_goedkeuring", "invoice", inv.id, {"aan": to})
    return a
