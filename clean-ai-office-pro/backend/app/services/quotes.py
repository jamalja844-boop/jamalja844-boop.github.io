"""AI Offertemedewerker: analyse van aanvragen, urenberekening, offertes, btw-controle en opvolging."""
import re
from datetime import date, timedelta

from sqlalchemy.orm import Session

from ..core import get_setting, log, notify, today
from ..models import Customer, Quote, QuoteRequest
from . import documents

BUILDING_WORDS = {
    "school": ["school", "basisschool", "klaslokaal", "onderwijs", "kinderopvang"],
    "zorg": ["zorg", "praktijk", "tandarts", "huisarts", "kliniek", "fysio", "verpleeg"],
    "horeca": ["restaurant", "café", "cafe", "hotel", "horeca", "kantine"],
    "bouw": ["oplevering", "bouwschoonmaak", "nieuwbouw", "verbouwing", "bouw"],
    "woning": ["woning", "appartement", "huis", "particulier"],
    "kantoor": ["kantoor", "bedrijfspand", "werkplek", "vergaderruimte", "office"],
}
EXTRA_WORDS = {
    "glasbewassing": ["glas", "ramen", "glazenwas"],
    "vloeronderhoud": ["vloer", "stripp", "boenen", "tapijt"],
    "sanitair_intensief": ["sanitair", "toilet", "douche"],
    "dieptereiniging": ["dieptereiniging", "grote schoonmaak", "voorjaarsschoonmaak"],
}
NUM_WORDS = {"een": 1, "één": 1, "twee": 2, "drie": 3, "vier": 4, "vijf": 5, "zes": 6, "zeven": 7, "dagelijks": 5}


def analyse_text(text: str) -> dict:
    low = text.lower()
    m2 = None
    m = re.search(r"(\d[\d.\s]*[\d])\s*(m2|m²|vierkante meter|vierkante meters)", low) or \
        re.search(r"(\d+)\s*(m2|m²)", low)
    if m:
        m2 = float(re.sub(r"[.\s]", "", m.group(1)))
    visits = None
    m = re.search(r"(\d|een|één|twee|drie|vier|vijf|zes|zeven)\s*(x|keer|maal)\s*(per|in de|p/)?\s*week", low)
    if m:
        visits = int(NUM_WORDS.get(m.group(1), m.group(1)) if not m.group(1).isdigit() else m.group(1))
    elif "dagelijks" in low or "elke werkdag" in low or "iedere werkdag" in low:
        visits = 5
    elif "wekelijks" in low:
        visits = 1
    btype = "overig"
    for t, words in BUILDING_WORDS.items():
        if any(w in low for w in words):
            btype = t
            break
    extras = [k for k, words in EXTRA_WORDS.items() if any(w in low for w in words)]
    glass = None
    m = re.search(r"(\d+)\s*(m2|m²)\s*(glas|ramen)", low)
    if m:
        glass = float(m.group(1))
    missing = [n for n, v in (("oppervlakte", m2), ("frequentie", visits)) if v is None]
    return {"surface_m2": m2, "visits_per_week": visits, "building_type": btype, "extras": extras,
            "glass_m2": glass, "missing": missing}


def calculate(db: Session, surface_m2: float, building_type: str, visits_per_week: int, extras: list[str] | None = None,
              glass_m2: float | None = None, weekend: bool = False) -> dict:
    rates = get_setting(db, "tarieven")
    norms = get_setting(db, "productiviteit_m2_per_uur")
    vat = get_setting(db, "btw")
    extras = extras or []
    norm = norms.get(building_type, norms.get("overig", 150))
    factor = 1.0 + (0.15 if "sanitair_intensief" in extras else 0) + (0.10 if "vloeronderhoud" in extras else 0)
    hours_visit = max(round(surface_m2 / norm * factor * 4) / 4, rates["minimum_uren_per_bezoek"])
    hours_week = round(hours_visit * visits_per_week, 2)
    rate = rates["uurtarief_per_type"].get(building_type, rates["uurtarief_standaard"])
    if weekend:
        rate = round(rate * (1 + rates["toeslag_weekend_pct"] / 100), 2)
    month_factor = 52 / 12
    lines = [{"omschrijving": f"Periodieke schoonmaak {building_type}, {visits_per_week}x per week, "
                              f"{hours_visit:g} uur per bezoek",
              "aantal": round(hours_week * month_factor, 2), "eenheid": "uur/mnd", "prijs": rate,
              "bedrag_maand": round(hours_week * month_factor * rate, 2)}]
    if rates.get("materiaal_opslag_pct"):
        mat = round(lines[0]["bedrag_maand"] * rates["materiaal_opslag_pct"] / 100, 2)
        lines.append({"omschrijving": "Schoonmaakmiddelen en materialen", "aantal": 1, "eenheid": "mnd",
                      "prijs": mat, "bedrag_maand": mat})
    if "glasbewassing" in extras:
        g = glass_m2 or round(surface_m2 * 0.15)
        per_beurt = round(g * rates["glasbewassing_per_m2"], 2)
        lines.append({"omschrijving": f"Glasbewassing binnen/buiten ca. {g:g} m², 1x per kwartaal",
                      "aantal": round(1 / 3, 2), "eenheid": "beurt/mnd", "prijs": per_beurt,
                      "bedrag_maand": round(per_beurt / 3, 2)})
    if "dieptereiniging" in extras:
        dh = max(round(surface_m2 / norm * 2.5), 2)
        lines.append({"omschrijving": f"Eenmalige dieptereiniging (ca. {dh} uur), verdeeld over 12 maanden",
                      "aantal": round(dh / 12, 2), "eenheid": "uur/mnd", "prijs": rate,
                      "bedrag_maand": round(dh * rate / 12, 2)})
    subtotal = round(sum(l["bedrag_maand"] for l in lines), 2)
    vat_rate = vat["toegepast_op_schoonmaak"]
    vat_amount = round(subtotal * vat_rate / 100, 2)
    return {"gebouwtype": building_type, "oppervlakte_m2": surface_m2, "norm_m2_per_uur": norm, "factor": factor,
            "bezoeken_per_week": visits_per_week, "uren_per_bezoek": hours_visit, "uren_per_week": hours_week,
            "uurtarief": rate, "lines": lines, "subtotaal_maand": subtotal, "btw_pct": vat_rate,
            "btw_maand": vat_amount, "totaal_maand": round(subtotal + vat_amount, 2),
            "omzet_jaar_excl": round(subtotal * 12, 2)}


def next_number(db: Session) -> str:
    y = today().year
    n = db.query(Quote).filter(Quote.number.like(f"OF{y}-%")).count() + 1
    return f"OF{y}-{n:04d}"


def create_quote(db: Session, req: QuoteRequest, calc: dict, actor: str = "offerte") -> Quote:
    cfg = get_setting(db, "offertes")
    q = Quote(number=next_number(db), request_id=req.id, customer_id=req.customer_id,
              title=f"Schoonmaakonderhoud {req.company or req.sender_name or 'locatie'}"[:300],
              calculation={k: v for k, v in calc.items() if k != "lines"}, lines=calc["lines"],
              hours_per_week=calc["uren_per_week"], hourly_rate=calc["uurtarief"],
              subtotal_month=calc["subtotaal_maand"], vat_rate=calc["btw_pct"], vat_month=calc["btw_maand"],
              total_month=calc["totaal_maand"], valid_until=today() + timedelta(days=cfg["geldigheid_dagen"]),
              status="concept")
    db.add(q)
    db.commit()
    generate_documents(db, q, actor)
    log(db, actor, "offerte_gemaakt", "quote", q.id, {"nummer": q.number, "totaal_maand": q.total_month})
    return q


def generate_documents(db: Session, q: Quote, actor: str = "offerte") -> Quote:
    req = db.get(QuoteRequest, q.request_id) if q.request_id else None
    cust = db.get(Customer, q.customer_id) if q.customer_id else None
    name = (cust.name if cust else None) or (req.company if req else None) or (req.sender_name if req else "Klant")
    contact = (cust.contact_name if cust else None) or (req.sender_name if req else None)
    address = (f"{cust.address or ''}\n{cust.postal_code or ''} {cust.city or ''}" if cust else
               f"{(req.address or '') if req else ''}\n{(req.city or '') if req else ''}").strip()
    base = documents.doc_path("offertes", q.number)
    docx = documents.quote_docx(q, name, contact, address, base.with_suffix(".docx"))
    pdf = documents.quote_pdf(q, name, contact, address, base.with_suffix(".pdf"))
    q.docx_path, q.pdf_path = str(docx), str(pdf)
    db.commit()
    for p in (docx, pdf):
        documents.register(db, p, p.name, "offerte", actor, "quote", q.id, ["directeur", "administratie"])
    return q


def check_vat(db: Session) -> dict:
    vat = get_setting(db, "btw")
    checked = date.fromisoformat(vat["laatst_gecontroleerd"])
    age = (today() - checked).days
    status = "ok" if age <= 180 else "controle_nodig"
    msg = (f"Toegepast tarief schoonmaakdiensten: {vat['toegepast_op_schoonmaak']}%. Laatst gecontroleerd "
           f"{checked:%d-%m-%Y} ({age} dagen geleden).")
    if status != "ok":
        msg += " Controleer de actuele tarieven bij de Belastingdienst of uw accountant en werk de datum bij in Instellingen."
    return {"status": status, "bericht": msg, "bron": vat["bron"], "opmerking": vat["opmerking"], **vat}


def follow_ups(db: Session) -> list[dict]:
    out = []
    t = today()
    for q in db.query(Quote).filter(Quote.status == "verzonden").all():
        if q.valid_until and q.valid_until < t:
            q.status = "verlopen"
            out.append({"quote_id": q.id, "number": q.number, "actie": "verlopen"})
        elif q.follow_up_date and q.follow_up_date <= t:
            out.append({"quote_id": q.id, "number": q.number, "actie": "opvolgen",
                        "tekst": f"Offerte {q.number} opvolgen (verzonden, nog geen reactie)"})
    db.commit()
    for o in out:
        if o["actie"] == "opvolgen":
            notify(db, o["tekst"], level="info", link="/offertes", agent_key="offerte")
    return out
