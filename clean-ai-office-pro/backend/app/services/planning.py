"""AI Personeelsplanner: automatische planning, conflictcontrole, vervanging bij ziekte."""
import math
from collections import defaultdict
from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from ..config import COMPANY
from ..core import get_setting, log, notify, post_chat
from ..models import Absence, Approval, Availability, Employee, Location, Shift

DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"]


def haversine_km(a: tuple[float, float] | None, b: tuple[float, float] | None) -> float:
    if not a or not b or None in a or None in b:
        return 10.0  # onbekende locatie: aanname 10 km
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    d = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(d)) * 1.3  # factor 1.3: hemelsbreed -> wegafstand


def travel_minutes(db: Session, km: float) -> int:
    cfg = get_setting(db, "planning")
    return int(round(km / cfg["gemiddelde_snelheid_kmh"] * 60 + cfg["extra_reistijd_min"]))


def _dt(d: date, t: time) -> datetime:
    return datetime.combine(d, t)


def shift_hours(s: Shift) -> float:
    return round((_dt(s.date, s.end_time) - _dt(s.date, s.start_time)).total_seconds() / 3600, 2)


def week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def is_absent(db: Session, employee_id: int, d: date) -> Absence | None:
    for a in db.query(Absence).filter(Absence.employee_id == employee_id, Absence.status == "goedgekeurd",
                                      Absence.start_date <= d).all():
        if a.end_date is None or a.end_date >= d:
            return a
    return None


def is_available(db: Session, emp: Employee, d: date, start: time, end: time) -> bool:
    for av in db.query(Availability).filter_by(employee_id=emp.id, weekday=d.weekday()).all():
        if av.start_time <= start and av.end_time >= end:
            return True
    return False


def _loc_point(loc: Location | None):
    return (loc.lat, loc.lng) if loc and loc.lat is not None else None


def _emp_point(emp: Employee):
    return (emp.lat, emp.lng) if emp.lat is not None else (COMPANY["lat"], COMPANY["lng"])


def employee_day_shifts(db: Session, emp_id: int, d: date, exclude_id: int | None = None) -> list[Shift]:
    q = db.query(Shift).filter(Shift.employee_id == emp_id, Shift.date == d, Shift.status != "geannuleerd")
    if exclude_id:
        q = q.filter(Shift.id != exclude_id)
    return sorted(q.all(), key=lambda s: s.start_time)


def week_hours(db: Session, emp_id: int, d: date, exclude_id: int | None = None) -> float:
    ws = week_start(d)
    q = db.query(Shift).filter(Shift.employee_id == emp_id, Shift.date >= ws, Shift.date < ws + timedelta(days=7),
                               Shift.status != "geannuleerd")
    if exclude_id:
        q = q.filter(Shift.id != exclude_id)
    return sum(shift_hours(s) for s in q.all())


def fits(db: Session, emp: Employee, loc: Location, d: date, start: time, end: time,
         exclude_id: int | None = None) -> tuple[bool, str, int]:
    """Controleert of medewerker deze dienst kan doen. Geeft (ok, reden, reisminuten)."""
    if not emp.active:
        return False, "niet actief", 0
    if emp.contract_end and emp.contract_end < d:
        return False, "contract verlopen", 0
    if is_absent(db, emp.id, d):
        return False, "afwezig (verlof/ziek)", 0
    if not is_available(db, emp, d, start, end):
        return False, "niet beschikbaar op dit tijdstip", 0
    hours = (_dt(d, end) - _dt(d, start)).total_seconds() / 3600
    if week_hours(db, emp.id, d, exclude_id) + hours > emp.contract_hours_week + 0.01:
        return False, "contracturen overschreden", 0
    cfg = get_setting(db, "planning")
    day = employee_day_shifts(db, emp.id, d, exclude_id)
    if sum(shift_hours(s) for s in day) + hours > cfg["max_uren_per_dag"]:
        return False, "max. uren per dag", 0
    prev_point = _emp_point(emp)
    travel = travel_minutes(db, haversine_km(prev_point, _loc_point(loc)))
    for s in day:
        other = db.get(Location, s.location_id)
        need = travel_minutes(db, haversine_km(_loc_point(other), _loc_point(loc)))
        s_start, s_end = _dt(d, s.start_time), _dt(d, s.end_time)
        n_start, n_end = _dt(d, start), _dt(d, end)
        if n_start < s_end + timedelta(minutes=need) and s_start < n_end + timedelta(minutes=need):
            return False, f"overlapt (incl. {need} min reistijd) met dienst {s.id}", 0
        if s_end <= n_start:
            travel = need
    return True, "ok", travel


def rank_candidates(db: Session, loc: Location, d: date, start: time, end: time,
                    exclude_emp: set[int] | None = None, exclude_shift: int | None = None) -> list[dict]:
    out = []
    history = defaultdict(int)
    for s in db.query(Shift).filter(Shift.location_id == loc.id, Shift.employee_id.isnot(None)).all():
        history[s.employee_id] += 1
    for emp in db.query(Employee).filter_by(active=True).all():
        if exclude_emp and emp.id in exclude_emp:
            continue
        ok, reason, travel = fits(db, emp, loc, d, start, end, exclude_shift)
        if not ok:
            continue
        load = week_hours(db, emp.id, d, exclude_shift) / max(emp.contract_hours_week, 1)
        score = travel + load * 20 - min(history[emp.id], 10) * 2
        out.append({"employee_id": emp.id, "name": emp.name, "travel_minutes": travel,
                    "week_hours": round(week_hours(db, emp.id, d, exclude_shift), 2),
                    "contract_hours": emp.contract_hours_week, "known_location": history[emp.id] > 0,
                    "score": round(score, 1)})
    return sorted(out, key=lambda c: c["score"])


def generate(db: Session, start: date, days: int = 7, actor: str = "planner") -> dict:
    created, unassigned = [], []
    locs = db.query(Location).filter_by(active=True).all()
    for i in range(days):
        d = start + timedelta(days=i)
        for loc in sorted(locs, key=lambda l: l.preferred_start):
            if d.weekday() not in (loc.visit_days or []) or not loc.contract_hours_per_week:
                continue
            if (loc.contract_start and loc.contract_start > d) or (loc.contract_end and loc.contract_end < d):
                continue
            exists = db.query(Shift).filter(Shift.location_id == loc.id, Shift.date == d,
                                            Shift.status != "geannuleerd").first()
            if exists:
                continue
            hours = loc.contract_hours_per_week / max(len(loc.visit_days), 1)
            st = loc.preferred_start
            en = (_dt(d, st) + timedelta(minutes=round(hours * 60))).time()
            if en <= st:
                en = time(23, 59)
            cands = rank_candidates(db, loc, d, st, en)
            emp_id = cands[0]["employee_id"] if cands else None
            s = Shift(location_id=loc.id, date=d, start_time=st, end_time=en, employee_id=emp_id,
                      travel_minutes=cands[0]["travel_minutes"] if cands else 0, status="concept")
            db.add(s)
            db.flush()
            created.append(s.id)
            if emp_id is None:
                unassigned.append({"shift_id": s.id, "location": loc.name, "date": d.isoformat()})
    db.commit()
    log(db, actor, "planning_gegenereerd", details={"van": start.isoformat(), "dagen": days,
                                                    "diensten": len(created), "zonder_medewerker": len(unassigned)})
    return {"created": len(created), "shift_ids": created, "unassigned": unassigned}


def conflicts(db: Session, start: date, end: date) -> list[dict]:
    issues = []
    shifts = db.query(Shift).filter(Shift.date >= start, Shift.date <= end, Shift.status != "geannuleerd").all()
    by_emp_day = defaultdict(list)
    for s in shifts:
        loc = db.get(Location, s.location_id)
        if s.employee_id is None:
            issues.append({"type": "geen_medewerker", "ernst": "hoog", "shift_id": s.id,
                           "tekst": f"{loc.name} op {s.date:%d-%m} {s.start_time:%H:%M} heeft geen medewerker"})
            continue
        emp = db.get(Employee, s.employee_id)
        by_emp_day[(s.employee_id, s.date)].append(s)
        if is_absent(db, s.employee_id, s.date):
            issues.append({"type": "afwezig", "ernst": "hoog", "shift_id": s.id,
                           "tekst": f"{emp.name} is afwezig op {s.date:%d-%m} maar ingepland bij {loc.name}"})
        if not is_available(db, emp, s.date, s.start_time, s.end_time):
            issues.append({"type": "buiten_beschikbaarheid", "ernst": "middel", "shift_id": s.id,
                           "tekst": f"{emp.name} is niet beschikbaar {DAGEN[s.date.weekday()]} {s.start_time:%H:%M}-{s.end_time:%H:%M}"})
    for (emp_id, d), lst in by_emp_day.items():
        lst.sort(key=lambda s: s.start_time)
        emp = db.get(Employee, emp_id)
        for a, b in zip(lst, lst[1:]):
            la, lb = db.get(Location, a.location_id), db.get(Location, b.location_id)
            need = travel_minutes(db, haversine_km(_loc_point(la), _loc_point(lb)))
            gap = (_dt(d, b.start_time) - _dt(d, a.end_time)).total_seconds() / 60
            if gap < 0:
                issues.append({"type": "dubbele_afspraak", "ernst": "hoog", "shift_id": b.id,
                               "tekst": f"{emp.name} staat {d:%d-%m} dubbel ingepland: {la.name} en {lb.name}"})
            elif gap < need:
                issues.append({"type": "reistijd", "ernst": "middel", "shift_id": b.id,
                               "tekst": f"{emp.name}: {int(gap)} min tussen {la.name} en {lb.name}, reistijd ca. {need} min"})
    weeks = {week_start(s.date) for s in shifts}
    for ws in weeks:
        for emp in db.query(Employee).filter_by(active=True).all():
            h = week_hours(db, emp.id, ws)
            if h > emp.contract_hours_week + 0.01:
                issues.append({"type": "contracturen", "ernst": "middel", "employee_id": emp.id,
                               "tekst": f"{emp.name} week {ws:%d-%m}: {h:.1f} u gepland, contract {emp.contract_hours_week:.0f} u"})
    return issues


def whatsapp_texts(db: Session, start: date, days: int = 7, employee_id: int | None = None) -> list[dict]:
    end = start + timedelta(days=days - 1)
    q = db.query(Employee).filter_by(active=True)
    if employee_id:
        q = q.filter_by(id=employee_id)
    out = []
    for emp in q.all():
        shifts = db.query(Shift).filter(Shift.employee_id == emp.id, Shift.date >= start, Shift.date <= end,
                                        Shift.status != "geannuleerd").order_by(Shift.date, Shift.start_time).all()
        if not shifts:
            continue
        first = emp.name.split()[0]
        lines = [f"Hoi {first}, hier is je planning van {start:%d-%m} t/m {end:%d-%m}:"]
        for s in shifts:
            loc = db.get(Location, s.location_id)
            lines.append(f"• {DAGEN[s.date.weekday()].capitalize()} {s.date:%d-%m}: {s.start_time:%H:%M}-{s.end_time:%H:%M} "
                         f"{loc.name}, {loc.address} {loc.city}" + (" (concept)" if s.status == "concept" else ""))
        lines.append("Kun je niet? Laat het zo snel mogelijk weten. Groet, Clean Schoonmaakbedrijf")
        out.append({"employee_id": emp.id, "name": emp.name, "phone": emp.phone,
                    "consent": emp.whatsapp_consent, "text": "\n".join(lines)})
    return out


def report_sick(db: Session, employee_id: int, start: date, end: date | None = None, actor: str = "planner") -> dict:
    """Registreert ziekte (zonder medische details) en zoekt vervanging voor getroffen diensten."""
    emp = db.get(Employee, employee_id)
    if not emp:
        raise ValueError("Medewerker niet gevonden")
    absence = Absence(employee_id=employee_id, type="ziek", start_date=start, end_date=end, status="goedgekeurd")
    db.add(absence)
    db.commit()
    horizon = end or (start + timedelta(days=6))
    affected = db.query(Shift).filter(Shift.employee_id == employee_id, Shift.date >= start, Shift.date <= horizon,
                                      Shift.status != "geannuleerd").order_by(Shift.date).all()
    changes, unresolved = [], []
    taken: dict[tuple[int, date], float] = defaultdict(float)
    for s in affected:
        loc = db.get(Location, s.location_id)
        cands = [c for c in rank_candidates(db, loc, s.date, s.start_time, s.end_time,
                                            exclude_emp={employee_id}, exclude_shift=s.id)]
        pick = None
        for c in cands:
            other = db.get(Employee, c["employee_id"])
            if c["week_hours"] + taken[(c["employee_id"], week_start(s.date))] + shift_hours(s) <= other.contract_hours_week:
                pick = c
                break
        if pick:
            taken[(pick["employee_id"], week_start(s.date))] += shift_hours(s)
            s.proposed_employee_id = pick["employee_id"]
            changes.append({"shift_id": s.id, "location": loc.name, "date": s.date.isoformat(),
                            "time": f"{s.start_time:%H:%M}-{s.end_time:%H:%M}", "from_employee_id": employee_id,
                            "to_employee_id": pick["employee_id"], "to_name": pick["name"],
                            "alternatives": [c["name"] for c in cands[1:4]]})
        else:
            unresolved.append({"shift_id": s.id, "location": loc.name, "date": s.date.isoformat()})
    db.commit()
    approval = None
    if changes:
        msgs = []
        for c in changes:
            to = db.get(Employee, c["to_employee_id"])
            msgs.append({"employee_id": to.id, "phone": to.phone, "consent": to.whatsapp_consent,
                         "text": f"Hoi {to.name.split()[0]}, kun je {c['date']} van {c['time']} invallen bij "
                                 f"{c['location']}? Laat even weten of dit lukt. Groet, Clean Schoonmaakbedrijf"})
        approval = Approval(action_type="roster_change", requested_by="planner",
                            title=f"Vervanging bij ziekte {emp.name}: {len(changes)} dienst(en)",
                            summary="\n".join(f"{c['date']} {c['time']} {c['location']} → {c['to_name']}" for c in changes),
                            payload={"changes": changes, "whatsapp": msgs, "absence_id": absence.id})
        db.add(approval)
        db.commit()
    level = "kritiek" if unresolved else "waarschuwing"
    notify(db, f"Ziekmelding {emp.name}", f"{len(changes)} vervanging(en) voorgesteld, {len(unresolved)} open.",
           level=level, link="/goedkeuringen", agent_key="planner")
    post_chat(db, "groep", "planner",
              f"Ziekmelding verwerkt voor {emp.name} (geen medische details opgeslagen). "
              f"{len(changes)} vervanging(en) voorgesteld ter goedkeuring" +
              (f", {len(unresolved)} dienst(en) zonder vervanger." if unresolved else "."))
    log(db, actor, "ziekmelding_verwerkt", "employee", employee_id,
        {"diensten": len(affected), "voorstellen": len(changes), "open": len(unresolved)})
    return {"absence_id": absence.id, "affected": len(affected), "changes": changes, "unresolved": unresolved,
            "approval_id": approval.id if approval else None}


def request_finalize(db: Session, start: date, end: date, actor: str = "planner") -> Approval | None:
    shifts = db.query(Shift).filter(Shift.date >= start, Shift.date <= end, Shift.status == "concept").all()
    if not shifts:
        return None
    issues = conflicts(db, start, end)
    a = Approval(action_type="roster_change", requested_by="planner",
                 title=f"Rooster definitief maken {start:%d-%m} t/m {end:%d-%m} ({len(shifts)} diensten)",
                 summary=(f"{len(issues)} aandachtspunt(en): " + "; ".join(i["tekst"] for i in issues[:5])) if issues
                 else "Geen conflicten gevonden.",
                 payload={"finalize_shift_ids": [s.id for s in shifts], "issues": issues[:30]})
    db.add(a)
    db.commit()
    log(db, actor, "goedkeuring_aangevraagd", "approval", a.id, {"type": "rooster"})
    return a


def apply_roster_change(db: Session, payload: dict) -> dict:
    done = 0
    for sid in payload.get("finalize_shift_ids", []):
        s = db.get(Shift, sid)
        if s and s.status == "concept":
            s.status = "definitief"
            done += 1
    for c in payload.get("changes", []):
        s = db.get(Shift, c["shift_id"])
        if s:
            s.employee_id = c["to_employee_id"]
            s.proposed_employee_id = None
            s.note = (s.note + " " if s.note else "") + "Vervanging goedgekeurd."
            done += 1
    db.commit()
    return {"bijgewerkte_diensten": done}
