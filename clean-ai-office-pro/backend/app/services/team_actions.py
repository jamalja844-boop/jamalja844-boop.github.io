"""Werk dat het AI-team zelfstandig uitvoert.

Elke actie bestaat uit maximaal vier stappen, elk door een vaste rol:
  voorbereiden (uitvoerder) -> controleren (ANDERE medewerker) -> herstellen (uitvoerder) -> aanbieden (Goedkeuringscentrum)
Een actie maakt alleen concepten en goedkeuringsverzoeken. Versturen, vaststellen en publiceren gebeurt uitsluitend in
approvals.decide, na akkoord van de directeur.
"""
import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Callable

from sqlalchemy.orm import Session

from ..core import local_now, today
from ..models import (Approval, Checklist, Complaint, ContentPost, Customer, Employee, Invoice, Location,
                      QualityCheck, Quote, QuoteRequest, ServiceTicket, Shift)
from . import admin, finance, hr, invoicing, marketing, planning, quality, quotes, service
from .documents import eur


class VraagDirecteur(Exception):
    """Het team kan niet verder zonder informatie of een besluit van een mens."""


@dataclass
class Actie:
    titel: str
    agent: str
    controleur: str
    voorbereiden: Callable            # (db, params) -> resultaat (dict met minimaal 'tekst')
    controleren: Callable = None      # (db, resultaat) -> lijst met problemen
    herstellen: Callable = None       # (db, resultaat, problemen) -> resultaat
    aanbieden: Callable = None        # (db, resultaat) -> lijst met goedkeuring-id's


def _pending(db: Session, action_type: str) -> list[Approval]:
    return db.query(Approval).filter_by(status="in_afwachting", action_type=action_type).all()


def _approval(db: Session, **kw) -> int:
    a = Approval(**kw)
    db.add(a)
    db.commit()
    return a.id


# ------------------------------------------------------------------ klantenservice (e-mail en WhatsApp)
def _antwoord(db: Session, p: dict) -> dict:
    t = db.get(ServiceTicket, p["ticket_id"])
    if not t:
        raise VraagDirecteur(f"Klantmelding #{p['ticket_id']} bestaat niet meer.")
    if t.status in ("beantwoord", "gesloten"):
        return {"tekst": f"Melding #{t.id} is al {t.status}; geen antwoord nodig.", "klaar": True}
    if not t.draft_reply:
        t.draft_reply = service.draft_reply(db, t, db.get(Customer, t.customer_id) if t.customer_id else None)
        db.commit()
    vervolg = {"klacht": "klacht_opvolgen", "spoed": "spoed_bezetting", "facturatie": "factuurvraag"}.get(t.category)
    door = [{"action": vervolg, "params": {"ticket_id": t.id}}] if vervolg else []
    cust = db.get(Customer, t.customer_id) if t.customer_id else None
    if t.category == "offerteaanvraag" and not (t.from_email or (cust and cust.email)):
        door = [{"action": "offerte", "params": {"tekst": f"{t.subject}\n{t.body}"}}]  # via WhatsApp: e-mailadres nog navragen
    return {"tekst": t.draft_reply, "ticket_id": t.id, "aan": t.from_email or t.from_phone, "categorie": t.category, "vervolg": door}


def _antwoord_check(db: Session, r: dict) -> list[str]:
    txt, t = r["tekst"], db.get(ServiceTicket, r["ticket_id"])
    out = []
    if "(Intern:" in txt:
        out.append("Interne notitie staat nog in het antwoord")
    if txt.lstrip().startswith("["):
        out.append("Technische vertaalmelding staat nog in het antwoord")
    if re.search(r"€|\beuro\b|korting|vergoed", txt, re.I):
        out.append("Antwoord bevat een toezegging over geld")
    if len(txt.strip()) < 40:
        out.append("Antwoord is te kort")
    if not (t.from_email or t.from_phone):
        out.append("Geen e-mailadres of telefoonnummer van de klant bekend")
    if t.security_flags:
        out.append("Bericht bevat verdachte instructies: " + "; ".join(t.security_flags))
    return out


def _antwoord_herstel(db: Session, r: dict, _: list[str]) -> dict:
    txt = re.sub(r"\n*\(Intern:.*?\)\s*$", "", r["tekst"], flags=re.S)
    txt = re.sub(r"^\s*\[[^\]]*\]\s*", "", txt).strip()
    db.get(ServiceTicket, r["ticket_id"]).draft_reply = txt
    db.commit()
    return {**r, "tekst": txt}


def antwoord_aanbieden(db: Session, r: dict) -> list[int]:
    t = db.get(ServiceTicket, r["ticket_id"])
    if t.status == "wacht_op_goedkeuring":
        return [a.id for k in ("email_send", "whatsapp_send") for a in _pending(db, k) if a.payload.get("ticket_id") == t.id]
    t.status = "wacht_op_goedkeuring"
    if t.source == "whatsapp":
        # De klant begon zelf het gesprek; dit is een antwoord in dezelfde chat.
        return [_approval(db, action_type="whatsapp_send", requested_by="klantenservice",
                          title=f"WhatsApp-antwoord aan {t.from_name or t.from_phone}", summary=r["tekst"][:1500],
                          payload={"messages": [{"phone": t.from_phone, "name": t.from_name, "text": r["tekst"], "consent": True}],
                                   "ticket_id": t.id, "kind": "klantenservice"})]
    return [_approval(db, action_type="email_send", requested_by="klantenservice",
                      title=f"Antwoord op '{t.subject[:80]}' aan {t.from_email}", summary=r["tekst"][:1500],
                      payload={"to": t.from_email, "subject": f"Re: {t.subject}", "body": r["tekst"],
                               "ticket_id": t.id, "kind": "klantenservice"})]


# ------------------------------------------------------------------ kwaliteit
def _klacht(db: Session, p: dict) -> dict:
    c = db.query(Complaint).filter_by(ticket_id=p["ticket_id"]).first()
    if not c:
        raise VraagDirecteur("Bij deze melding is geen klacht geregistreerd.")
    if not c.location_id:
        raise VraagDirecteur("Onbekend om welke locatie de klacht gaat. Koppel de klacht aan een klant en locatie bij Kwaliteit.")
    loc = db.get(Location, c.location_id)
    qc = db.query(QualityCheck).filter(QualityCheck.location_id == loc.id, QualityCheck.status == "gepland",
                                       QualityCheck.date >= today()).first() or quality.plan_recheck(db, c.id)
    if not db.query(Checklist).filter_by(location_id=loc.id).first():
        quality.make_checklist(db, loc.id)
    terug = next((x for x in quality.recurring_problems(db) if x["location_id"] == loc.id and x["categorie"] == c.category), None)
    return {"tekst": f"Hercontrole {loc.name} gepland op {qc.date:%d-%m-%Y}; checklist staat klaar."
                     + (f" Let op: dit is een terugkerend probleem ({terug['aantal']}x). {terug['advies']}" if terug else ""),
            "controle_id": qc.id, "datum": qc.date.isoformat()}


def _klacht_check(db: Session, r: dict) -> list[str]:
    d = date.fromisoformat(r["datum"])
    return ["Hercontrole valt later dan 7 dagen"] if (d - today()).days > 7 else []


# ------------------------------------------------------------------ planning
def _spoed(db: Session, p: dict) -> dict:
    t = db.get(ServiceTicket, p["ticket_id"])
    loc = db.query(Location).filter_by(customer_id=t.customer_id, active=True).first() if t.customer_id else None
    start = local_now() + timedelta(minutes=30)
    st, en = start.time().replace(second=0, microsecond=0), (start + timedelta(hours=2)).time().replace(second=0, microsecond=0)
    if en <= st:
        raise VraagDirecteur("Spoedmelding valt rond middernacht: bel zelf een medewerker of de klant.")
    if loc:
        namen = [c["name"] for c in planning.rank_candidates(db, loc, today(), st, en)[:3]]
    else:
        namen = [e.name for e in db.query(Employee).filter_by(active=True).all()
                 if planning.is_available(db, e, today(), st, en) and not planning.is_absent(db, e.id, today())][:3]
    if not namen:
        raise VraagDirecteur(f"Spoed bij {loc.name if loc else t.from_name or t.from_email}: niemand is tussen {st:%H:%M} en "
                             f"{en:%H:%M} volgens het rooster beschikbaar. Bel zelf een medewerker.")
    return {"tekst": f"Beschikbaar vandaag {st:%H:%M}-{en:%H:%M}" + (f" voor {loc.name}" if loc else "") + ": " + ", ".join(namen)
                     + ". Bel de eerste kandidaat; er is nog niets ingepland.", "kandidaten": namen}


def _week(db: Session, p: dict) -> dict:
    start = date.fromisoformat(p["start"]) if p.get("start") else planning.week_start(today()) + timedelta(days=7)
    end = start + timedelta(days=6)
    made = planning.generate(db, start, 7, actor="planner")
    shifts = db.query(Shift).filter(Shift.date >= start, Shift.date <= end, Shift.status != "geannuleerd").all()
    leeg = [s for s in shifts if s.employee_id is None]
    return {"tekst": f"Rooster {start:%d-%m} t/m {end:%d-%m}: {len(shifts)} diensten ({made['created']} nieuw), "
                     f"{len(leeg)} zonder medewerker.", "start": start.isoformat(), "end": end.isoformat(),
            "vervolg": [{"action": "vervanging", "params": {"start": start.isoformat()}}] if leeg else []}


def _blokkades(db: Session, r: dict) -> list[dict]:
    return [i for i in planning.conflicts(db, date.fromisoformat(r["start"]), date.fromisoformat(r["end"]))
            if i["type"] in ("dubbele_afspraak", "afwezig")]


def _week_herstel(db: Session, r: dict, _: list[str]) -> dict:
    n = 0
    for i in _blokkades(db, r):
        s = db.get(Shift, i["shift_id"])
        if s.status != "concept":
            continue  # definitieve diensten nooit zelfstandig wijzigen
        cands = planning.rank_candidates(db, db.get(Location, s.location_id), s.date, s.start_time, s.end_time, exclude_shift=s.id)
        s.employee_id = cands[0]["employee_id"] if cands else None
        db.commit()
        n += 1
    return {**r, "tekst": r["tekst"] + (f" {n} conflict(en) in het concept opgelost." if n else "")}


def _week_aanbieden(db: Session, r: dict) -> list[int]:
    start, end = date.fromisoformat(r["start"]), date.fromisoformat(r["end"])
    ids = {s.id for s in db.query(Shift).filter(Shift.date >= start, Shift.date <= end, Shift.status == "concept").all()}
    for a in _pending(db, "roster_change"):
        if ids and ids <= set(a.payload.get("finalize_shift_ids") or []):
            return [a.id]
    a = planning.request_finalize(db, start, end)
    return [a.id] if a else []


def _vervanging(db: Session, p: dict) -> dict:
    start = max(date.fromisoformat(p["start"]), today()) if p.get("start") else today()
    bezet = {c["shift_id"] for a in _pending(db, "roster_change") for c in a.payload.get("changes") or []}
    rows = db.query(Shift).filter(Shift.date >= start, Shift.date <= start + timedelta(days=6), Shift.employee_id.is_(None),
                                  Shift.status != "geannuleerd").order_by(Shift.date, Shift.start_time).all()
    changes, open_, extra = [], [], {}
    for s in rows:
        if s.id in bezet:
            continue
        loc, uren = db.get(Location, s.location_id), planning.shift_hours(s)
        pick = None
        for c in planning.rank_candidates(db, loc, s.date, s.start_time, s.end_time):
            week = (c["employee_id"], planning.week_start(s.date))
            # voorkom dubbel voorstel op dezelfde dag en overschrijding van de contracturen door eerdere voorstellen
            if (c["employee_id"], s.date) in extra or c["week_hours"] + extra.get(week, 0) + uren > c["contract_hours"]:
                continue
            pick = c
            extra[week] = extra.get(week, 0) + uren
            extra[(c["employee_id"], s.date)] = True
            break
        if pick:
            changes.append({"shift_id": s.id, "location": loc.name, "date": s.date.isoformat(),
                            "time": f"{s.start_time:%H:%M}-{s.end_time:%H:%M}", "to_employee_id": pick["employee_id"],
                            "to_name": pick["name"]})
        else:
            open_.append(f"{loc.name} {s.date:%d-%m} {s.start_time:%H:%M}")
    if open_ and not changes:
        raise VraagDirecteur(f"Voor {len(open_)} dienst(en) is niemand beschikbaar binnen rooster en contracturen: "
                             + "; ".join(open_[:8]) + ". Regel extra uren, een oproepkracht of verzet de dienst.")
    return {"tekst": f"{len(changes)} voorstel(len) voor bezetting" + (f"; niemand beschikbaar voor: {'; '.join(open_[:8])}" if open_ else "")
                     + "." if rows else "Alle diensten zijn bezet.", "changes": changes, "klaar": not changes}


def _vervanging_check(db: Session, r: dict) -> list[str]:
    out = []
    for c in r["changes"]:
        s, e = db.get(Shift, c["shift_id"]), db.get(Employee, c["to_employee_id"])
        ok, reden, _ = planning.fits(db, e, db.get(Location, s.location_id), s.date, s.start_time, s.end_time, s.id)
        if not ok:
            out.append(f"{e.name} op {s.date:%d-%m}: {reden}")
    return out


def _vervanging_aanbieden(db: Session, r: dict) -> list[int]:
    ch = r["changes"]
    for c in ch:
        db.get(Shift, c["shift_id"]).proposed_employee_id = c["to_employee_id"]
    return [_approval(db, action_type="roster_change", requested_by="planner", title=f"Bezetting voor {len(ch)} open dienst(en)",
                      summary="\n".join(f"{c['date']} {c['time']} {c['location']} → {c['to_name']}" for c in ch),
                      payload={"changes": ch})]


# ------------------------------------------------------------------ HR en administratie
def _uren_opvragen(db: Session, p: dict) -> dict:
    t = today()
    start = date.fromisoformat(p["start"]) if p.get("start") else t - timedelta(days=7)
    al = {m.get("employee_id") for a in _pending(db, "whatsapp_send") if a.payload.get("kind") == "uren" for m in a.payload["messages"]}
    per: dict[int, list[str]] = {}
    for m in hr.missing_timesheets(db, start, t - timedelta(days=1)):
        per.setdefault(m["employee_id"], []).append(m["date"])
    msgs, bellen = [], []
    for eid, dagen in per.items():
        e = db.get(Employee, eid)
        if eid in al:
            continue
        if not (e.phone and e.whatsapp_consent):
            bellen.append(e.name)
            continue
        lijst = ", ".join(f"{date.fromisoformat(x):%d-%m}" for x in sorted(set(dagen)))
        msgs.append({"employee_id": eid, "name": e.name, "phone": e.phone, "consent": True,
                     "text": f"Hoi {e.name.split()[0]}, we missen je uren van {lijst}. Wil je ze vandaag invullen? "
                             "Groet, Clean Schoonmaakbedrijf"})
    return {"tekst": f"{len(msgs)} medewerker(s) krijgen een verzoek om uren in te vullen."
                     + (f" Zelf bellen (geen WhatsApp-toestemming): {', '.join(bellen)}." if bellen else "")
                     if msgs or bellen else "Alle uren zijn ingevuld of al opgevraagd.", "messages": msgs, "klaar": not msgs}


def _uren_opvragen_check(db: Session, r: dict) -> list[str]:
    return [f"{m['name']} heeft geen toestemming voor WhatsApp" for m in r["messages"]
            if not db.get(Employee, m["employee_id"]).whatsapp_consent]


def _uren_opvragen_aanbieden(db: Session, r: dict) -> list[int]:
    return [_approval(db, action_type="whatsapp_send", requested_by="hr", title=f"Uren opvragen bij {len(r['messages'])} medewerker(s)",
                      summary="\n".join(m["name"] for m in r["messages"]), payload={"messages": r["messages"], "kind": "uren"})]


def _uren(db: Session, p: dict) -> dict:
    start, end = admin.month_range(p["jaar"], p["maand"])
    end = min(end, today() - timedelta(days=1))
    if end < start:
        raise VraagDirecteur("Deze maand heeft nog geen gewerkte dagen om te controleren.")
    c = admin.check_timesheets(db, start, end, approve=False)
    goed = _goed_te_keuren(db, start, end)
    ontbreekt = sum(d["soort"] == "niet_ingediend" for d in c["afwijkingen"])
    return {"tekst": f"Uren {start:%d-%m} t/m {end:%d-%m}: {c['totaal_gewerkt']:g} gewerkt, {c['totaal_gepland']:g} gepland. "
                     f"{goed} regel(s) kloppen met de planning, {len(c['afwijkingen'])} afwijking(en) blijven open"
                     f"{f', waarvan {ontbreekt} niet ingeleverd' if ontbreekt else ''}.",
            "start": start.isoformat(), "end": end.isoformat(), "goed": goed, "afwijkingen": c["afwijkingen"][:50],
            "klaar": not goed, "vervolg": [{"action": "uren_opvragen", "params": {"start": start.isoformat()}}] if ontbreekt else []}


def _goed_te_keuren(db: Session, start: date, end: date) -> int:
    from ..models import TimeEntry
    afw = {(d["employee_id"], d["location_id"], d["date"]) for d in admin.check_timesheets(db, start, end, approve=False)["afwijkingen"]}
    return sum((t.employee_id, t.location_id, t.date.isoformat()) not in afw for t in db.query(TimeEntry).filter(
        TimeEntry.date >= start, TimeEntry.date <= end, TimeEntry.status == "ingediend").all())


def _uren_check(db: Session, r: dict) -> list[str]:
    n = _goed_te_keuren(db, date.fromisoformat(r["start"]), date.fromisoformat(r["end"]))
    return [] if n == r["goed"] else [f"Aantal goed te keuren regels wijkt af ({n} in plaats van {r['goed']})"]


def _uren_aanbieden(db: Session, r: dict) -> list[int]:
    for a in _pending(db, "hours_approve"):
        if a.payload["start"] == r["start"] and a.payload["end"] == r["end"]:
            return [a.id]
    return [_approval(db, action_type="hours_approve", requested_by="administratie",
                      title=f"{r['goed']} urenregels goedkeuren ({r['start'][8:]}-{r['start'][5:7]} t/m {r['end'][8:]}-{r['end'][5:7]})",
                      summary=r["tekst"], payload={"start": r["start"], "end": r["end"]})]


def _facturen(db: Session, p: dict) -> dict:
    ontbreekt = invoicing.missing_company_fields(db)
    if ontbreekt:
        raise VraagDirecteur("Vul eerst bij Instellingen > Bedrijfsgegevens in: " + ", ".join(ontbreekt) + ". Kies daarna Opnieuw.")
    r = invoicing.invoices_from_hours(db, p["jaar"], p["maand"], "facturatie")
    invs = db.query(Invoice).filter_by(period=r["periode"], status="concept").all()
    return {"tekst": f"{len(invs)} conceptfactu(u)r(en) voor {r['periode']}, samen {eur(sum(i.amount_excl for i in invs))} excl. btw; "
                     f"{len(r['overgeslagen'])} klant(en) overgeslagen omdat er al een factuur is.",
            "invoice_ids": [i.id for i in invs], "klaar": not invs}


def _facturen_check(db: Session, r: dict) -> list[str]:
    out = []
    for i in db.query(Invoice).filter(Invoice.id.in_(r["invoice_ids"])).all():
        excl = round(sum(round(l["aantal"] * l["prijs"], 2) for l in i.lines or []), 2)
        btw = round(sum(l["aantal"] * l["prijs"] * l["btw_pct"] / 100 for l in i.lines or []), 2)
        if abs(excl - i.amount_excl) > 0.01 or abs(btw - i.vat_amount) > 0.02 or abs(excl + btw - i.amount_incl) > 0.03:
            out.append(f"{i.number}: totaal of btw klopt niet met de regels")
        if i.amount_incl <= 0:
            out.append(f"{i.number}: bedrag is nul of negatief")
        if not (i.email_to or db.get(Customer, i.customer_id).email):
            out.append(f"{i.number}: e-mailadres van de klant ontbreekt")
        if db.query(Invoice).filter(Invoice.customer_id == i.customer_id, Invoice.period == i.period, Invoice.id != i.id).count():
            out.append(f"{i.number}: er bestaat al een factuur voor deze klant en periode")
    return out


def _facturen_aanbieden(db: Session, r: dict) -> list[int]:
    return [invoicing.request_send(db, i, "facturatie").id
            for i in db.query(Invoice).filter(Invoice.id.in_(r["invoice_ids"]), Invoice.status == "concept").all()]


def _factuurvraag(db: Session, p: dict) -> dict:
    t = db.get(ServiceTicket, p["ticket_id"])
    if not t.customer_id:
        raise VraagDirecteur(f"Factuurvraag van {t.from_email or t.from_phone}: afzender is geen bekende klant. Zoek de klant op.")
    rows = db.query(Invoice).filter_by(customer_id=t.customer_id).order_by(Invoice.invoice_date.desc()).limit(6).all()
    genoemd = set(re.findall(r"F\d{4}-\d{3,5}", f"{t.subject} {t.body}".upper()))
    return {"tekst": f"Facturen {db.get(Customer, t.customer_id).name}:\n" + "\n".join(
        f"{'→ ' if i.number in genoemd else '- '}{i.number}: {eur(i.amount_incl)}, open {eur(i.amount_incl - i.paid_amount)}, "
        f"vervalt {i.due_date:%d-%m-%Y}, {i.status.replace('_', ' ')}" for i in rows) if rows else "Geen facturen voor deze klant."}


# ------------------------------------------------------------------ debiteuren
def _herinneringen(db: Session, p: dict) -> dict:
    due = finance.due_reminders(db)
    return {"tekst": f"{len(due)} herinnering(en) voorbereid, samen {eur(sum(i.amount_incl - i.paid_amount for i, *_ in due))} open:\n"
                     + "\n".join(f"- {i.number} {c.name}: {d} dagen te laat, herinnering {n}" for i, c, n, d in due)
                     if due else "Geen nieuwe herinneringen nodig.", "invoice_ids": [i.id for i, *_ in due], "klaar": not due}


def _met_klacht(db: Session, ids: list[int]) -> list[Invoice]:
    open_ = {c.customer_id for c in db.query(Complaint).filter(Complaint.status != "opgelost").all()}
    return [i for i in db.query(Invoice).filter(Invoice.id.in_(ids)).all() if i.customer_id in open_]


def _herinneringen_check(db: Session, r: dict) -> list[str]:
    out = [f"{i.number}: {db.get(Customer, i.customer_id).name} heeft een open klacht, eerst oplossen"
           for i in _met_klacht(db, r["invoice_ids"])]
    return out + [f"{i.number} is al betaald" for i in db.query(Invoice).filter(Invoice.id.in_(r["invoice_ids"]))
                  if i.paid_amount >= i.amount_incl - 0.01]


def _herinneringen_herstel(db: Session, r: dict, problemen: list[str]) -> dict:
    weg = {i.id for i in _met_klacht(db, r["invoice_ids"])} | {
        i.id for i in db.query(Invoice).filter(Invoice.id.in_(r["invoice_ids"])) if i.paid_amount >= i.amount_incl - 0.01}
    ids = [i for i in r["invoice_ids"] if i not in weg]
    return {**r, "invoice_ids": ids, "klaar": not ids, "tekst": r["tekst"] + "\nNiet aangemaand: " + "; ".join(problemen) + "."}


# ------------------------------------------------------------------ offertes
def _offerte(db: Session, p: dict) -> dict:
    txt = " ".join(x for x in (p.get("tekst"), p.get("aanvulling")) if x)
    a = quotes.analyse_text(txt)
    mail = re.search(r"[\w.+-]+@[\w-]+\.[\w.-]*\w", txt)
    cust = next((c for c in db.query(Customer).all() if c.name.lower() in txt.lower()), None)
    to = mail.group(0) if mail else cust.email if cust else None
    mist = [n for n, v in (("oppervlakte in m²", a["surface_m2"]), ("aantal keer per week", a["visits_per_week"]),
                           ("e-mailadres of bestaande klantnaam", to)) if not v]
    if mist:
        raise VraagDirecteur("Voor de offerte ontbreekt: " + ", ".join(mist) + ".")
    return {"tekst": f"Offerte voor {cust.name if cust else to}: {a['building_type']}, {a['surface_m2']:g} m², {a['visits_per_week']}x per week.",
            "aan": to, "klant_id": cust.id if cust else None, "bron": txt, "analyse": a}


def _offerte_check(db: Session, r: dict) -> list[str]:
    a = r["analyse"]
    out = [] if 10 <= a["surface_m2"] <= 50000 else ["Oppervlakte lijkt niet te kloppen"]
    return out + ([] if 1 <= a["visits_per_week"] <= 7 else ["Aantal bezoeken per week moet 1 t/m 7 zijn"])


def _offerte_aanbieden(db: Session, r: dict) -> list[int]:
    from ..workflow import run_quote_workflow
    c, a = db.get(Customer, r["klant_id"]) if r["klant_id"] else None, r["analyse"]
    req = QuoteRequest(customer_id=c and c.id, company=c and c.name, address=c and c.address, city=c and c.city, source="ai-team",
                       sender_name=c and c.contact_name, sender_email=r["aan"], raw_text=r["bron"], building_type=a["building_type"],
                       surface_m2=a["surface_m2"], visits_per_week=a["visits_per_week"], extras=a["extras"], status="in_behandeling")
    db.add(req)
    db.commit()
    wf = run_quote_workflow(db, req, analysis=a)  # bestaande 7-stappencontrole: prijs, bezetting, capaciteit, marge
    return [wf.steps[6]["data"]["approval_id"]]


def _opvolgen(db: Session, p: dict) -> dict:
    al = {a.payload.get("followup_quote_id") for a in _pending(db, "email_send")}
    rows = []
    for f in quotes.follow_ups(db):
        q = db.get(Quote, f["quote_id"])
        if f["actie"] != "opvolgen" or q.id in al or (p.get("nummer") and q.number != p["nummer"]):
            continue
        req = db.get(QuoteRequest, q.request_id) if q.request_id else None
        cust = db.get(Customer, q.customer_id) if q.customer_id else None
        to = (req and req.sender_email) or (cust and cust.email)
        if to:
            rows.append({"quote_id": q.id, "nummer": q.number, "aan": to,
                         "naam": (req and req.sender_name) or (cust and cust.contact_name) or "heer/mevrouw"})
    return {"tekst": f"{len(rows)} offerte(s) opvolgen: " + ", ".join(x["nummer"] for x in rows) if rows
            else "Geen offertes om op te volgen.", "offertes": rows, "klaar": not rows}


def _opvolgen_check(db: Session, r: dict) -> list[str]:
    return [f"{x['nummer']} is niet meer in behandeling" for x in r["offertes"] if db.get(Quote, x["quote_id"]).status != "verzonden"]


def _opvolgen_aanbieden(db: Session, r: dict) -> list[int]:
    return [_approval(db, action_type="email_send", requested_by="offerte", title=f"Opvolging offerte {x['nummer']} aan {x['aan']}",
                      summary="Vriendelijke navraag, geen nieuwe prijsafspraken.",
                      payload={"to": x["aan"], "subject": f"Onze offerte {x['nummer']}", "followup_quote_id": x["quote_id"],
                               "body": f"Beste {x['naam']},\n\nOnlangs stuurden wij u offerte {x['nummer']}. Heeft u nog vragen, of wilt u "
                                       "iets aanpassen? Ik licht de offerte graag toe.\n\nMet vriendelijke groet,\nJamal Aarab\n"
                                       "Clean Schoonmaakbedrijf B.V.\n030-2378037"}) for x in r["offertes"]]


# ------------------------------------------------------------------ marketing
CONTACT = "📞 030-2378037 | 🌐 www.cleanschoonmaakbedrijf.nl"
# Alleen diensten die Clean aanbiedt; geen cijfers, keurmerken of beloften.
SOCIAL = [
    ("Kantoorschoonmaak", "🧹 Een schoon kantoor werkt prettiger. Wij verzorgen het schoonmaakonderhoud op vaste dagen, zodat jij je op je werk kunt richten."),
    ("Glasbewassing", "🪟 Vieze ramen vallen pas op als de zon schijnt. Plan de glasbewassing van je pand op tijd in."),
    ("Vloeronderhoud", "✨ Elke vloer vraagt een eigen aanpak. Vertel ons welke vloer je hebt, dan bespreken we welk onderhoud erbij past."),
    ("Sanitair", "🚿 Schoon sanitair is het eerste waar bezoekers op letten. Wij nemen het dagelijks of wekelijks voor je uit handen."),
    ("Kantine en pantry", "☕ Koffievlekken, kruimels en een volle vaatwasser: de pantry verdient net zo veel aandacht als de vergaderruimte."),
    ("VvE-entrees", "🚪 De entree is het visitekaartje van je gebouw. Wij houden portieken en trappenhuizen van VvE's schoon."),
]
CLAIMS = ["gescreend", "gecertificeerd", "goedkoopste", "garantie", "100%", "nummer 1", "aantoonbaar", "scholen", "praktijken"]


def _social(db: Session, p: dict) -> dict:
    n = db.query(ContentPost).filter(ContentPost.platform != "website").count()
    ids, regels = [], []
    dag = today()
    for i in range(p.get("aantal", 3)):
        titel, tekst = SOCIAL[(n + i) % len(SOCIAL)]
        dag += timedelta(days=1)
        while dag.weekday() > 4 or db.query(ContentPost).filter(ContentPost.scheduled_for == dag, ContentPost.status != "concept").count():
            dag += timedelta(days=1)
        platform = ("instagram", "facebook", "linkedin")[i % 3]
        post = ContentPost(platform=platform, title=titel, body=f"{tekst}\n\n{CONTACT}", image="logo", scheduled_for=dag,
                           hashtags=["#CleanSchoonmaakbedrijf", "#Zeist" if i % 2 == 0 else "#Utrecht"])
        db.add(post)
        db.commit()
        ids.append(post.id)
        regels.append(f"- {dag:%d-%m} {platform}: {titel}")
    return {"tekst": "Berichten voorbereid:\n" + "\n".join(regels), "post_ids": ids}


def _seo(db: Session, p: dict) -> dict:
    post = marketing.seo_text(db, p.get("plaats", "Zeist"), p.get("dienst", "kantoorschoonmaak"))
    return {"tekst": f"SEO-pagina '{post.title}' geschreven ({len(post.body.split())} woorden).", "post_ids": [post.id]}


def _content_check(db: Session, r: dict) -> list[str]:
    out = []
    for x in r["post_ids"]:
        c = db.get(ContentPost, x)
        low = c.body.lower()
        out += [f"'{c.title}': niet te onderbouwen claim '{w}'" for w in CLAIMS if w in low]
        if c.platform != "website" and "030-2378037" not in c.body:
            out.append(f"'{c.title}': contactregel ontbreekt")
        if c.platform == "instagram" and re.search(r"\b(u|uw)\b", low):
            out.append(f"'{c.title}': Instagram gebruikt de je-vorm")
    return out


def _content_herstel(db: Session, r: dict, _: list[str]) -> dict:
    for x in r["post_ids"]:
        c = db.get(ContentPost, x)
        body = c.body.replace("voor kantoren, scholen en praktijken", "voor kantoren en VvE's")
        c.body = "\n".join(l for l in body.split("\n") if not any(w in l.lower() for w in CLAIMS))
        if c.platform != "website" and "030-2378037" not in c.body:
            c.body += f"\n\n{CONTACT}"
    db.commit()
    return {**r, "tekst": r["tekst"] + " Claims zonder onderbouwing zijn verwijderd."}


def _content_aanbieden(db: Session, r: dict) -> list[int]:
    out = []
    for x in r["post_ids"]:
        c = db.get(ContentPost, x)
        c.status = "wacht_op_goedkeuring"
        out.append(_approval(db, action_type="social_publish", requested_by="marketing", title=f"Publiceren op {c.platform}: {c.title}",
                             summary=c.body[:600], payload={"post_id": c.id}))
    return out


# ------------------------------------------------------------------ directie
def _contracten(db: Session, p: dict) -> dict:
    rows = hr.expiring_contracts(db, 60)
    return {"tekst": "Contracten die binnen 60 dagen aflopen:\n" + "\n".join(
        f"- {c['name']}: {date.fromisoformat(c['contract_end']):%d-%m-%Y} ({c['dagen_resterend']} dagen)" for c in rows)
        + "\nBeslis over verlenging; let op de wettelijke aanzegtermijn van een maand." if rows else "Geen aflopende contracten."}


def _niets(db: Session, r: dict) -> list[str]:
    return [] if r.get("tekst") else ["Resultaat is leeg"]


ACTIES: dict[str, Actie] = {
    "klant_antwoord": Actie("Klantbericht beantwoorden", "klantenservice", "kwaliteit", _antwoord, _antwoord_check, _antwoord_herstel, antwoord_aanbieden),
    "klacht_opvolgen": Actie("Hercontrole na klacht plannen", "kwaliteit", "projectmanager", _klacht, _klacht_check),
    "spoed_bezetting": Actie("Beschikbare medewerker voor spoed zoeken", "planner", "directie", _spoed, _niets),
    "factuurvraag": Actie("Factuurvraag uitzoeken", "administratie", "debiteuren", _factuurvraag, _niets),
    "weekplanning": Actie("Weekrooster maken", "planner", "hr", _week, lambda db, r: [i["tekst"] for i in _blokkades(db, r)], _week_herstel, _week_aanbieden),
    "vervanging": Actie("Open diensten bezetten", "planner", "hr", _vervanging, _vervanging_check, None, _vervanging_aanbieden),
    "uren_opvragen": Actie("Ontbrekende uren opvragen", "hr", "planner", _uren_opvragen, _uren_opvragen_check, None, _uren_opvragen_aanbieden),
    "uren_controleren": Actie("Gewerkte uren controleren", "administratie", "facturatie", _uren, _uren_check, None, _uren_aanbieden),
    "facturen": Actie("Facturen uit uren voorbereiden", "facturatie", "administratie", _facturen, _facturen_check, None, _facturen_aanbieden),
    "herinneringen": Actie("Betalingsherinneringen voorbereiden", "debiteuren", "administratie", _herinneringen, _herinneringen_check, _herinneringen_herstel,
                           lambda db, r: finance.propose_reminders(db, only=r["invoice_ids"])),
    "offerte": Actie("Offerte maken", "offerte", "administratie", _offerte, _offerte_check, None, _offerte_aanbieden),
    "offerte_opvolgen": Actie("Verzonden offertes opvolgen", "offerte", "sales", _opvolgen, _opvolgen_check, None, _opvolgen_aanbieden),
    "social": Actie("Socialmediaberichten schrijven", "marketing", "directie", _social, _content_check, _content_herstel, _content_aanbieden),
    "seo": Actie("SEO-pagina schrijven", "marketing", "directie", _seo, _content_check, _content_herstel, _content_aanbieden),
    "contracten": Actie("Aflopende contracten nakijken", "hr", "directie", _contracten, _niets),
}
