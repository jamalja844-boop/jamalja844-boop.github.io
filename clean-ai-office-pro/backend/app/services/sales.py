"""AI Salesmedewerker: CRM, prospects, aanbestedingen, acquisitievoorstellen, toestemming en ontdubbeling.

Er wordt nooit zelfstandig reclame verstuurd. Een voorstel wordt alleen klaargezet in het
Goedkeuringscentrum, en alleen als de toestemmingsstatus dat toelaat.
"""
import csv
import io
import re
from datetime import date

import httpx
from sqlalchemy.orm import Session

from .. import llm
from ..core import log
from ..models import Approval, Customer, Prospect, Tender

FREE_MAIL = {"gmail.com", "hotmail.com", "outlook.com", "live.nl", "ziggo.nl", "kpnmail.nl", "icloud.com", "yahoo.com"}
GENERIC_LOCAL = {"info", "contact", "receptie", "administratie", "facilitair", "office", "inkoop", "algemeen"}
RELEVANT_SECTORS = {"kantoor": 3, "zorg": 3, "onderwijs": 3, "school": 3, "overheid": 2, "horeca": 2,
                    "retail": 2, "vastgoed": 3, "bouw": 2, "kinderopvang": 3, "sport": 2}
TENDER_WORDS = ["schoonmaak", "schoonmaakonderhoud", "glasbewassing", "reiniging", "facilitaire dienstverlening",
                "cleaning", "hygiëne"]


def dedupe_key(company: str, website: str | None = None, email: str | None = None) -> str:
    if website:
        d = re.sub(r"^https?://(www\.)?", "", website.lower()).split("/")[0]
        if d:
            return "d:" + d
    if email and "@" in email and email.split("@")[1].lower() not in FREE_MAIL:
        return "d:" + email.split("@")[1].lower()
    name = re.sub(r"\b(b\.?v\.?|n\.?v\.?|vof|v\.o\.f\.|holding|groep)\b", "", company.lower())
    return "n:" + re.sub(r"[^a-z0-9]", "", name)


def is_existing_customer(db: Session, key: str, company: str) -> bool:
    for c in db.query(Customer).all():
        if dedupe_key(c.name, None, c.email) == key or dedupe_key(c.name) == dedupe_key(company):
            return True
    return False


def add_prospect(db: Session, data: dict, actor: str = "sales") -> tuple[Prospect | None, str]:
    key = dedupe_key(data["company"], data.get("website"), data.get("contact_email"))
    if db.query(Prospect).filter_by(dedupe_key=key).first():
        return None, "dubbel: bestaat al in CRM"
    if is_existing_customer(db, key, data["company"]):
        return None, "dubbel: is al klant"
    score = RELEVANT_SECTORS.get((data.get("sector") or "").lower(), 1)
    p = Prospect(company=data["company"], sector=data.get("sector"), city=data.get("city"), website=data.get("website"),
                 contact_name=data.get("contact_name"), contact_email=data.get("contact_email"),
                 source=data.get("source", "handmatig"), consent_status=data.get("consent_status", "geen"),
                 value_estimate=float(data.get("value_estimate") or 0), notes=data.get("notes", ""),
                 next_action="Kwalificeren" if score >= 2 else "Beoordelen relevantie", dedupe_key=key)
    db.add(p)
    db.commit()
    log(db, actor, "prospect_toegevoegd", "prospect", p.id, {"bedrijf": p.company})
    return p, "toegevoegd"


def import_csv(db: Session, text: str) -> dict:
    added, skipped = 0, []
    for row in csv.DictReader(io.StringIO(text)):
        row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        company = row.get("bedrijf") or row.get("company") or row.get("naam")
        if not company:
            continue
        p, msg = add_prospect(db, {"company": company, "sector": row.get("sector"), "city": row.get("plaats") or row.get("city"),
                                   "website": row.get("website"), "contact_name": row.get("contactpersoon"),
                                   "contact_email": row.get("email"), "source": "csv-import",
                                   "consent_status": row.get("toestemming") or "geen"})
        if p:
            added += 1
        else:
            skipped.append({"bedrijf": company, "reden": msg})
    return {"toegevoegd": added, "overgeslagen": skipped}


def outreach_allowed(p: Prospect) -> tuple[bool, str]:
    """Conservatieve controle (Telecommunicatiewet art. 11.7 / AVG). Laat bij twijfel juridisch toetsen."""
    if p.consent_status == "afgemeld":
        return False, "Afgemeld: nooit meer benaderen."
    if not p.contact_email:
        return False, "Geen e-mailadres bekend."
    local, _, domain = p.contact_email.lower().partition("@")
    if p.consent_status == "gegeven":
        return True, "Toestemming gegeven."
    if domain in FREE_MAIL:
        return False, "Persoonlijk e-mailadres zonder toestemming: niet toegestaan."
    if local in GENERIC_LOCAL:
        return True, "Algemeen zakelijk adres; neem altijd een afmeldmogelijkheid op."
    return False, "Persoonsgebonden zakelijk adres zonder toestemming: eerst toestemming vragen (bv. telefonisch)."


def proposal_text(db: Session, p: Prospect) -> str:
    sector = p.sector or "uw organisatie"
    base = (f"Beste {p.contact_name or 'heer/mevrouw'},\n\n"
            f"Clean Schoonmaakbedrijf uit Zeist verzorgt het schoonmaakonderhoud voor organisaties in de sector {sector}"
            f"{' in en rond ' + p.city if p.city else ''}. Wij werken met vaste schoonmakers, digitale kwaliteitscontroles "
            "en een vaste contactpersoon.\n\nGraag maken wij vrijblijvend een afspraak voor een korte rondgang en een offerte "
            "op maat.\n\nMet vriendelijke groet,\nJamal Aarab\nClean Schoonmaakbedrijf B.V. · www.cleanschoonmaakbedrijf.nl\n\n"
            "Wilt u geen berichten meer van ons ontvangen? Antwoord met 'afmelden'.")
    ai = llm.try_complete(db, "sales", "Je schrijft korte, persoonlijke, niet-opdringerige B2B-acquisitiemails voor een "
                          "schoonmaakbedrijf. Altijd met afmeldmogelijkheid. Geen kortingen beloven.",
                          f"Bedrijf: {p.company}, sector: {p.sector}, plaats: {p.city}, notities: {p.notes[:300]}\n"
                          f"Basisversie:\n{base}", purpose="acquisitievoorstel")
    return ai or base


def request_outreach(db: Session, prospect_id: int) -> tuple[Approval | None, str]:
    p = db.get(Prospect, prospect_id)
    ok, reason = outreach_allowed(p)
    if not ok:
        return None, reason
    pending = db.query(Approval).filter(Approval.action_type == "email_send", Approval.status == "in_afwachting").all()
    if any(a.payload.get("prospect_id") == p.id for a in pending):
        return None, "Er staat al een voorstel klaar voor deze prospect (dubbele benadering voorkomen)."
    if p.last_contact and (date.today() - p.last_contact).days < 30:
        return None, f"Laatste contact was op {p.last_contact:%d-%m-%Y}; minimaal 30 dagen tussen benaderingen."
    body = proposal_text(db, p)
    a = Approval(action_type="email_send", requested_by="sales", title=f"Acquisitievoorstel aan {p.company}",
                 summary=f"Aan {p.contact_email}. {reason}",
                 payload={"to": p.contact_email, "subject": "Schoonmaakonderhoud voor " + p.company, "body": body,
                          "prospect_id": p.id, "kind": "acquisitie"})
    db.add(a)
    p.stage = "voorstel" if p.stage in ("lead", "gekwalificeerd") else p.stage
    db.commit()
    return a, reason


def score_tender(title: str, description: str = "") -> int:
    low = f"{title} {description}".lower()
    return min(sum(3 for w in TENDER_WORDS if w in low) + (2 if "utrecht" in low or "zeist" in low else 0), 10)


def fetch_tender_feed(db: Session, url: str) -> dict:
    """Leest een RSS/Atom-feed met aanbestedingen (bv. een zoekprofiel-feed van TenderNed of een andere bron)."""
    import xml.etree.ElementTree as ET
    r = httpx.get(url, timeout=20, follow_redirects=True)
    r.raise_for_status()
    root = ET.fromstring(r.content)
    items = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
    added = 0
    for it in items:
        title = (it.findtext("title") or it.findtext("{http://www.w3.org/2005/Atom}title") or "").strip()
        link = it.findtext("link") or ""
        if not link:
            el = it.find("{http://www.w3.org/2005/Atom}link")
            link = el.get("href") if el is not None else ""
        desc = it.findtext("description") or it.findtext("{http://www.w3.org/2005/Atom}summary") or ""
        score = score_tender(title, desc)
        if score < 3 or db.query(Tender).filter_by(url=link).first():
            continue
        db.add(Tender(title=title[:300], url=link[:400], source=url[:100], relevance=score, notes=desc[:1000]))
        added += 1
    db.commit()
    return {"gelezen": len(items), "relevant_toegevoegd": added}
