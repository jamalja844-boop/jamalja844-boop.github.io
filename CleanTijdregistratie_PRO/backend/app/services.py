"""Bedrijfslogica: inklokken, uitklokken, pauzes, offline acties, berekeningen per periode, afwijkingen."""
import math
from datetime import date, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from . import calc
from .core.audit import get_setting
from .core.db import TZ, now
from .core.realtime import hub
from .config import SETTINGS_DEFAULTS
from .models import Break, Customer, Employee, Location, LocationCode, Notification, PayrollRun, PayRate, Shift, TimeEntry, WageHistory


def reg_settings(db: Session) -> dict:
    return get_setting(db, "registratie", SETTINGS_DEFAULTS["registratie"])


def haversine_m(lat1, lon1, lat2, lon2) -> int:
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return int(round(2 * r * math.asin(math.sqrt(a))))


def check_location(db: Session, loc: Location, lat: float | None, lon: float | None, accuracy: float | None):
    """Locatiecontrole alleen op het moment van in-/uitklokken en alleen als de beheerder dit aanzet.
    Er worden GEEN coördinaten bewaard, alleen de afstand tot het object."""
    cfg = reg_settings(db)
    mode = cfg.get("locatiecontrole", "uit")
    if mode == "uit":
        return None, ""
    if lat is None or lon is None:
        if mode == "verplicht":
            raise HTTPException(400, "Locatiecontrole is verplicht voor dit object. Sta locatie toe en probeer opnieuw.")
        return None, "geen_toestemming"
    if loc.lat is None or loc.lon is None:
        return None, ""
    dist = haversine_m(lat, lon, loc.lat, loc.lon)
    radius = loc.radius_m or int(cfg.get("straal_meter", 250))
    inside = dist <= radius + min(int(accuracy or 0), 200)
    if not inside and mode == "verplicht":
        raise HTTPException(400, f"U bent ongeveer {dist} m van {loc.name}. Inklokken kan alleen op de locatie.")
    return dist, "binnen" if inside else "buiten"


def active_entry(db: Session, employee_id: int) -> TimeEntry | None:
    return db.query(TimeEntry).filter(TimeEntry.employee_id == employee_id, TimeEntry.end_at.is_(None)).first()


def _validate_time(db: Session, at: datetime | None, offline: bool) -> datetime:
    t = at or now()
    if t.tzinfo is None:
        t = t.replace(tzinfo=TZ)
    if t > now() + timedelta(minutes=2):
        raise HTTPException(400, "Tijdstip ligt in de toekomst. Controleer de klok van uw toestel.")
    max_h = float(reg_settings(db).get("offline_max_uren", 72))
    if offline and t < now() - timedelta(hours=max_h):
        raise HTTPException(400, f"Offline actie ouder dan {int(max_h)} uur; voer de uren handmatig in ter goedkeuring.")
    if not offline and at is not None and abs((now() - t).total_seconds()) > 300:
        raise HTTPException(400, "Alleen offline acties mogen een eigen tijdstip hebben")
    return t


def loc_by_code(db: Session, code: str) -> Location | None:
    """Locatie bij een gescande code: de eigen QR-code of een gekoppelde bestaande QR-/NFC-sticker."""
    loc = db.query(Location).filter_by(qr_token=code).first()
    if loc:
        return loc
    c = tag_by_code(db, code)
    return c.location if c and c.active else None


def tag_by_code(db: Session, code: str) -> LocationCode | None:
    c = db.query(LocationCode).filter_by(code=code).first()
    if not c and code.startswith("nfc-"):  # nog niet geprogrammeerde tag: herkenbaar aan het chipnummer
        c = db.query(LocationCode).filter_by(serial=code[4:], programmed_at=None, active=True).first()
    return c


def nfc_tap(db: Session, emp: Employee, code: str, serial: str, age_s: float, lat=None, lon=None, accuracy=None,
            checklist: dict | None = None) -> tuple[TimeEntry, str]:
    """Telefoon tegen een NFC-tag: eerste scan klokt in, de volgende geldige scan klokt uit. age_s is hoe lang geleden het
    toestel scande; daarmee rekent de server met de eigen klok en telt een verkeerd ingestelde telefoonklok niet mee."""
    # vergrendel de medewerker: twee gelijktijdige scans worden na elkaar beoordeeld
    db.query(Employee).filter_by(id=emp.id).with_for_update().one()
    tag = tag_by_code(db, code)
    loc = loc_by_code(db, code)
    if tag and not tag.active:
        raise HTTPException(403, "Deze NFC-tag is uitgeschakeld. Neem contact op met kantoor.")
    if not loc or not loc.active:
        raise HTTPException(404, "Deze QR- of NFC-sticker is niet (meer) aan een locatie gekoppeld. Neem contact op met kantoor.")
    if tag and tag.serial and serial and tag.serial != serial:
        raise HTTPException(403, "Deze NFC-tag is een kopie en wordt niet geaccepteerd. Neem contact op met kantoor.")
    cfg = reg_settings(db)
    offline = age_s > 120
    t = now() - timedelta(seconds=max(0.0, age_s))
    win = timedelta(seconds=float(cfg.get("nfc_dubbele_scan_seconden", 60)))
    if tag:
        tag.last_scan_at = t
    recent = (db.query(TimeEntry).filter(TimeEntry.employee_id == emp.id, TimeEntry.location_id == loc.id,
                                         or_(and_(TimeEntry.start_at > t - win, TimeEntry.start_at < t + win),
                                             and_(TimeEntry.end_at > t - win, TimeEntry.end_at < t + win)))
              .order_by(TimeEntry.start_at.desc()).first())
    if recent:
        db.commit()
        return recent, "dubbel"
    cur = active_entry(db, emp.id)
    if not cur:
        return clock_in(db, emp, loc, "offline" if offline else "nfc", t, lat, lon, accuracy), "ingeklokt"
    since = f"{cur.start_at.astimezone(TZ):%d-%m %H:%M}"
    if cur.location_id != loc.id:
        raise HTTPException(409, f"U bent nog ingeklokt bij {cur.location.name} sinds {since}. Klok daar eerst uit.")
    if t - cur.start_at > timedelta(hours=float(cfg.get("vergeten_uitklokken_na_uren", 14))):
        # nooit ongemerkt een hele nacht als gewerkte tijd boeken
        raise HTTPException(409, f"U bent nog ingeklokt sinds {since}. Klok uit met de knop in de app en geef de juiste eindtijd door aan kantoor.")
    return clock_out(db, emp, t, offline, lat, lon, accuracy, "", checklist), "uitgeklokt"


def full_checklist(e: TimeEntry, given: dict | None) -> dict:
    """Alle punten van de werklijst, ook wat niet is gedaan; onbekende punten worden genegeerd."""
    src = (e.checklist or {}) if given is None else given
    return {k: bool(src.get(k)) for k in e.location.checklist or []}


def todays_shift(db: Session, employee_id: int, location_id: int, d: date) -> Shift | None:
    return db.query(Shift).filter(Shift.employee_id == employee_id, Shift.location_id == location_id, Shift.date == d,
                                  Shift.status == "gepubliceerd").first()


def clock_in(db: Session, emp: Employee, loc: Location, source: str, at: datetime | None = None, lat=None, lon=None,
             accuracy=None, remarks: str = "", external_ref: str = "") -> TimeEntry:
    if not emp.active:
        raise HTTPException(403, "Medewerker is niet actief")
    if not loc.active:
        raise HTTPException(400, "Deze locatie is niet actief")
    t = _validate_time(db, at, source == "offline")
    cur = active_entry(db, emp.id)
    if cur:
        where = cur.location.name if cur.location else "een andere locatie"
        raise HTTPException(409, f"U bent al ingeklokt bij {where} sinds {cur.start_at.astimezone(TZ):%H:%M}. Klok eerst uit.")
    last = (db.query(TimeEntry).filter(TimeEntry.employee_id == emp.id, TimeEntry.end_at.isnot(None))
            .order_by(TimeEntry.end_at.desc()).first())
    if last and last.end_at > t:
        raise HTTPException(409, "Dit tijdstip overlapt met een eerdere registratie")
    dist, chk = check_location(db, loc, lat, lon, accuracy)
    d = t.astimezone(TZ).date()
    sh = todays_shift(db, emp.id, loc.id, d)
    e = TimeEntry(employee_id=emp.id, location_id=loc.id, shift_id=sh.id if sh else None, work_date=d, start_at=t,
                  source=source, status="actief", remarks=remarks[:2000], start_distance_m=dist, location_check=chk,
                  external_ref=external_ref[:80])
    db.add(e)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "U bent al ingeklokt (gelijktijdige poging geblokkeerd)")
    hub.publish("registratie", id=e.id, actie="in")
    return e


def clock_out(db: Session, emp: Employee, at: datetime | None = None, offline: bool = False, lat=None, lon=None,
              accuracy=None, remarks: str = "", checklist: dict | None = None) -> TimeEntry:
    e = active_entry(db, emp.id)
    if not e:
        raise HTTPException(409, "U bent niet ingeklokt")
    t = _validate_time(db, at, offline)
    if t <= e.start_at:
        raise HTTPException(400, "Uitkloktijd ligt vóór de inkloktijd")
    for b in e.breaks:
        if b.end_at is None:
            b.end_at = t
    dist, chk = check_location(db, e.location, lat, lon, accuracy)
    e.end_at, e.end_distance_m, e.status = t, dist, "afgerond"
    if chk == "buiten" or (chk and not e.location_check):
        e.location_check = chk
    if remarks:
        e.remarks = (e.remarks + "\n" + remarks).strip()[:2000]
    e.checklist = full_checklist(e, checklist)
    db.commit()
    hub.publish("registratie", id=e.id, actie="uit")
    return e


def start_break(db: Session, emp: Employee, at: datetime | None = None, offline: bool = False) -> TimeEntry:
    e = active_entry(db, emp.id)
    if not e:
        raise HTTPException(409, "U bent niet ingeklokt")
    if any(b.end_at is None for b in e.breaks):
        raise HTTPException(409, "Pauze loopt al")
    t = _validate_time(db, at, offline)
    if t < e.start_at:
        raise HTTPException(400, "Pauze vóór inkloktijd")
    e.breaks.append(Break(start_at=t))
    db.commit()
    hub.publish("registratie", id=e.id, actie="pauze")
    return e


def end_break(db: Session, emp: Employee, at: datetime | None = None, offline: bool = False) -> TimeEntry:
    e = active_entry(db, emp.id)
    b = next((b for b in (e.breaks if e else []) if b.end_at is None), None)
    if not b:
        raise HTTPException(409, "Er loopt geen pauze")
    t = _validate_time(db, at, offline)
    if t <= b.start_at:
        raise HTTPException(400, "Einde pauze ligt vóór begin pauze")
    b.end_at = t
    db.commit()
    hub.publish("registratie", id=e.id, actie="pauze_einde")
    return e


def is_locked(db: Session, d: date) -> PayrollRun | None:
    return db.query(PayrollRun).filter(PayrollRun.date_from <= d, PayrollRun.date_to >= d,
                                       PayrollRun.status == "vastgesteld").first()


def load_entries(db: Session, start: date, end: date, employee_id: int | None = None, customer_id: int | None = None,
                 statuses: tuple | None = None, include_active: bool = True):
    q = (db.query(TimeEntry).options(selectinload(TimeEntry.breaks), selectinload(TimeEntry.location).selectinload(Location.customer))
         .filter(TimeEntry.work_date >= start, TimeEntry.work_date <= end))
    if employee_id:
        q = q.filter(TimeEntry.employee_id == employee_id)
    if customer_id:
        q = q.join(Location, TimeEntry.location_id == Location.id).filter(Location.customer_id == customer_id)
    if statuses:
        q = q.filter(TimeEntry.status.in_(statuses))
    else:
        q = q.filter(TimeEntry.status != "afgekeurd")
    if not include_active:
        q = q.filter(TimeEntry.end_at.isnot(None))
    return q.order_by(TimeEntry.work_date, TimeEntry.start_at).all()


def compute(db: Session, start: date, end: date, **kw) -> list[dict]:
    """Berekende regels voor een periode. Overuren worden per volledige ISO-week bepaald; daarom worden
    registraties van de hele eerste en laatste week geladen en daarna gefilterd."""
    ws = start - timedelta(days=start.weekday())
    we = end + timedelta(days=6 - end.weekday())
    entries = load_entries(db, ws, we, **kw)
    emps = {e.id: e for e in db.query(Employee).all()}
    rates = db.query(PayRate).all()
    wages = db.query(WageHistory).all()
    rows = calc.entry_rows(entries, emps, rates, wages)
    s, e = start.isoformat(), end.isoformat()
    rows = [r for r in rows if s <= r["datum"] <= e]
    shifts = {sh.id: sh for sh in db.query(Shift).filter(Shift.date >= start, Shift.date <= end)}
    for r in rows:
        sh = shifts.get(r["shift_id"])
        if sh:
            r["gepland_start"], r["gepland_eind"] = sh.start, sh.end
            r["gepland_uren"] = calc.q2(calc.planned_minutes(sh) / 60)
    return rows


def notify(db: Session, title: str, body: str = "", employee_id: int | None = None, user_id: int | None = None, link: str = ""):
    db.add(Notification(title=title[:200], body=body, employee_id=employee_id, user_id=user_id, link=link))
    db.commit()
    hub.publish("melding", employee_id=employee_id, user_id=user_id)


def anomalies(db: Session, d_from: date, d_to: date) -> list[dict]:
    cfg = reg_settings(db)
    out = []
    forgotten_h = float(cfg.get("vergeten_uitklokken_na_uren", 14))
    for e in db.query(TimeEntry).filter(TimeEntry.end_at.is_(None)).all():
        hrs = (now() - e.start_at).total_seconds() / 3600
        if hrs >= forgotten_h:
            out.append({"soort": "vergeten_uitklokken", "ernst": "hoog", "entry_id": e.id, "employee_id": e.employee_id,
                        "medewerker": e.employee.name, "tekst": f"Nog ingeklokt sinds {e.start_at.astimezone(TZ):%d-%m %H:%M} ({hrs:.0f} uur)"})
    rows = compute(db, d_from, d_to)
    pause_after = float(cfg.get("pauze_waarschuwing_na_uren", 5.5))
    pause_min = int(cfg.get("pauze_minimaal_minuten", 30))
    for r in rows:
        if r["lopend"]:
            continue
        if r["uren"] > pause_after and r["pauze_min"] < pause_min:
            out.append({"soort": "pauze", "ernst": "middel", "entry_id": r["id"], "employee_id": r["employee_id"],
                        "medewerker": r["medewerker"], "tekst": f"{r['datum']}: {r['uren']:.2f} uur gewerkt met {r['pauze_min']} min pauze (Arbeidstijdenwet: minimaal {pause_min} min bij meer dan {pause_after} uur)"})
        if r["uren"] > 12:
            out.append({"soort": "lange_dienst", "ernst": "middel", "entry_id": r["id"], "employee_id": r["employee_id"],
                        "medewerker": r["medewerker"], "tekst": f"{r['datum']}: dienst van {r['uren']:.2f} uur (Arbeidstijdenwet: max. 12 uur per dienst)"})
        if r.get("gepland_uren") is not None and abs(r["uren"] - r["gepland_uren"]) >= 1:
            out.append({"soort": "afwijking_planning", "ernst": "laag", "entry_id": r["id"], "employee_id": r["employee_id"],
                        "medewerker": r["medewerker"], "tekst": f"{r['datum']} {r['object']}: {r['uren']:.2f} uur gewerkt, {r['gepland_uren']:.2f} gepland"})
        if r.get("location_check") == "buiten":
            pass
    for e in db.query(TimeEntry).filter(TimeEntry.work_date >= d_from, TimeEntry.work_date <= d_to,
                                        TimeEntry.location_check == "buiten").all():
        out.append({"soort": "buiten_locatie", "ernst": "middel", "entry_id": e.id, "employee_id": e.employee_id,
                    "medewerker": e.employee.name, "tekst": f"{e.work_date}: in-/uitgeklokt op {e.start_distance_m or e.end_distance_m} m van {e.location.name}"})
    for e in db.query(TimeEntry).filter(TimeEntry.status == "ingediend").all():
        out.append({"soort": "handmatig_te_beoordelen", "ernst": "laag", "entry_id": e.id, "employee_id": e.employee_id,
                    "medewerker": e.employee.name, "tekst": f"Handmatige uren {e.work_date} wachten op goedkeuring"})
    return out


def live_board(db: Session) -> dict:
    """Realtime overzicht van vandaag. Uitsluitend gebaseerd op registraties en planning (geen locatievolging)."""
    cfg = reg_settings(db)
    late_min = int(cfg.get("te_laat_na_minuten", 5))
    today = datetime.now(TZ).date()
    nowl = datetime.now(TZ)
    shifts = (db.query(Shift).filter(Shift.date == today, Shift.status == "gepubliceerd").all())
    entries = load_entries(db, today, today)
    active = {e.employee_id: e for e in db.query(TimeEntry).filter(TimeEntry.end_at.is_(None)).all()}
    by_emp: dict[int, list] = {}
    for e in entries:
        by_emp.setdefault(e.employee_id, []).append(e)
    people = []
    seen = set()
    for emp in db.query(Employee).filter(Employee.active.is_(True)).order_by(Employee.name):
        my_shifts = [s for s in shifts if s.employee_id == emp.id]
        cur = active.get(emp.id)
        done = [e for e in by_emp.get(emp.id, []) if e.end_at]
        if cur:
            on_break = any(b.end_at is None for b in cur.breaks)
            st = "pauze" if on_break else "aan_het_werk"
        elif done:
            st = "uitgeklokt"
        elif my_shifts:
            first = min(my_shifts, key=lambda s: s.start)
            st = "te_laat" if nowl > calc.shift_start_dt(first) + timedelta(minutes=late_min) else "nog_niet_ingeklokt"
        else:
            continue
        seen.add(emp.id)
        people.append({"employee_id": emp.id, "naam": emp.name, "personeelsnummer": emp.personnel_number, "status": st,
                       "locatie": (cur.location.name if cur else (done[-1].location.name if done else my_shifts[0].location.name)),
                       "klant": (cur or (done[-1] if done else None)).location.customer.name if (cur or done) else my_shifts[0].location.customer.name,
                       "sinds": cur.start_at.astimezone(TZ).isoformat() if cur else None,
                       "werk_gedaan": sum(full_checklist(cur, None).values()) if cur else 0,
                       "werk_totaal": len(cur.location.checklist or []) if cur else 0,
                       "gepland": [f"{s.start}-{s.end} {s.location.name}" for s in my_shifts]})
    open_shifts = db.query(Shift).filter(Shift.date >= today, Shift.date <= today + timedelta(days=14),
                                         Shift.employee_id.is_(None), Shift.status != "geannuleerd").order_by(Shift.date, Shift.start).all()
    counts = {k: sum(1 for p in people if p["status"] == k) for k in ("aan_het_werk", "pauze", "uitgeklokt", "te_laat", "nog_niet_ingeklokt")}
    return {"datum": today.isoformat(), "personen": people, "telling": counts,
            "open_diensten": [{"id": s.id, "datum": s.date.isoformat(), "tijd": f"{s.start}-{s.end}", "locatie": s.location.name,
                               "klant": s.location.customer.name} for s in open_shifts]}


def emp_or_404(db: Session, eid: int) -> Employee:
    e = db.get(Employee, eid)
    if not e:
        raise HTTPException(404, "Medewerker niet gevonden")
    return e


def loc_or_404(db: Session, lid: int) -> Location:
    loc = db.get(Location, lid)
    if not loc:
        raise HTTPException(404, "Locatie niet gevonden")
    return loc


def customer_or_404(db: Session, cid: int) -> Customer:
    c = db.get(Customer, cid)
    if not c:
        raise HTTPException(404, "Klant niet gevonden")
    return c
