"""AI Projectmanager: locaties, contractafspraken, werkprogramma's, urencontrole, winstgevendheid."""
from datetime import date, timedelta

from sqlalchemy.orm import Session

from ..core import get_setting, today
from ..models import Employee, Location, Shift, TimeEntry
from .planning import COMPANY, haversine_km, shift_hours, week_start
from .quality import TEMPLATES


def contract_check(db: Session, ref: date | None = None) -> list[dict]:
    ws = week_start(ref or today())
    out = []
    for loc in db.query(Location).filter_by(active=True).all():
        shifts = db.query(Shift).filter(Shift.location_id == loc.id, Shift.date >= ws, Shift.date < ws + timedelta(days=7),
                                        Shift.status != "geannuleerd").all()
        planned = round(sum(shift_hours(s) for s in shifts), 2)
        diff = round(planned - loc.contract_hours_per_week, 2)
        ends = (loc.contract_end - today()).days if loc.contract_end else None
        out.append({"location_id": loc.id, "location": loc.name, "customer": loc.customer.name,
                    "contracturen": loc.contract_hours_per_week, "gepland": planned, "verschil": diff,
                    "status": "ok" if abs(diff) < 0.26 else ("te_veel" if diff > 0 else "te_weinig"),
                    "contract_einde": loc.contract_end.isoformat() if loc.contract_end else None,
                    "contract_loopt_af": ends is not None and ends <= 90})
    return out


def work_program(db: Session, loc: Location) -> list[dict]:
    if loc.work_program:
        return loc.work_program
    tpl = TEMPLATES.get(loc.building_type, TEMPLATES["overig"])
    return [{"ruimte": r, "taak": t, "frequentie": f} for r, t, f in tpl]


def profitability(db: Session, start: date, end: date) -> list[dict]:
    pcfg = get_setting(db, "planning")
    weeks = ((end - start).days + 1) / 7
    out = []
    for loc in db.query(Location).all():
        revenue = round(loc.contract_hours_per_week * weeks * loc.hourly_rate, 2)
        entries = db.query(TimeEntry).filter(TimeEntry.location_id == loc.id, TimeEntry.date >= start,
                                             TimeEntry.date <= end, TimeEntry.status != "afgekeurd").all()
        source = "weekbriefjes"
        if entries:
            hours = sum(t.hours for t in entries)
            labour = sum(t.hours * db.get(Employee, t.employee_id).hourly_wage for t in entries)
            visits = len({(t.employee_id, t.date) for t in entries})
        else:
            shifts = db.query(Shift).filter(Shift.location_id == loc.id, Shift.date >= start, Shift.date <= end,
                                            Shift.status != "geannuleerd", Shift.employee_id.isnot(None)).all()
            hours = sum(shift_hours(s) for s in shifts)
            labour = sum(shift_hours(s) * db.get(Employee, s.employee_id).hourly_wage for s in shifts)
            visits = len(shifts)
            source = "planning"
        labour *= 1 + pcfg["werkgeverslasten_pct"] / 100
        km = haversine_km((COMPANY["lat"], COMPANY["lng"]), (loc.lat, loc.lng) if loc.lat else None)
        travel = visits * km * 2 * pcfg["reiskosten_per_km"]
        cost = round(labour + travel, 2)
        margin = round(revenue - cost, 2)
        out.append({"location_id": loc.id, "location": loc.name, "customer": loc.customer.name, "omzet": revenue,
                    "uren": round(hours, 2), "loonkosten": round(labour, 2), "reiskosten": round(travel, 2),
                    "marge": margin, "marge_pct": round(margin / revenue * 100, 1) if revenue else None, "bron": source})
    return sorted(out, key=lambda x: x["marge_pct"] if x["marge_pct"] is not None else 999)
