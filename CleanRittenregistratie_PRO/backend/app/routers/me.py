"""Chauffeurs-app: ritten starten/stoppen, km-foto's met OCR-voorstel, GPS alleen tijdens een actieve zakelijke rit,
kosten met bon, favorieten, voertuigdocumenten inzien, offline synchronisatie en de koppeling met Tijdregistratie."""
import json
from datetime import date, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import ocr, tijd
from ..core.audit import get_setting, log
from ..core.db import TZ, get_db, now
from ..core.files import file_response, save_bytes
from ..core.models import StoredFile, User
from ..core.security import require
from ..models import ClientAction, Driver, Expense, Favorite, Notification, Place, Trip, TripStop, Vehicle, VehicleDocument
from ..services import (active_trip, add_points, cfg, end_trip, get_or_404, gps_allowed, last_km, start_trip,
                        summary, trip_types)

router = APIRouter(prefix="/api/me", tags=["chauffeur"])


def me_driver(user: User = Depends(require("eigen")), db: Session = Depends(get_db)) -> Driver:
    if not user.person_id:
        raise HTTPException(403, "Uw account is nog niet aan een bestuurder gekoppeld. Neem contact op met kantoor.")
    d = db.get(Driver, user.person_id)
    if not d or not d.active:
        raise HTTPException(403, "Bestuurder niet actief")
    return d


def trip_view(db: Session, t: Trip | None) -> dict | None:
    if not t:
        return None
    return {"id": t.id, "ritnummer": t.number, "status": t.status, "soort": t.kind, "fiscaal": t.fiscal,
            "voertuig": {"id": t.vehicle.id, "kenteken": t.vehicle.plate, "naam": f"{t.vehicle.brand} {t.vehicle.model}".strip()},
            "start": t.start_at.astimezone(TZ).isoformat(), "eind": t.end_at.astimezone(TZ).isoformat() if t.end_at else None,
            "beginstand": t.start_km, "eindstand": t.end_km, "van": t.start_address, "naar": t.end_address,
            "doel": t.purpose, "klant": t.customer, "gps": t.gps_enabled, "waarschuwingen": t.warnings or [],
            "stops": [{"adres": s.address, "tijd": s.at.astimezone(TZ).isoformat()} for s in db.query(TripStop).filter_by(trip_id=t.id)],
            "automatisch": t.auto, "via": t.via, "km": t.km, "gps_km": t.gps_km,
            "km_bron": {"begin": t.start_km_source, "eind": t.end_km_source},
            "tijdelijke_stops": t.temp_stops, "stilstand_min": t.temp_stop_min, "open_vragen": t.confirm or [],
            "van_plaats_id": t.start_place_id, "naar_plaats_id": t.end_place_id,
            "van_plaats": _place_name(db, t.start_place_id), "naar_plaats": _place_name(db, t.end_place_id)}


def _place_name(db: Session, pid: int | None) -> str | None:
    p = db.get(Place, pid) if pid else None
    return p.name if p else None


def my_vehicles(db: Session, d: Driver) -> list[Vehicle]:
    vs = db.query(Vehicle).filter_by(active=True).order_by(Vehicle.plate).all()
    return sorted(vs, key=lambda v: (v.driver_id != d.id, v.plate))


@router.get("/status")
def status(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    t = active_trip(db, d.id)
    today = now().astimezone(TZ).date()
    s = summary(db, today.replace(day=1), today, driver_id=d.id)
    g = cfg(db, "gps")
    return {"bestuurder": {"id": d.id, "naam": d.name}, "actief": trip_view(db, t),
            "voertuigen": [{"id": v.id, "kenteken": v.plate, "naam": f"{v.brand} {v.model}".strip(), "vast": v.driver_id == d.id,
                            "laatste_km": last_km(db, v), "geen_prive": v.no_private_use} for v in my_vehicles(db, d)],
            "ritsoorten": [{**x, "gps_mogelijk": gps_allowed(db, x)} for x in trip_types(db)],
            "gps": {"modus": g.get("modus"), "interval": int(g.get("interval_seconden", 30)), "bewaar_dagen": int(get_setting(db, "bewaartermijnen", {}).get("gps_routes", 90))},
            "ocr": ocr.status()["beschikbaar"], "tijd_koppeling": tijd.enabled(db), "kaart": cfg(db, "kaart"),
            "maand": {"km": s["km"], "zakelijk_km": s["zakelijk_km"], "prive_km": s["prive_km"], "ritten": s["aantal_ritten"]}}


@router.post("/odometer-photo")
async def odometer_photo(vehicle_id: int = Form(...), photo: UploadFile = File(...), d: Driver = Depends(me_driver),
                         user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    """Slaat de foto versleuteld op en geeft het OCR-VOORSTEL terug. De chauffeur bevestigt of corrigeert de waarde."""
    v = get_or_404(db, Vehicle, vehicle_id, "Voertuig")
    data = await photo.read()
    f = save_bytes(db, data, photo.filename or "kmstand.jpg", "km_foto", d.id, "kmstand", user.email, photo.content_type,
                   commit=False)
    if not f.mime.startswith("image/"):
        db.rollback()
        raise HTTPException(415, "Alleen een foto is toegestaan")
    lk = last_km(db, v)
    try:
        res = ocr.read_odometer(data, last_km=lk, max_jump=int(cfg(db, "kmstand").get("max_km_per_rit", 1500)) * 2)
    except ocr.OcrUnavailable as e:
        res = {"km_totaal": None, "zekerheid": 0, "kandidaten": [], "waarschuwingen": [{"code": "geen_ocr", "niveau": "waarschuwing", "tekst": str(e) + " Vul de km-stand zelf in."}]}
    except Exception:
        res = {"km_totaal": None, "zekerheid": 0, "kandidaten": [], "waarschuwingen": [{"code": "onleesbaar", "niveau": "waarschuwing", "tekst": "De foto kon niet worden gelezen. Vul de km-stand zelf in."}]}
    f.note = json.dumps({"km_totaal": res.get("km_totaal"), "zekerheid": res.get("zekerheid")})
    db.commit()
    return {"file_id": f.id, "laatste_km": lk, **res}


def _photo(db: Session, file_id: int | None, d: Driver) -> StoredFile | None:
    if not file_id:
        return None
    f = db.get(StoredFile, file_id)
    if not f or f.owner_type != "km_foto" or f.owner_id != d.id:
        raise HTTPException(404, "Foto niet gevonden of al gebruikt")
    return f


class StartIn(BaseModel):
    vehicle_id: int
    kind: str
    km: int = Field(ge=0, le=2_000_000)
    address: str = Field(min_length=1, max_length=300)
    purpose: str = ""
    customer: str = ""
    gps: bool = False
    photo_id: int | None = None
    at: datetime | None = None
    client_id: str | None = None  # offline: uniek id per actie


class StopIn(BaseModel):
    km: int = Field(ge=0, le=2_000_000)
    address: str = Field(min_length=1, max_length=300)
    private_detour_km: int = Field(0, ge=0)
    route_deviation: str = ""
    note: str = ""
    photo_id: int | None = None
    at: datetime | None = None
    client_id: str | None = None


def _once(db, d, cid, kind):
    if cid:
        done = db.get(ClientAction, cid)
        if done:
            return done.result
    return None


@router.post("/trips/start")
def trip_start(body: StartIn, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    prev = _once(db, d, body.client_id, "start")
    if prev:
        return {**prev, "dubbel": True}
    v = get_or_404(db, Vehicle, body.vehicle_id, "Voertuig")
    t = start_trip(db, d, v, body.kind, body.km, body.address, user.email, body.purpose, body.customer, body.gps,
                   body.at, _photo(db, body.photo_id, d), source="offline" if body.at else "app")
    res = {"trip_id": t.id, "ritnummer": t.number}
    if body.client_id:
        db.add(ClientAction(id=body.client_id, driver_id=d.id, kind="start", result=res))
        db.commit()
    log(db, user.email, "rit_gestart", "trip", t.id, after={"voertuig": v.plate, "km": body.km, "soort": body.kind, "gps": t.gps_enabled})
    return {**res, "rit": trip_view(db, t)}


@router.post("/trips/stop")
def trip_stop(body: StopIn, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    prev = _once(db, d, body.client_id, "stop")
    if prev:
        return {**prev, "dubbel": True}
    t = active_trip(db, d.id)
    if not t:
        raise HTTPException(409, "Er is geen actieve rit")
    t = end_trip(db, t, body.km, body.address, user.email, body.private_detour_km, body.route_deviation, body.note,
                 body.at, _photo(db, body.photo_id, d))
    res = {"trip_id": t.id, "ritnummer": t.number, "km": t.km}
    if body.client_id:
        db.add(ClientAction(id=body.client_id, driver_id=d.id, kind="stop", result=res))
        db.commit()
    log(db, user.email, "rit_beeindigd", "trip", t.id, after={"km": body.km, "afstand": t.km})
    return {**res, "rit": trip_view(db, t), "waarschuwingen": t.warnings}


@router.post("/trips/cancel")
def trip_cancel(d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    t = active_trip(db, d.id)
    if not t:
        raise HTTPException(409, "Er is geen actieve rit")
    if (now() - t.start_at).total_seconds() > 900:
        raise HTTPException(409, "Annuleren kan alleen binnen 15 minuten na de start; beëindig de rit of vraag kantoor")
    t.status = "geannuleerd"
    db.commit()
    log(db, user.email, "rit_geannuleerd", "trip", t.id)
    return {"ok": True}


class Points(BaseModel):
    points: list[dict] = Field(max_length=2000)


@router.post("/trips/points")
def trip_points(body: Points, d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    ok, skipped = add_points(db, active_trip(db, d.id), body.points, "app")
    return {"opgeslagen": ok, "genegeerd": skipped}


class StopAdd(BaseModel):
    address: str = Field(min_length=1, max_length=300)
    note: str = ""


@router.post("/trips/stops")
def trip_add_stop(body: StopAdd, d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    t = active_trip(db, d.id)
    if not t:
        raise HTTPException(409, "Er is geen actieve rit")
    db.add(TripStop(trip_id=t.id, address=body.address, note=body.note))
    db.commit()
    return trip_view(db, t)


@router.get("/trips")
def my_trips(d_from: date, d_to: date, d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    s = summary(db, d_from, d_to, driver_id=d.id)
    return {k: s[k] for k in ("ritten", "km", "zakelijk_km", "prive_km", "vergoeding", "onbelast", "belast", "aantal_ritten")}


@router.get("/favorites")
def favorites(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    q = db.query(Favorite).filter((Favorite.driver_id.is_(None)) | (Favorite.driver_id == d.id)).order_by(Favorite.name)
    return [f.to_dict() for f in q]


class FavIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    address: str = Field(min_length=1, max_length=300)


@router.post("/favorites")
def add_favorite(body: FavIn, d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    f = Favorite(driver_id=d.id, name=body.name, address=body.address)
    db.add(f)
    db.commit()
    return f.to_dict()


@router.delete("/favorites/{fid}")
def del_favorite(fid: int, d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    f = get_or_404(db, Favorite, fid, "Favoriet")
    if f.driver_id != d.id:
        raise HTTPException(403, "Alleen uw eigen favorieten kunt u verwijderen")
    db.delete(f)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ kosten met bon
@router.post("/receipt-scan")
async def receipt_scan(photo: UploadFile = File(...), d: Driver = Depends(me_driver), user: User = Depends(require("eigen")),
                       db: Session = Depends(get_db)):
    data = await photo.read()
    f = save_bytes(db, data, photo.filename or "bon.jpg", "bon_foto", d.id, "bon", user.email, photo.content_type, commit=False)
    res = {"velden": {}, "waarschuwingen": []}
    if f.mime.startswith("image/"):
        try:
            res = ocr.read_receipt(data)
        except ocr.OcrUnavailable as e:
            res["waarschuwingen"].append({"code": "geen_ocr", "niveau": "waarschuwing", "tekst": str(e) + " Vul de bon zelf in."})
        except Exception:
            res["waarschuwingen"].append({"code": "onleesbaar", "niveau": "waarschuwing", "tekst": "Bon niet leesbaar; vul zelf in."})
    f.note = json.dumps(res["velden"])
    db.commit()
    return {"file_id": f.id, **res}


class ExpenseIn(BaseModel):
    vehicle_id: int | None = None
    expense_date: date
    category: str = Field(pattern="^(brandstof|laden|parkeren|tol|wassen|onderhoud|reparatie|banden|overig)$")
    amount: float = Field(gt=0, le=100000)
    vat: float = Field(0, ge=0)
    liters: float | None = Field(None, ge=0)
    odometer: int | None = Field(None, ge=0)
    supplier: str = ""
    payment: str = Field("tankpas", pattern="^(tankpas|zelf_betaald|factuur)$")
    file_id: int | None = None
    note: str = ""


@router.post("/expenses")
def add_expense(body: ExpenseIn, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    if body.vat > body.amount:
        raise HTTPException(422, "Btw kan niet hoger zijn dan het bedrag")
    if body.expense_date > now().astimezone(TZ).date():
        raise HTTPException(422, "Datum ligt in de toekomst")
    ocr_fields = {}
    if body.file_id:
        f = db.get(StoredFile, body.file_id)
        if not f or f.owner_type != "bon_foto" or f.owner_id != d.id:
            raise HTTPException(404, "Bon niet gevonden")
        try:
            ocr_fields = json.loads(f.note or "{}")
        except ValueError:
            ocr_fields = {}
    t = active_trip(db, d.id)
    e = Expense(**body.model_dump(exclude={"file_id"}), driver_id=d.id, trip_id=t.id if t else None,
                file_id=body.file_id, ocr=ocr_fields, created_by=user.email)
    db.add(e)
    db.flush()
    if body.file_id:
        f.owner_type, f.owner_id = "expense", e.id
    db.commit()
    log(db, user.email, "kosten_ingediend", "expense", e.id, after={"bedrag": body.amount, "soort": body.category})
    return e.to_dict()


@router.get("/expenses")
def my_expenses(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    return [e.to_dict() for e in db.query(Expense).filter_by(driver_id=d.id).order_by(Expense.expense_date.desc()).limit(200)]


# ------------------------------------------------------------------ documenten (inzien, bv. verzekeringsbewijs bij schade)
@router.get("/vehicles/{vid}/documents")
def vehicle_docs(vid: int, d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    v = get_or_404(db, Vehicle, vid, "Voertuig")
    t = active_trip(db, d.id)
    if v.driver_id != d.id and not (t and t.vehicle_id == v.id):
        raise HTTPException(403, "Alleen documenten van uw eigen voertuig of het voertuig van uw actieve rit")
    return [x.to_dict() for x in db.query(VehicleDocument).filter_by(vehicle_id=v.id).filter(
        VehicleDocument.kind.in_(["verzekering", "kentekenbewijs", "lease", "schade", "overig"]))]


@router.get("/vehicles/{vid}/documents/{doc_id}/file")
def vehicle_doc_file(vid: int, doc_id: int, d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    vehicle_docs(vid, d, db)
    doc = get_or_404(db, VehicleDocument, doc_id, "Document")
    if doc.vehicle_id != vid or not doc.file_id:
        raise HTTPException(404, "Geen bestand")
    return file_response(get_or_404(db, StoredFile, doc.file_id, "Bestand"))


# ------------------------------------------------------------------ koppeling Tijdregistratie
@router.get("/tijd/status")
def tijd_status(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    if not tijd.enabled(db) or not d.personnel_number:
        return {"gekoppeld": False}
    st = tijd.request(db, "GET", f"/status/{d.personnel_number}")
    locs = tijd.request(db, "GET", "/locations")
    return {"gekoppeld": True, **st, "locaties": locs}


class TijdIn(BaseModel):
    location_id: int


@router.post("/tijd/clock-in")
def tijd_clock_in(body: TijdIn, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    """Na een rit: inklokken bij de klant. Niet tijdens een actieve rit (reistijd en werktijd gescheiden)."""
    if active_trip(db, d.id):
        raise HTTPException(409, "Beëindig eerst de rit; reistijd en werktijd worden apart geregistreerd")
    if not d.personnel_number:
        raise HTTPException(409, "Geen personeelsnummer ingesteld voor deze bestuurder")
    last = db.query(Trip).filter_by(driver_id=d.id, status="afgerond").order_by(Trip.end_at.desc()).first()
    res = tijd.request(db, "POST", "/clock-in", {"personeelsnummer": d.personnel_number, "location_id": body.location_id,
                                                  "ritnummer": last.number if last else ""})
    if last:
        last.time_entry_ref = str(res.get("entry_id", ""))
        db.commit()
    log(db, user.email, "ingeklokt_via_tijd", "trip", last.id if last else None, after=res)
    return res


@router.post("/tijd/clock-out")
def tijd_clock_out(d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    res = tijd.request(db, "POST", "/clock-out", {"personeelsnummer": d.personnel_number})
    log(db, user.email, "uitgeklokt_via_tijd", "driver", d.id, after=res)
    return res


@router.get("/notifications")
def notifications(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    return [n.to_dict() for n in db.query(Notification).filter_by(driver_id=d.id).order_by(Notification.id.desc()).limit(100)]


@router.post("/notifications/read")
def notifications_read(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    db.query(Notification).filter_by(driver_id=d.id, read_at=None).update({"read_at": now()})
    db.commit()
    return {"ok": True}
