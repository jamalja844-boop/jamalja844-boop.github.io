"""AI Administratie: weekbriefjes, gepland vs. gewerkt, factureerbare uren, maandrapportage, Excel, salarisvoorbereiding."""
import calendar
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy.orm import Session

from ..core import log
from ..models import Customer, Employee, Location, Shift, TimeEntry
from . import documents
from .planning import shift_hours


def month_range(year: int, month: int) -> tuple[date, date]:
    return date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])


def check_timesheets(db: Session, start: date, end: date, tolerance: float = 0.25, approve: bool = True) -> dict:
    """Vergelijkt per medewerker/locatie/dag de geplande met de ingediende uren."""
    planned = defaultdict(float)
    for s in db.query(Shift).filter(Shift.date >= start, Shift.date <= end, Shift.status != "geannuleerd",
                                    Shift.employee_id.isnot(None)).all():
        planned[(s.employee_id, s.location_id, s.date)] += shift_hours(s)
    worked = defaultdict(float)
    entries = db.query(TimeEntry).filter(TimeEntry.date >= start, TimeEntry.date <= end).all()
    for t in entries:
        worked[(t.employee_id, t.location_id, t.date)] += t.hours
    deviations = []
    for key in set(planned) | set(worked):
        p, w = round(planned.get(key, 0), 2), round(worked.get(key, 0), 2)
        if abs(p - w) > tolerance:
            emp, loc = db.get(Employee, key[0]), db.get(Location, key[1])
            kind = "niet_gepland" if p == 0 else "niet_ingediend" if w == 0 else ("meer" if w > p else "minder")
            deviations.append({"employee": emp.name, "employee_id": emp.id, "location": loc.name, "location_id": loc.id,
                               "date": key[2].isoformat(), "gepland": p, "gewerkt": w, "verschil": round(w - p, 2),
                               "soort": kind})
    deviations.sort(key=lambda d: d["date"])
    ok_ids = []
    for t in entries:
        k = (t.employee_id, t.location_id, t.date)
        if approve and t.status == "ingediend" and abs(planned.get(k, 0) - worked.get(k, 0)) <= tolerance:
            t.status = "goedgekeurd"
            ok_ids.append(t.id)
    db.commit()
    return {"periode": [start.isoformat(), end.isoformat()], "regels": len(entries),
            "automatisch_goedgekeurd": len(ok_ids), "afwijkingen": deviations,
            "totaal_gepland": round(sum(planned.values()), 2), "totaal_gewerkt": round(sum(worked.values()), 2)}


def billable(db: Session, start: date, end: date) -> list[dict]:
    weeks = ((end - start).days + 1) / 7
    out = []
    for loc in db.query(Location).all():
        entries = db.query(TimeEntry).filter(TimeEntry.location_id == loc.id, TimeEntry.date >= start,
                                             TimeEntry.date <= end, TimeEntry.status == "goedgekeurd").all()
        worked = round(sum(t.hours for t in entries), 2)
        contract = round(loc.contract_hours_per_week * weeks, 2)
        bill = round(min(worked, contract) if contract else worked, 2)
        out.append({"location_id": loc.id, "location": loc.name, "customer": loc.customer.name,
                    "gewerkt_goedgekeurd": worked, "contracturen": contract, "factureerbaar": bill,
                    "meerwerk_ter_beoordeling": round(max(worked - contract, 0), 2) if contract else 0,
                    "uurtarief": loc.hourly_rate, "bedrag_excl": round(bill * loc.hourly_rate, 2)})
    return out


def monthly_report(db: Session, year: int, month: int) -> dict:
    start, end = month_range(year, month)
    ts = check_timesheets(db, start, end, approve=False)
    bill = billable(db, start, end)
    payroll = payroll_prep(db, year, month)
    return {"maand": f"{year}-{month:02d}", "weekbriefjes": {k: ts[k] for k in ("regels", "totaal_gepland", "totaal_gewerkt")},
            "afwijkingen": len(ts["afwijkingen"]), "factureerbaar": bill,
            "omzet_excl": round(sum(b["bedrag_excl"] for b in bill), 2),
            "loonuren": round(sum(p["totaal_uren"] for p in payroll), 2), "salaris": payroll}


def payroll_prep(db: Session, year: int, month: int) -> list[dict]:
    start, end = month_range(year, month)
    out = []
    for e in db.query(Employee).all():
        entries = db.query(TimeEntry).filter(TimeEntry.employee_id == e.id, TimeEntry.date >= start,
                                             TimeEntry.date <= end, TimeEntry.status != "afgekeurd").all()
        weekend = sum(t.hours for t in entries if t.date.weekday() >= 5)
        total = sum(t.hours for t in entries)
        if not total and not e.active:
            continue
        out.append({"employee_id": e.id, "name": e.name, "contracturen_week": e.contract_hours_week,
                    "totaal_uren": round(total, 2), "weekenduren": round(weekend, 2),
                    "reguliere_uren": round(total - weekend, 2), "uurloon": e.hourly_wage,
                    "bruto_indicatie": round((total - weekend) * e.hourly_wage + weekend * e.hourly_wage * 1.25, 2),
                    "nog_niet_goedgekeurd": sum(1 for t in entries if t.status == "ingediend")})
    return out


def export_month(db: Session, year: int, month: int, actor: str = "administratie") -> documents.Document:
    rep = monthly_report(db, year, month)
    start, end = month_range(year, month)
    ts = check_timesheets(db, start, end, approve=False)
    sheets = {
        "Factureerbaar": [["Klant", "Locatie", "Gewerkt (goedgekeurd)", "Contracturen", "Factureerbaar",
                           "Meerwerk", "Uurtarief", "Bedrag excl."]] +
                         [[b["customer"], b["location"], b["gewerkt_goedgekeurd"], b["contracturen"], b["factureerbaar"],
                           b["meerwerk_ter_beoordeling"], b["uurtarief"], b["bedrag_excl"]] for b in rep["factureerbaar"]],
        "Salaris": [["Medewerker", "Contract u/week", "Totaal uren", "Regulier", "Weekend", "Uurloon",
                     "Bruto-indicatie", "Open regels"]] +
                   [[p["name"], p["contracturen_week"], p["totaal_uren"], p["reguliere_uren"], p["weekenduren"],
                     p["uurloon"], p["bruto_indicatie"], p["nog_niet_goedgekeurd"]] for p in rep["salaris"]],
        "Afwijkingen": [["Datum", "Medewerker", "Locatie", "Gepland", "Gewerkt", "Verschil", "Soort"]] +
                       [[d["date"], d["employee"], d["location"], d["gepland"], d["gewerkt"], d["verschil"], d["soort"]]
                        for d in ts["afwijkingen"]],
    }
    path = documents.doc_path("rapportages", f"maandrapportage-{year}-{month:02d}.xlsx")
    documents.excel(sheets, path, {"Factureerbaar": {7, 8}, "Salaris": {6, 7}})
    doc = documents.register(db, path, path.name, "rapportage", actor, roles=["directeur", "administratie"])
    log(db, actor, "export_excel", "document", doc.id, {"maand": rep["maand"]})
    return doc


def export_customers(db: Session) -> documents.Document:
    rows = [["Klant", "Type", "Contact", "E-mail", "Telefoon", "Plaats", "Status", "Locaties", "Uren/week"]]
    for c in db.query(Customer).order_by(Customer.name).all():
        rows.append([c.name, c.type, c.contact_name, c.email, c.phone, c.city, c.status, len(c.locations),
                     sum(l.contract_hours_per_week for l in c.locations)])
    path = documents.doc_path("exports", f"klanten-{date.today():%Y%m%d}.xlsx")
    documents.excel({"Klanten": rows}, path)
    return documents.register(db, path, path.name, "export", "administratie", roles=["directeur", "administratie"])


def week_range(d: date) -> tuple[date, date]:
    s = d - timedelta(days=d.weekday())
    return s, s + timedelta(days=6)
