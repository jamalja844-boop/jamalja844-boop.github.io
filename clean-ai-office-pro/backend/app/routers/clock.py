"""Medewerkersportaal (/api/mijn: alleen eigen gegevens) en het kantoorgedeelte van inklokken en uren (/api/klok)."""
import secrets
from datetime import date, datetime, time, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..core import TZ, get_setting, log, notify, put_setting, today
from ..db import get_db
from ..models import Absence, ClockSession, Employee, Location, Shift, TimeEntry, User, now
from ..security import current_user, has_scope, hash_password, require
from ..services import clock, hours_report, planning

router = APIRouter(prefix="/api", tags=["inklokken"])
staff, admin, hr = require("personeel:basis"), require("administratie"), require("hr")

NL = {"al_ingeklokt": "Er loopt al een dienst voor deze medewerker", "niet_ingeklokt": "Deze dienst is al uitgeklokt",
      "eindtijd_onjuist": "De eindtijd moet na het begin liggen en mag niet in de toekomst zijn",
      "te_lang": f"Meer dan {clock.MAX_HOURS} uur kan niet. Vul de echte eindtijd in."}


def me(u: User = Depends(current_user), db: Session = Depends(get_db)) -> Employee:
    e = db.get(Employee, u.employee_id) if u.role == "medewerker" and u.employee_id else None
    if not e or not e.active:
        raise HTTPException(403, "Dit account hoort niet bij een actieve medewerker")
    return e


def running(db: Session, e: Employee) -> ClockSession:
    s = clock.open_session(db, e.id)
    if not s:
        raise HTTPException(400, "niet_ingeklokt")
    return s


def attempt(fn, *args, texts: dict | None = None, **kw):
    try:
        return fn(*args, **kw)
    except clock.ClockError as x:
        raise HTTPException(400, (texts or {}).get(str(x), str(x)))


# ------------------------------------------------------------------ portaal van de medewerker
class Position(BaseModel):
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)
    nauwkeurigheid: float | None = Field(None, ge=0, le=2000)

    def tuple(self) -> tuple:
        return self.lat, self.lng, self.nauwkeurigheid


def loc_out(l: Location) -> dict:
    return {"id": l.id, "naam": l.name, "adres": ", ".join(x for x in (l.address, l.city) if x)}


@router.get("/mijn/overzicht")
def overview(e: Employee = Depends(me), db: Session = Depends(get_db)):
    t, cfg = today(), get_setting(db, "inklokken")
    locs = {l.id: l for l in db.query(Location)}
    shifts = db.query(Shift).filter(Shift.employee_id == e.id, Shift.status == "definitief", Shift.date >= t,
                                    Shift.date <= t + timedelta(days=14)).order_by(Shift.date, Shift.start_time).all()
    clocked = {i for (i,) in db.query(ClockSession.shift_id).filter(ClockSession.employee_id == e.id, ClockSession.shift_id.isnot(None),
                                                                    ClockSession.ended_at.isnot(None))}
    s = clock.open_session(db, e.id)
    return {"naam": e.name, "taal": e.language, "nu": now().isoformat(), "vandaag": t.isoformat(),
            "qr_verplicht": cfg["qr_verplicht"], "locatie_vragen": cfg["locatie_vragen"],
            "diensten": [{"id": x.id, "datum": x.date.isoformat(), "start": f"{x.start_time:%H:%M}", "eind": f"{x.end_time:%H:%M}",
                          "object": loc_out(locs[x.location_id]), "gedaan": x.id in clocked} for x in shifts],
            "locaties": [loc_out(l) for l in clock.known_locations(db, e.id)],
            "sessie": s and {"id": s.id, "object": loc_out(locs[s.location_id]), "start": s.started_at.isoformat(), "taken": s.tasks,
                             "pauze_sinds": s.break_start and s.break_start.isoformat(), "pauze_minuten": s.break_minutes},
            "verlof": [{k: v for k, v in a.to_dict().items() if k in ("id", "type", "start_date", "end_date", "status")}
                       for a in db.query(Absence).filter(Absence.employee_id == e.id, (Absence.end_date.is_(None)) | (Absence.end_date >= t - timedelta(days=30)))
                       .order_by(Absence.start_date.desc())]}


@router.get("/mijn/qr/{token}")
def qr_location(token: str, _: Employee = Depends(me), db: Session = Depends(get_db)):
    return loc_out(attempt(clock.by_token, db, token))


class ClockIn(Position):
    shift_id: int | None = None
    location_id: int | None = None
    qr: str | None = None


@router.post("/mijn/inklokken")
def clock_in(body: ClockIn, e: Employee = Depends(me), u: User = Depends(current_user), db: Session = Depends(get_db)):
    s = attempt(clock.clock_in, db, e, body.shift_id, body.location_id, body.qr, body.tuple())
    log(db, u.email, "ingeklokt", "clocksession", s.id)
    return {"id": s.id}


class BreakIn(BaseModel):
    aan: bool


@router.post("/mijn/pauze")
def take_break(body: BreakIn, e: Employee = Depends(me), db: Session = Depends(get_db)):
    clock.toggle_break(db, running(db, e), body.aan)
    return {"ok": True}


class TaskIn(BaseModel):
    nummer: int = Field(ge=0)
    klaar: bool


@router.post("/mijn/taken")
def tick(body: TaskIn, e: Employee = Depends(me), db: Session = Depends(get_db)):
    s = running(db, e)
    if body.nummer >= len(s.tasks):
        raise HTTPException(404, "Taak niet gevonden")
    s.tasks = [{**x, "klaar": body.klaar} if i == body.nummer else x for i, x in enumerate(s.tasks)]
    db.commit()
    return {"ok": True}


class ClockOut(Position):
    opmerking: str = Field("", max_length=1000)
    eindtijd: time | None = None  # vergeten uit te klokken


@router.post("/mijn/uitklokken")
def clock_out(body: ClockOut, e: Employee = Depends(me), u: User = Depends(current_user), db: Session = Depends(get_db)):
    s = running(db, e)
    end = clock.end_from_clock(s, body.eindtijd) if body.eindtijd else None
    t = attempt(clock.clock_out, db, s, end, body.tuple(), body.opmerking, "medewerker" if end else None)
    log(db, u.email, "uitgeklokt", "clocksession", s.id)
    return {"uren": t.hours if t else 0}


@router.get("/mijn/uren")
def my_hours(start: date, e: Employee = Depends(me), db: Session = Depends(get_db)):
    locs = {l.id: l.name for l in db.query(Location)}
    rows = db.query(TimeEntry).filter(TimeEntry.employee_id == e.id, TimeEntry.date >= start,
                                      TimeEntry.date < start + timedelta(days=7)).order_by(TimeEntry.date, TimeEntry.id).all()
    clocked = clock.times(db, rows)
    return {"regels": [{**clocked[t.id], "id": t.id, "datum": t.date.isoformat(), "object": locs.get(t.location_id), "uren": t.hours, "status": t.status,
                        "notitie": t.note} for t in rows],
            "totaal": round(sum(t.hours for t in rows if t.status != "afgekeurd"), 2), "contract": e.contract_hours_week}


class ManualIn(BaseModel):
    location_id: int
    datum: date
    start: time
    eind: time
    pauze: int = Field(0, ge=0, le=240)
    reden: str = Field(max_length=500)


@router.post("/mijn/uren")
def my_manual(body: ManualIn, e: Employee = Depends(me), u: User = Depends(current_user), db: Session = Depends(get_db)):
    t = attempt(clock.manual_entry, db, e, body.location_id, body.datum, body.start, body.eind, body.pauze, body.reden)
    log(db, u.email, "uren_ingediend", "timeentry", t.id)
    notify(db, f"Uren ter controle van {e.name}", f"Zelf ingevuld: {t.hours:g} uur op {t.date:%d-%m-%Y}.", link="/uren")
    return {"uren": t.hours}


class LeaveIn(BaseModel):
    type: str = Field(pattern="^(verlof|ziek)$")
    start: date
    eind: date | None = None


@router.post("/mijn/verlof")
def my_leave(body: LeaveIn, e: Employee = Depends(me), u: User = Depends(current_user), db: Session = Depends(get_db)):
    t = today()
    if (body.eind and body.eind < body.start) or body.start < t - timedelta(days=0 if body.type == "verlof" else 1) \
            or body.start > t + timedelta(days=730) or (body.type == "verlof" and not body.eind) or (body.type == "ziek" and body.start > t + timedelta(days=1)):
        raise HTTPException(400, "datum_onjuist")
    for a in db.query(Absence).filter(Absence.employee_id == e.id, Absence.status != "afgewezen", Absence.type == body.type):
        if (a.end_date is None or a.end_date >= body.start) and (body.eind is None or a.start_date <= body.eind):
            raise HTTPException(400, "al_gemeld")
    if body.type == "ziek":  # zelfde weg als een ziekmelding op kantoor: vervanging wordt voorgesteld, niet uitgevoerd
        planning.report_sick(db, e.id, body.start, body.eind, actor=u.email)
        return {"ok": True}
    a = Absence(employee_id=e.id, type="verlof", start_date=body.start, end_date=body.eind, status="aangevraagd")
    db.add(a)
    db.commit()
    log(db, u.email, "verlof_aangevraagd", "employee", e.id)
    notify(db, f"Verlofaanvraag van {e.name}", f"{body.start:%d-%m-%Y} t/m {body.eind:%d-%m-%Y}", link="/uren")
    return {"ok": True}


class LangIn(BaseModel):
    taal: str = Field(pattern="^(nl|en|ar|fr|de|es|tr|pl)$")


@router.post("/mijn/taal")
def my_language(body: LangIn, e: Employee = Depends(me), db: Session = Depends(get_db)):
    e.language = body.taal
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ kantoor
@router.get("/klok/nu")
def live(_: User = Depends(staff), db: Session = Depends(get_db)):
    return clock.live(db)


class CloseIn(BaseModel):
    datum: date
    tijd: time


@router.post("/klok/sessies/{sid}/uitklokken")
def close(sid: int, body: CloseIn, u: User = Depends(staff), db: Session = Depends(get_db)):
    s = db.get(ClockSession, sid)
    if not s or s.ended_at:
        raise HTTPException(404, NL["niet_ingeklokt"])
    attempt(clock.clock_out, db, s, datetime.combine(body.datum, body.tijd, TZ), by=u.email, texts=NL)
    log(db, u.email, "uitgeklokt_door_kantoor", "clocksession", s.id)
    return {"ok": True}


def span(start: date, end: date) -> tuple[date, date]:
    if not 0 <= (end - start).days <= 366:
        raise HTTPException(400, "Kies een geldige periode van maximaal een jaar")
    return start, end


@router.get("/klok/uren")
def hours(p: tuple = Depends(span), _: User = Depends(staff), db: Session = Depends(get_db)):
    return clock.hours(db, *p)


class AdjustIn(BaseModel):
    uren: float = Field(gt=0, le=clock.MAX_HOURS)
    reden: str = Field(min_length=3, max_length=300)


@router.post("/klok/uren/{tid}/aanpassen")
def adjust(tid: int, body: AdjustIn, u: User = Depends(admin), db: Session = Depends(get_db)):
    t = db.get(TimeEntry, tid)
    if not t:
        raise HTTPException(404, "Urenregel niet gevonden")
    if t.status != "ingediend" or t.external_id:
        raise HTTPException(400, "Alleen uren die nog op goedkeuring wachten kunt u aanpassen")
    clock.adjust(db, t, body.uren, body.reden, u.email)
    return {"ok": True}


class Choice(BaseModel):
    """Eén keuze voor scherm, totalen en export, zodat die altijd over dezelfde regels gaan."""
    start: date
    end: date
    medewerkers: list[int] = []
    klanten: list[int] = []
    objecten: list[int] = []
    statussen: list[Literal["ingediend", "goedgekeurd", "afgekeurd"]] = []
    omvang: Literal["gefilterd", "selectie", "alles"] = "gefilterd"
    regels: list[int] = []  # aangevinkte urenregels, alleen bij omvang 'selectie'


def chosen(db: Session, c: Choice) -> list[dict]:
    span(c.start, c.end)
    return hours_report.select(clock.hours(db, c.start, c.end), c)


@router.post("/klok/uren/overzicht")
def overview(c: Choice, u: User = Depends(staff), db: Session = Depends(get_db)):
    """Gefilterde regels voor de tabel, met per filter de keuzes."""
    span(c.start, c.end)
    data = clock.hours(db, c.start, c.end)
    return {"regels": hours_report.select(data, c), "keuzes": hours_report.options(db, data, c),
            "mag_beheren": has_scope(u, "administratie"), "rapporten": hours_report.catalog()}


@router.post("/klok/uren/totalen")
def hour_totals(c: Choice, _: User = Depends(staff), db: Session = Depends(get_db)):
    return hours_report.totals(chosen(db, c))


@router.post("/klok/uren/goedkeuren")
def approve_all(p: tuple = Depends(span), c: Choice | None = None, u: User = Depends(admin), db: Session = Depends(get_db)):
    """Alles zonder signaal of afwijking in één keer; de andere regels beoordeelt u zelf."""
    rows = chosen(db, c) if c else clock.hours(db, *p)
    ids = [r["id"] for r in rows if hours_report.ready(r)]
    n = db.query(TimeEntry).filter(TimeEntry.id.in_(ids), TimeEntry.status == "ingediend").update({"status": "goedgekeurd"}, synchronize_session=False)
    db.commit()
    log(db, u.email, "uren_goedgekeurd", "timeentry", details={"aantal": n, "van": str(p[0]), "tot": str(p[1])})
    return {"goedgekeurd": n}


class ExportIn(Choice):
    soort: Literal["xlsx", "pdf"]
    rapport: Literal["uitgebreid", "medewerker", "klant", "eenvoudig", "loon"] = "uitgebreid"
    kolommen: list[str] = []
    apart: Literal["", "medewerker", "klant", "object"] = ""


@router.post("/klok/uren/export")
def export_hours(c: ExportIn, u: User = Depends(admin), db: Session = Depends(get_db)):
    rows = chosen(db, c)
    if c.omvang == "selectie" and len(rows) != len(set(c.regels)):
        raise HTTPException(409, "De uren zijn intussen gewijzigd. Vernieuw de pagina en controleer uw selectie.")
    try:
        data, name, kind = hours_report.export(db, rows, c)
    except ValueError as x:
        raise HTTPException(400, str(x))
    log(db, u.email, "uren_geexporteerd", details={"van": str(c.start), "tot": str(c.end), "soort": c.soort, "rapport": c.rapport, "omvang": c.omvang, "regels": len(rows)})
    return Response(data, media_type=kind, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/klok/export")
def export(soort: Literal["xlsx", "pdf"], p: tuple = Depends(span), u: User = Depends(admin), db: Session = Depends(get_db)):
    """Bestaand adres: alle uren van de periode."""
    return export_hours(ExportIn(start=p[0], end=p[1], soort=soort), u, db)


@router.get("/klok/verlof")
def leave_requests(_: User = Depends(staff), db: Session = Depends(get_db)):
    names = {e.id: e.name for e in db.query(Employee)}
    return [{**a.to_dict(), "medewerker": names.get(a.employee_id)}
            for a in db.query(Absence).filter_by(status="aangevraagd").order_by(Absence.start_date)]


class ClockSettings(BaseModel):
    qr_verplicht: bool
    locatie_vragen: bool
    max_afstand_m: int = Field(ge=50, le=5000)


@router.get("/klok/objecten")
def locations(_: User = Depends(staff), db: Session = Depends(get_db)):
    host = settings.public_url.split("//")[-1].split(":")[0].split("/")[0]
    return {"adres": settings.public_url, "alleen_deze_pc": host in ("localhost", "127.0.0.1"), "instellingen": get_setting(db, "inklokken"),
            "objecten": [{**loc_out(l), "klant": l.customer.name if l.customer else "", "gps": l.lat is not None}
                         for l in db.query(Location).filter_by(active=True).order_by(Location.name)]}


@router.put("/klok/instellingen")
def save_settings(body: ClockSettings, u: User = Depends(admin), db: Session = Depends(get_db)):
    put_setting(db, "inklokken", body.model_dump())
    log(db, u.email, "instelling_gewijzigd", details={"sleutel": "inklokken"})
    return {"ok": True}


@router.get("/klok/qr")
def poster(location_id: int | None = None, _: User = Depends(staff), db: Session = Depends(get_db)):
    q = db.query(Location).filter_by(active=True).order_by(Location.name)
    locs = q.filter(Location.id == location_id).all() if location_id else q.all()
    if not locs:
        raise HTTPException(404, "Geen object gevonden")
    return Response(clock.qr_poster(db, locs), media_type="application/pdf")


@router.post("/klok/qr/{lid}/vernieuwen")
def renew(lid: int, u: User = Depends(admin), db: Session = Depends(get_db)):
    loc = db.get(Location, lid)
    if not loc:
        raise HTTPException(404, "Object niet gevonden")
    clock.token_for(db, loc, renew=True)
    log(db, u.email, "qr_vernieuwd", "location", lid)
    return {"ok": True}


@router.get("/klok/accounts")
def accounts(_: User = Depends(hr), db: Session = Depends(get_db)):
    users = {u.employee_id: u for u in db.query(User).filter_by(role="medewerker")}
    return [{"employee_id": e.id, "medewerker": e.name, "telefoon": e.phone, "email": users[e.id].email if e.id in users else e.email,
             "account": None if e.id not in users else "geblokkeerd" if not users[e.id].active
             else "nog niet ingelogd" if users[e.id].must_change_password else "actief"}
            for e in db.query(Employee).filter_by(active=True).order_by(Employee.name)]


class AccountIn(BaseModel):
    email: str = Field(max_length=200, pattern=r"^\s*[^@\s]+@[^@\s]+\.[^@\s]+\s*$")


@router.post("/klok/accounts/{eid}")
def make_account(eid: int, body: AccountIn, u: User = Depends(hr), db: Session = Depends(get_db)):
    """Maakt een account of geeft een nieuw tijdelijk wachtwoord. Het wachtwoord is alleen in dit antwoord te zien."""
    e = db.get(Employee, eid)
    if not e or not e.active:
        raise HTTPException(404, "Medewerker niet gevonden")
    email = body.email.lower().strip()
    x = db.query(User).filter_by(employee_id=eid, role="medewerker").first()
    other = db.query(User).filter(func.lower(User.email) == email).first()
    if other and other is not x:
        raise HTTPException(409, "Dit e-mailadres is al van een andere gebruiker")
    pw = "-".join("".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(4)) for _ in range(3))
    new = not x
    if new:
        x = User(name=e.name, role="medewerker", employee_id=eid)
        db.add(x)
    x.email, x.password_hash, x.must_change_password, x.active = email, hash_password(pw), True, True
    db.commit()
    log(db, u.email, "medewerkersaccount_gemaakt" if new else "tijdelijk_wachtwoord_gemaakt", "employee", eid)
    return {"email": email, "wachtwoord": pw, "adres": f"{settings.public_url.rstrip('/')}/mijn-werk"}


@router.post("/klok/accounts/{eid}/blokkeren")
def block(eid: int, u: User = Depends(hr), db: Session = Depends(get_db)):
    x = db.query(User).filter_by(employee_id=eid, role="medewerker").first()
    if not x:
        raise HTTPException(404, "Geen account gevonden")
    x.active = False
    db.commit()
    log(db, u.email, "medewerkersaccount_geblokkeerd", "employee", eid)
    return {"ok": True}
