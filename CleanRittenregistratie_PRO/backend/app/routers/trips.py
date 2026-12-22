"""Kantoor: dashboard, ritten (inzien, handmatig toevoegen, corrigeren met reden, goedkeuren), kosten."""
import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.audit import diff, log
from ..core.db import TZ, get_db, now
from ..core.files import file_response
from ..core.models import StoredFile, User
from ..core.security import client_ip, require
from ..models import Driver, Expense, Notification, OdometerReading, Trip, TripPoint, TripStop, Vehicle
from ..services import (cfg, check_end_km, check_start_km, errors, get_or_404, notify, reminders, summary, trip_row,
                        trip_type, trip_types)

router = APIRouter(prefix="/api", tags=["ritten"])


@router.get("/dashboard")
def dashboard(d_from: date, d_to: date, vehicle_id: int | None = None, driver_id: int | None = None,
              user: User = Depends(require("dashboard")), db: Session = Depends(get_db)):
    s = summary(db, d_from, d_to, vehicle_id, driver_id)
    per_day: dict = {}
    for r in s["ritten"]:
        x = per_day.setdefault(r["datum"], {"datum": r["datum"], "zakelijk_km": 0, "prive_km": 0})
        x["zakelijk_km"] += r["zakelijk_km"]
        x["prive_km"] += r["prive_km"]
    active = db.query(Trip).filter_by(status="actief").all()
    return {**{k: v for k, v in s.items() if k != "ritten"}, "per_dag": sorted(per_day.values(), key=lambda x: x["datum"]),
            "actieve_ritten": [{"id": t.id, "ritnummer": t.number, "bestuurder": t.driver.name, "voertuig": t.vehicle.plate,
                                "sinds": t.start_at.astimezone(TZ).isoformat(), "van": t.start_address, "gps": t.gps_enabled}
                               for t in active],
            "herinneringen": reminders(db)[:20],
            "open_kosten": db.query(Expense).filter_by(status="ingediend").count(),
            "voertuigen": db.query(Vehicle).filter_by(active=True).count()}


@router.get("/trip-types")
def types(user: User = Depends(require("ritten:lezen")), db: Session = Depends(get_db)):
    return trip_types(db)


@router.get("/trips")
def trips(d_from: date, d_to: date, vehicle_id: int | None = None, driver_id: int | None = None, status: str | None = None,
          user: User = Depends(require("ritten:lezen")), db: Session = Depends(get_db)):
    q = db.query(Trip).filter(Trip.trip_date >= d_from, Trip.trip_date <= d_to)
    if vehicle_id:
        q = q.filter(Trip.vehicle_id == vehicle_id)
    if driver_id:
        q = q.filter(Trip.driver_id == driver_id)
    if status:
        q = q.filter(Trip.status == status)
    return [{**trip_row(db, t), "goedgekeurd": t.approved} for t in q.order_by(Trip.start_at.desc()).limit(5000)]


@router.get("/trips/{tid}")
def trip(tid: int, user: User = Depends(require("ritten:lezen")), db: Session = Depends(get_db)):
    t = get_or_404(db, Trip, tid, "Rit")
    pts = db.query(TripPoint).filter_by(trip_id=tid).order_by(TripPoint.at).all()
    return {**t.to_dict(), "regel": trip_row(db, t), "voertuig": t.vehicle.plate, "bestuurder": t.driver.name,
            "punten": [[p.lat, p.lon] for p in pts], "punten_aantal": len(pts),
            "stops": [s.to_dict() for s in db.query(TripStop).filter_by(trip_id=tid).order_by(TripStop.at)],
            "km_standen": [r.to_dict() for r in db.query(OdometerReading).filter_by(trip_id=tid)],
            "kosten": [e.to_dict() for e in db.query(Expense).filter_by(trip_id=tid)], "kaart": cfg(db, "kaart")}


class ManualTrip(BaseModel):
    vehicle_id: int
    driver_id: int
    kind: str
    start_at: datetime
    end_at: datetime
    start_km: int = Field(ge=0)
    end_km: int = Field(ge=0)
    start_address: str = Field(min_length=1)
    end_address: str = Field(min_length=1)
    purpose: str = ""
    customer: str = ""
    private_detour_km: int = Field(0, ge=0)
    route_deviation: str = ""
    reason: str = Field(min_length=3, description="Waarom handmatig (bv. vergeten te registreren)")


@router.post("/trips")
def create_trip(body: ManualTrip, request: Request, user: User = Depends(require("ritten")), db: Session = Depends(get_db)):
    if body.end_at <= body.start_at:
        raise HTTPException(422, "Eindtijd moet na de starttijd liggen")
    v = get_or_404(db, Vehicle, body.vehicle_id, "Voertuig")
    d = get_or_404(db, Driver, body.driver_id, "Bestuurder")
    _overlap(db, v.id, d.id, body.start_at, body.end_at, None)
    if body.end_at > now():
        raise HTTPException(422, "Een handmatige rit moet in het verleden liggen")
    ttype = trip_type(db, body.kind)
    if ttype["fiscaal"] == "prive" and v.no_private_use:
        raise HTTPException(409, "Voor dit voertuig is een verklaring geen privégebruik")
    t = Trip(number=f"tmp-{uuid.uuid4().hex[:12]}", vehicle_id=v.id, driver_id=d.id, kind=body.kind, fiscal=ttype["fiscaal"],
             status="afgerond", trip_date=body.start_at.astimezone(TZ).date(), start_at=body.start_at, end_at=body.end_at,
             start_km=body.start_km, end_km=body.end_km, start_address=body.start_address, end_address=body.end_address,
             purpose=body.purpose, customer=body.customer, private_detour_km=body.private_detour_km,
             route_deviation=body.route_deviation, source="handmatig", note=f"Handmatig: {body.reason}")
    db.add(t)
    db.flush()
    db.refresh(t)
    ws = check_start_km(db, v, t.start_km, t.start_at, exclude=t.id) + check_end_km(db, t, t.end_km, t.end_at)
    if errors(ws) or t.private_detour_km > t.km:
        db.rollback()
        raise HTTPException(422, errors(ws)[0]["tekst"] if errors(ws) else "Privé-omrijkilometers zijn meer dan de ritafstand")
    t.warnings = ws
    t.number = f"R{t.trip_date.year}-{t.id:06d}"
    for kind, km in (("start", t.start_km), ("eind", t.end_km)):
        db.add(OdometerReading(vehicle_id=v.id, trip_id=t.id, kind=kind, km=km, warnings=[], created_by=user.email))
    db.commit()
    log(db, user.email, "rit_handmatig", "trip", t.id, after={"reden": body.reason, **trip_row(db, t)}, ip=client_ip(request))
    return trip_row(db, t)


def _overlap(db, vehicle_id, driver_id, start, end, exclude):
    q = db.query(Trip).filter(Trip.status == "afgerond", Trip.start_at < end, Trip.end_at > start,
                              (Trip.vehicle_id == vehicle_id) | (Trip.driver_id == driver_id))
    if exclude:
        q = q.filter(Trip.id != exclude)
    o = q.first()
    if o:
        raise HTTPException(409, f"Overlapt met rit {o.number} ({o.start_at.astimezone(TZ):%d-%m %H:%M}); dubbele registratie voorkomen")


class Correction(BaseModel):
    reason: str = Field(min_length=3)
    kind: str | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    start_km: int | None = Field(None, ge=0)
    end_km: int | None = Field(None, ge=0)
    start_address: str | None = None
    end_address: str | None = None
    purpose: str | None = None
    customer: str | None = None
    private_detour_km: int | None = Field(None, ge=0)
    route_deviation: str | None = None
    driver_id: int | None = None
    vehicle_id: int | None = None


@router.patch("/trips/{tid}")
def correct_trip(tid: int, body: Correction, request: Request, user: User = Depends(require("ritten")), db: Session = Depends(get_db)):
    """Correctie door kantoor. Reden verplicht; oud en nieuw komen in het logboek (correctiegeschiedenis)."""
    t = get_or_404(db, Trip, tid, "Rit")
    if t.status != "afgerond":
        raise HTTPException(409, "Alleen afgeronde ritten kunnen worden gecorrigeerd")
    before = trip_row(db, t)
    raw_before = t.to_dict()
    ch = body.model_dump(exclude_unset=True, exclude={"reason"})
    if "kind" in ch:
        t.fiscal = trip_type(db, ch["kind"])["fiscaal"]
    for k, v in ch.items():
        setattr(t, k, v)
    db.flush()
    db.refresh(t)
    if t.end_at <= t.start_at:
        db.rollback()
        raise HTTPException(422, "Eindtijd moet na de starttijd liggen")
    t.trip_date = t.start_at.astimezone(TZ).date()
    ws = check_start_km(db, t.vehicle, t.start_km, t.start_at, exclude=t.id) + check_end_km(db, t, t.end_km, t.end_at)
    if errors(ws):
        db.rollback()
        raise HTTPException(422, errors(ws)[0]["tekst"])
    if t.private_detour_km > t.km:
        db.rollback()
        raise HTTPException(422, "Privé-omrijkilometers kunnen niet meer zijn dan de ritafstand")
    _overlap(db, t.vehicle_id, t.driver_id, t.start_at, t.end_at, t.id)
    t.warnings, t.approved, t.approved_by = ws, False, ""
    db.commit()
    b, a = diff(raw_before, t.to_dict())
    log(db, user.email, "rit_gecorrigeerd", "trip", t.id, before={**b, "reden": body.reason}, after=a, ip=client_ip(request))
    notify(db, f"Rit {t.number} is gecorrigeerd", f"Reden: {body.reason}", driver_id=t.driver_id, link=f"rit-{t.id}")
    return {"voor": before, "na": trip_row(db, t)}


class Decide(BaseModel):
    ids: list[int]


@router.post("/trips/approve")
def approve(body: Decide, user: User = Depends(require("goedkeuren")), db: Session = Depends(get_db)):
    n = 0
    for t in db.query(Trip).filter(Trip.id.in_(body.ids), Trip.status == "afgerond"):
        t.approved, t.approved_by = True, user.email
        n += 1
    db.commit()
    log(db, user.email, "ritten_goedgekeurd", "trip", None, after={"ids": body.ids, "aantal": n})
    return {"goedgekeurd": n}


@router.post("/trips/{tid}/cancel")
def cancel(tid: int, reason: str, user: User = Depends(require("ritten")), db: Session = Depends(get_db)):
    t = get_or_404(db, Trip, tid, "Rit")
    if len(reason.strip()) < 3:
        raise HTTPException(422, "Reden is verplicht")
    old = t.status
    t.status = "geannuleerd"
    db.commit()
    log(db, user.email, "rit_geannuleerd", "trip", t.id, before={"status": old}, after={"reden": reason})
    return {"ok": True}


# ------------------------------------------------------------------ kosten
@router.get("/expenses")
def expenses(d_from: date, d_to: date, status: str | None = None, vehicle_id: int | None = None,
             user: User = Depends(require("kosten:lezen")), db: Session = Depends(get_db)):
    q = db.query(Expense).filter(Expense.expense_date >= d_from, Expense.expense_date <= d_to)
    if status:
        q = q.filter(Expense.status == status)
    if vehicle_id:
        q = q.filter(Expense.vehicle_id == vehicle_id)
    return [{**e.to_dict(), "voertuig": e.vehicle.plate if e.vehicle else "", "bestuurder": e.driver.name if e.driver else ""}
            for e in q.order_by(Expense.expense_date.desc())]


class ExpenseOffice(BaseModel):
    vehicle_id: int | None = None
    driver_id: int | None = None
    expense_date: date
    category: str = Field(pattern="^(brandstof|laden|parkeren|tol|wassen|onderhoud|reparatie|banden|verzekering|lease|belasting|overig)$")
    amount: float = Field(gt=0, le=1_000_000)
    vat: float = Field(0, ge=0)
    liters: float | None = None
    odometer: int | None = None
    supplier: str = ""
    payment: str = Field("factuur", pattern="^(tankpas|zelf_betaald|factuur)$")
    note: str = ""


@router.post("/expenses")
def add_expense(body: ExpenseOffice, user: User = Depends(require("kosten")), db: Session = Depends(get_db)):
    if body.vat > body.amount:
        raise HTTPException(422, "Btw kan niet hoger zijn dan het bedrag")
    e = Expense(**body.model_dump(), status="goedgekeurd", decided_by=user.email, created_by=user.email)
    db.add(e)
    db.commit()
    log(db, user.email, "kosten_toegevoegd", "expense", e.id, after={"bedrag": body.amount})
    return e.to_dict()


class ExpenseDecide(BaseModel):
    status: str = Field(pattern="^(goedgekeurd|afgewezen)$")
    note: str = ""
    amount: float | None = Field(None, gt=0)


@router.post("/expenses/{eid}/decide")
def decide_expense(eid: int, body: ExpenseDecide, user: User = Depends(require("kosten")), db: Session = Depends(get_db)):
    e = get_or_404(db, Expense, eid, "Kosten")
    before = e.to_dict()
    if body.status == "afgewezen" and not body.note.strip():
        raise HTTPException(422, "Geef een reden bij afwijzen")
    e.status, e.decided_by = body.status, user.email
    if body.amount is not None:
        e.amount = body.amount
    if body.note:
        e.note = (e.note + "\n" if e.note else "") + f"Kantoor: {body.note}"
    db.commit()
    b, a = diff(before, e.to_dict())
    log(db, user.email, f"kosten_{body.status}", "expense", e.id, before=b, after=a)
    if e.driver_id:
        notify(db, f"Uw kosten zijn {body.status}", f"€ {float(e.amount):.2f} {e.category} {e.expense_date:%d-%m-%Y}. {body.note}",
               driver_id=e.driver_id, link=f"kosten-{e.id}")
    return e.to_dict()


@router.get("/expenses/{eid}/file")
def expense_file(eid: int, user: User = Depends(require("kosten:lezen")), db: Session = Depends(get_db)):
    e = get_or_404(db, Expense, eid, "Kosten")
    if not e.file_id:
        raise HTTPException(404, "Geen bon")
    return file_response(get_or_404(db, StoredFile, e.file_id, "Bon"))


@router.get("/notifications")
def notifications(user: User = Depends(require("dashboard")), db: Session = Depends(get_db)):
    return [n.to_dict() for n in db.query(Notification).filter((Notification.user_id == user.id) | (
        (Notification.user_id.is_(None)) & (Notification.driver_id.is_(None)))).order_by(Notification.id.desc()).limit(100)]
