"""Medewerkersportaal: in- en uitklokken, pauze, taken, QR-codes en uren ter goedkeuring."""
import re
import secrets
from collections import Counter
from datetime import date, datetime, time, timedelta
from io import BytesIO

from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import LOGO_PATH, settings
from ..core import TZ, get_setting, log, today
from ..models import ActivityLog, ClockSession, Customer, Employee, Location, Shift, TimeEntry, now
from . import documents, planning, projects  # documents registreert het lettertype

MAX_HOURS = 14  # zelfde grens als bij handmatig ingevoerde uren
LONG_HOURS = 12


class ClockError(ValueError):
    """Bevat een code die het portaal in de taal van de medewerker toont."""


def open_session(db: Session, employee_id: int) -> ClockSession | None:
    return db.query(ClockSession).filter_by(open_key=employee_id).first()


def known_locations(db: Session, employee_id: int) -> list[Location]:
    """Objecten waar deze medewerker de afgelopen drie maanden werkte of staat ingepland."""
    since = today() - timedelta(days=90)
    ids = {i for (i,) in db.query(TimeEntry.location_id).filter(TimeEntry.employee_id == employee_id, TimeEntry.date >= since)}
    ids |= {i for (i,) in db.query(Shift.location_id).filter(Shift.employee_id == employee_id, Shift.date >= since,
                                                             Shift.status == "definitief")}
    return db.query(Location).filter(Location.id.in_(ids), Location.active.is_(True)).order_by(Location.name).all()


def by_token(db: Session, token: str) -> Location:
    loc = db.query(Location).filter_by(clock_token=token, active=True).first() if token else None
    if not loc:
        raise ClockError("qr_onbekend")
    return loc


def distance(loc: Location, lat: float | None, lng: float | None, accuracy: float | None) -> int | None:
    """Kleinst mogelijke afstand in meters: de meetonnauwkeurigheid telt in het voordeel van de medewerker."""
    if loc.lat is None or loc.lng is None or lat is None or lng is None:
        return None
    straight = planning.haversine_km((loc.lat, loc.lng), (lat, lng)) / 1.3 * 1000  # zonder omrijfactor
    return max(0, round(straight - (accuracy or 0)))


def clock_in(db: Session, emp: Employee, shift_id: int | None, location_id: int | None, qr: str | None, pos: tuple) -> ClockSession:
    if open_session(db, emp.id):
        raise ClockError("al_ingeklokt")
    shift = None
    if qr:
        loc, method = by_token(db, qr), "qr"
    elif get_setting(db, "inklokken")["qr_verplicht"]:
        raise ClockError("qr_nodig")
    elif shift_id:
        shift = db.query(Shift).filter_by(id=shift_id, employee_id=emp.id, date=today(), status="definitief").first()
        if not shift:
            raise ClockError("dienst_onbekend")
        loc, method = db.get(Location, shift.location_id), "rooster"
    else:
        loc = next((x for x in known_locations(db, emp.id) if x.id == location_id), None)
        if not loc:
            raise ClockError("locatie_onbekend")
        method = "zelf_gekozen"
    if not shift:  # hoort er vandaag een nog niet geklokte dienst bij dit object?
        used = {i for (i,) in db.query(ClockSession.shift_id).filter(ClockSession.employee_id == emp.id, ClockSession.shift_id.isnot(None))}
        shift = next((s for s in planning.employee_day_shifts(db, emp.id, today())
                      if s.location_id == loc.id and s.status == "definitief" and s.id not in used), None)
    s = ClockSession(employee_id=emp.id, open_key=emp.id, location_id=loc.id, shift_id=shift.id if shift else None, method=method,
                     start_distance_m=distance(loc, *pos),
                     tasks=[{"ruimte": t.get("ruimte", ""), "taak": t.get("taak", ""), "klaar": False} for t in projects.work_program(db, loc)])
    db.add(s)
    try:
        db.commit()
    except IntegrityError:  # twee keer tegelijk op de knop gedrukt
        db.rollback()
        raise ClockError("al_ingeklokt")
    return s


def toggle_break(db: Session, s: ClockSession, on: bool) -> None:
    if on and not s.break_start:
        s.break_start = now()
    elif not on and s.break_start:
        s.break_minutes += (now() - s.break_start).total_seconds() / 60
        s.break_start = None
    db.commit()


def clock_out(db: Session, s: ClockSession, end: datetime | None = None, pos: tuple = (None, None, None), note: str = "",
              by: str | None = None) -> TimeEntry | None:
    end = end or now()
    if not s.started_at < end <= now():
        raise ClockError("eindtijd_onjuist")
    if s.break_start:  # nog op pauze: die telt tot het uitklokken
        s.break_minutes += max(0, (end - s.break_start).total_seconds() / 60)
        s.break_start = None
    hours = round((end - s.started_at).total_seconds() / 3600 - s.break_minutes / 60, 2)
    if hours < 0:
        db.rollback()
        raise ClockError("eindtijd_onjuist")
    if hours > MAX_HOURS:
        db.rollback()
        raise ClockError("te_lang")
    # Voorwaardelijk sluiten: bij twee gelijktijdige verzoeken ontstaan de uren maar één keer
    if not db.query(ClockSession).filter_by(id=s.id, open_key=s.employee_id).update({"open_key": None}, synchronize_session=False):
        db.rollback()
        raise ClockError("niet_ingeklokt")
    s.ended_at, s.open_key, s.ended_by, s.note = end, None, by, note.strip()[:1000]
    s.end_distance_m = distance(db.get(Location, s.location_id), *pos)
    entry = None
    if hours >= 0.02:  # per ongeluk in- en uitgeklokt: geen uren
        a, b = s.started_at.astimezone(TZ), end.astimezone(TZ)
        text = f"Geklokt {a:%H:%M}-{b:%H:%M}" + (f", pauze {round(s.break_minutes)} min" if s.break_minutes >= 1 else "")
        entry = TimeEntry(employee_id=s.employee_id, location_id=s.location_id, date=a.date(), hours=hours, status="ingediend",
                          note=text + (f". {s.note}" if s.note else ""))
        db.add(entry)
        db.flush()
        s.time_entry_id = entry.id
    db.commit()
    return entry


def end_from_clock(s: ClockSession, t: time) -> datetime:
    """Vergeten uit te klokken: de eerstvolgende keer dat het na het begin zo laat was."""
    a = s.started_at.astimezone(TZ)
    end = datetime.combine(a.date(), t, TZ)
    return end if end > a else datetime.combine(a.date() + timedelta(days=1), t, TZ)


def manual_entry(db: Session, emp: Employee, location_id: int, d: date, start: time, end: time, pause: int, reason: str) -> TimeEntry:
    if not reason.strip():
        raise ClockError("reden_nodig")
    if location_id not in {l.id for l in known_locations(db, emp.id)}:
        raise ClockError("locatie_onbekend")
    a = datetime.combine(d, start, TZ)
    b = datetime.combine(d + timedelta(days=end <= start), end, TZ)  # eindtijd na middernacht
    if d < today() - timedelta(days=31) or b > now():
        raise ClockError("datum_onjuist")
    hours = round((b.timestamp() - a.timestamp()) / 3600 - pause / 60, 2)
    if pause < 0 or not 0 < hours <= MAX_HOURS:
        raise ClockError("uren_onjuist")
    if db.query(TimeEntry).filter(TimeEntry.employee_id == emp.id, TimeEntry.location_id == location_id, TimeEntry.date == d,
                                  TimeEntry.status != "afgekeurd").first():
        raise ClockError("al_uren")
    t = TimeEntry(employee_id=emp.id, location_id=location_id, date=d, hours=hours, status="ingediend",
                  note=f"Zelf ingevuld {start:%H:%M}-{end:%H:%M}" + (f", pauze {pause} min" if pause else "") + f". {reason.strip()[:500]}")
    db.add(t)
    db.commit()
    return t


def flags(cfg: dict, s: ClockSession | None, t: TimeEntry | None = None) -> list[str]:
    out = []
    if s:
        far = max(s.start_distance_m or 0, s.end_distance_m or 0)
        if far > cfg["max_afstand_m"]:
            out.append(f"{far / 1000:.1f} km van het object".replace(".", ","))
        if ((s.ended_at or now()) - s.started_at).total_seconds() / 3600 > LONG_HOURS:
            out.append("langer dan 12 uur")
        if s.ended_by:
            out.append("eindtijd zelf ingevuld" if s.ended_by == "medewerker" else "uitgeklokt door kantoor")
        if not s.shift_id:
            out.append("niet ingeroosterd")
    elif t and t.note.startswith("Zelf ingevuld"):
        out.append("zelf ingevuld")
    return out


def live(db: Session) -> dict:
    """Wie werkt er nu, en wie had al moeten beginnen."""
    cfg, t, local = get_setting(db, "inklokken"), today(), datetime.now(TZ)
    emps = {e.id: e for e in db.query(Employee)}
    locs = {l.id: l for l in db.query(Location)}
    busy = db.query(ClockSession).filter(ClockSession.open_key.isnot(None)).order_by(ClockSession.started_at).all()
    today_sessions = db.query(ClockSession).filter(ClockSession.started_at >= datetime.combine(t, time(), TZ)).all()
    done = {(s.employee_id, s.location_id) for s in today_sessions + busy}
    done |= {(e, l) for e, l in db.query(TimeEntry.employee_id, TimeEntry.location_id).filter(TimeEntry.date == t)}
    late, planned = [], []
    for s in db.query(Shift).filter(Shift.date == t, Shift.status == "definitief", Shift.employee_id.isnot(None)).order_by(Shift.start_time):
        if (s.employee_id, s.location_id) in done or planning.is_absent(db, s.employee_id, t):
            continue
        row = {"shift_id": s.id, "medewerker": emps[s.employee_id].name, "telefoon": emps[s.employee_id].phone, "object": locs[s.location_id].name,
               "tijd": f"{s.start_time:%H:%M}-{s.end_time:%H:%M}"}
        (late if datetime.combine(t, s.start_time, TZ) + timedelta(minutes=15) < local else planned).append(row)
    return {"bezig": [{"id": s.id, "medewerker": emps[s.employee_id].name, "object": locs[s.location_id].name, "start": s.started_at.isoformat(),
                       "pauze_sinds": s.break_start.isoformat() if s.break_start else None, "pauze_minuten": round(s.break_minutes, 1),
                       "manier": s.method, "taken_klaar": sum(1 for x in s.tasks if x["klaar"]), "taken": len(s.tasks), "signalen": flags(cfg, s)}
                      for s in busy],
            "te_laat": late, "straks": planned, "klaar": len([s for s in today_sessions if s.ended_at])}


def times(db: Session, rows: list[TimeEntry]) -> dict[int, dict]:
    """Begin- en eindtijd per urenregel. Zonder kloktijd de tijd uit het rooster, met bron 'rooster', zodat het verschil zichtbaar blijft."""
    ses = {s.time_entry_id: s for s in db.query(ClockSession).filter(ClockSession.time_entry_id.in_([t.id for t in rows]))}
    plan: dict[tuple, list[Shift]] = {}
    if rows:
        days = [t.date for t in rows]
        for s in db.query(Shift).filter(Shift.date >= min(days), Shift.date <= max(days), Shift.status == "definitief"):
            plan.setdefault((s.employee_id, s.location_id, s.date), []).append(s)
    out = {}
    for t in rows:
        s, own = ses.get(t.id), re.match(r"Zelf ingevuld (\d\d:\d\d)-(\d\d:\d\d)(?:, pauze (\d+) min)?", t.note or "")
        shifts = plan.get((t.employee_id, t.location_id, t.date), [])
        a = b = src = pause = None
        if s:
            a, b, src, pause = f"{s.started_at.astimezone(TZ):%H:%M}", f"{s.ended_at.astimezone(TZ):%H:%M}", "geklokt", round(s.break_minutes)
        elif own:
            a, b, src, pause = own[1], own[2], "zelf", int(own[3] or 0)
        elif len(shifts) == 1:  # bij twee diensten op één dag is niet te zeggen welke het was
            a, b, src = f"{shifts[0].start_time:%H:%M}", f"{shifts[0].end_time:%H:%M}", "rooster"
        out[t.id] = {"in": a, "uit": b, "pauze": pause, "tijdbron": src}
    return out


METHODS = {"qr": "Geklokt met QR-code", "rooster": "Geklokt vanuit het rooster", "zelf_gekozen": "Geklokt, object zelf gekozen"}
MARGIN = 0.25  # uur: kleinere verschillen met de planning zijn geen afwijking


def labels(rows) -> dict[int, str]:
    """Namen per id. Bij gelijke namen komt het nummer erachter, anders tellen twee personen of objecten als één."""
    rows = [(r.id, r.name) for r in rows]
    seen = Counter(n.casefold().strip() for _, n in rows)
    return {i: f"{n} (nr. {i})" if seen[n.casefold().strip()] > 1 else n for i, n in rows}


def planned(db: Session, rows: list[TimeEntry], ses: dict[int, ClockSession]) -> dict[int, float]:
    """Geplande uren per urenregel. Iedere dienst telt één keer; is niet te zeggen welke dienst erbij hoort, dan niets."""
    if not rows:
        return {}
    days = [t.date for t in rows]
    shifts = {s.id: s for s in db.query(Shift).filter(Shift.date >= min(days), Shift.date <= max(days), Shift.status == "definitief").order_by(Shift.start_time)}
    out, loose = {}, {}
    for t in rows:
        if t.status == "afgekeurd":
            continue
        s = shifts.pop(ses[t.id].shift_id, None) if t.id in ses else None
        if s:
            out[t.id] = planning.shift_hours(s)
        else:
            loose.setdefault((t.employee_id, t.location_id, t.date), []).append(t.id)
    rest: dict[tuple, list[float]] = {}
    for s in shifts.values():
        rest.setdefault((s.employee_id, s.location_id, s.date), []).append(planning.shift_hours(s))
    for key, ids in loose.items():
        plan = rest.get(key, [])
        if len(ids) == 1 and plan:
            out[ids[0]] = round(sum(plan), 2)
        elif len(ids) == len(plan):
            out.update(zip(ids, plan))
    return out


def deviations(t: dict) -> list[str]:
    """Alleen waarschuwingen: er wordt nooit iets aangepast."""
    nl, out = lambda v: f"{v:.2f}".replace(".", ","), []
    calc = t["geklokt"]
    if t["tijdbron"] == "zelf":
        a, b = (int(x[:2]) * 60 + int(x[3:]) for x in (t["in"], t["uit"]))
        calc = round(((b - a) % 1440 - t["pauze"]) / 60, 2)
    if calc is not None and t["gecorrigeerd"] is None and abs(calc - t["uren"]) > 0.02:
        out.append(f"begin, einde en pauze geven {nl(calc)} uur, geregistreerd is {nl(t['uren'])} uur")
    if t["gepland"] is not None and abs(t["uren"] - t["gepland"]) > MARGIN:
        out.append(f"{nl(abs(t['uren'] - t['gepland']))} uur {'meer' if t['uren'] > t['gepland'] else 'minder'} dan gepland")
    return out


def hours(db: Session, start: date, end: date) -> list[dict]:
    """Alle urenregels in de periode. Het scherm en iedere export gebruiken deze regels."""
    cfg = get_setting(db, "inklokken")
    emps, custs = labels(db.query(Employee)), labels(db.query(Customer))
    places = db.query(Location).all()
    locs, owner = labels(places), {l.id: l.customer_id for l in places}
    rows = db.query(TimeEntry).filter(TimeEntry.date >= start, TimeEntry.date <= end).order_by(TimeEntry.date, TimeEntry.id).all()
    ids = {t.id for t in rows}
    ses = {s.time_entry_id: s for s in db.query(ClockSession).filter(ClockSession.time_entry_id.in_(ids))}
    fixed = {l.entity_id for l in db.query(ActivityLog).filter(ActivityLog.action == "uren_aangepast", ActivityLog.entity == "timeentry") if l.entity_id in ids}
    clocked, plan, out = times(db, rows), planned(db, rows, ses), []
    for t in rows:
        s, own = ses.get(t.id), clocked[t.id]
        r = {**own, "week": t.date.isocalendar().week, "id": t.id, "datum": t.date.isoformat(), "employee_id": t.employee_id,
             "medewerker": emps.get(t.employee_id, ""), "object": locs.get(t.location_id, ""), "location_id": t.location_id,
             "customer_id": owner.get(t.location_id), "klant": custs.get(owner.get(t.location_id), ""),
             "uren": round(t.hours, 2), "status": t.status, "notitie": t.note, "signalen": flags(cfg, s, t),
             "taken": s.tasks if s else [], "manier": s.method if s else None, "extern": bool(t.external_id),
             "methode": METHODS.get(s.method, "Geklokt") if s else "Ingevuld door de medewerker" if own["tijdbron"] == "zelf"
             else "Clean Tijdregistratie" if t.external_id else "Ingevoerd zonder klok",
             "gepland": plan.get(t.id), "gecorrigeerd": round(t.hours, 2) if t.id in fixed else None,
             "geklokt": round((s.ended_at - s.started_at).total_seconds() / 3600 - s.break_minutes / 60, 2) if s else None}
        out.append({**r, "afwijkingen": deviations(r)})
    return out


def token_for(db: Session, loc: Location, renew: bool = False) -> str:
    if renew or not loc.clock_token:
        loc.clock_token = secrets.token_urlsafe(16)
        db.commit()
    return loc.clock_token


def qr_poster(db: Session, locs: list[Location]) -> bytes:
    """Per object een A4 met QR-code. Werkt met de gewone camera van de telefoon."""
    buf = BytesIO()
    c = Canvas(buf, pagesize=A4)
    c.setTitle("QR-codes om in te klokken")
    w, h = A4
    for loc in locs:
        c.setFillColor(HexColor("#13517C"))
        c.rect(0, h - 62 * mm, w, 62 * mm, stroke=0, fill=1)
        white = LOGO_PATH.with_name("clean-schoonmaakbedrijf-logo-wit.png")
        if white.exists():
            c.drawImage(str(white), w / 2 - 38 * mm, h - 38 * mm, 76 * mm, 30 * mm, mask="auto", preserveAspectRatio=True)
        c.setFillColor(HexColor("#FFFFFF"))
        c.setFont("Tekst-Bold", 22)
        c.drawCentredString(w / 2, h - 53 * mm, "In- en uitklokken")
        qr = QrCodeWidget(f"{settings.public_url.rstrip('/')}/mijn-werk?qr={token_for(db, loc)}", barLevel="M")
        x0, y0, x1, y1 = qr.getBounds()
        size = 112 * mm
        d = Drawing(size, size, transform=[size / (x1 - x0), 0, 0, size / (y1 - y0), 0, 0])
        d.add(qr)
        d.drawOn(c, w / 2 - size / 2, 88 * mm)
        c.setFillColor(HexColor("#0F2233"))
        name = loc.name
        size_pt = 24
        while c.stringWidth(name, "Tekst-Bold", size_pt) > w - 30 * mm and size_pt > 9:
            size_pt -= 1
        c.setFont("Tekst-Bold", size_pt)
        c.drawCentredString(w / 2, 72 * mm, name)
        c.setFont("Tekst", 13)
        c.drawCentredString(w / 2, 63 * mm, ", ".join(x for x in (loc.address, loc.city) if x))
        c.drawCentredString(w / 2, 45 * mm, "1. Open de camera van uw telefoon    2. Richt op de code    3. Tik op Inklokken")
        c.setFont("Tekst", 9)
        c.drawCentredString(w / 2, 20 * mm, "Clean Schoonmaakbedrijf B.V. - Laan van Vollenhove 2081, Zeist - 030-2378037")
        c.showPage()
    c.save()
    return buf.getvalue()


def adjust(db: Session, t: TimeEntry, hours: float, reason: str, actor: str) -> None:
    old, t.hours = t.hours, round(hours, 2)
    t.note = f"{t.note}. Aangepast van {old:g} naar {t.hours:g} uur: {reason.strip()[:300]}".lstrip(". ")
    db.commit()
    log(db, actor, "uren_aangepast", "timeentry", t.id, {"oud": old, "nieuw": t.hours})
