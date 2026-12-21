"""Chauffeurs-app: automatische rittenregistratie. De telefoon detecteert (web/src/auto/detector.ts) en stuurt
gebeurtenissen; de server controleert alles opnieuw en slaat op. Elke gebeurtenis heeft een uniek client_id zodat
offline verzamelde gebeurtenissen na herstel van de verbinding precies één keer worden verwerkt."""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import autotrips as A, tijd
from ..core.audit import log
from ..core.db import TZ, get_db, now
from ..core.models import User
from ..core.security import require
from ..models import PLACE_CATEGORIES, ClientAction, Driver, Place, PlannedVisit, Trip, VehicleLink
from ..services import _reading, active_trip, add_points, check_end_km, errors, get_or_404
from .me import _photo, me_driver, trip_view

router = APIRouter(prefix="/api/me", tags=["automatisch"])


@router.get("/auto")
def auto_config(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    a = A.acfg(db)
    vs = A.allowed_vehicles(db, d)
    links = db.query(VehicleLink).filter(VehicleLink.vehicle_id.in_([v.id for v in vs])).all() if vs else []
    today = now().astimezone(TZ).date()
    plan = db.query(PlannedVisit).filter(PlannedVisit.visit_date == today,
                                         (PlannedVisit.driver_id.is_(None)) | (PlannedVisit.driver_id == d.id)).all()
    fixed = next((v.id for v in vs if v.driver_id == d.id), None)
    return {
        "toegestaan": bool(a.get("toegestaan", True)), "aan": bool(d.auto_enabled and d.auto_consent_at),
        "toestemming_op": d.auto_consent_at.isoformat() if d.auto_consent_at else None,
        "toestemming_versie": A.CONSENT_VERSION, "toestemming_tekst": A.CONSENT_TEXT,
        "config": A.detector_config(db), "vast_voertuig": fixed,
        "voertuigen": [{"id": v.id, "kenteken": v.plate, "naam": f"{v.brand} {v.model}".strip(), "geen_prive": v.no_private_use,
                        "koppelingen": [{"soort": l.kind, "id": l.identifier, "naam": l.label} for l in links if l.vehicle_id == v.id]}
                       for v in vs],
        "plaatsen": [A.place_dict(p) for p in A.places_for(db, d)],
        "planning": [{"place_id": p.place_id, "van": p.start_time, "tot": p.end_time} for p in plan],
        "inklok_vraag": bool(a.get("inklok_vraag", True)) and tijd.enabled(db) and bool(d.personnel_number),
        "live_dashboard": bool(a.get("live_dashboard", True)),
    }


class ConsentIn(BaseModel):
    aan: bool
    versie: str = ""


@router.post("/auto/consent")
def auto_consent(body: ConsentIn, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    if body.aan:
        if not A.acfg(db).get("toegestaan", True):
            raise HTTPException(403, "Automatische rittenregistratie is door de beheerder uitgezet")
        if body.versie != A.CONSENT_VERSION:
            raise HTTPException(409, "Lees de actuele uitleg en bevestig opnieuw")
        d.auto_enabled, d.auto_consent_at, d.auto_consent_version = True, now(), A.CONSENT_VERSION
    else:
        d.auto_enabled = False
        A.set_live(db, d, "uit")
    db.commit()
    log(db, user.email, "automatisch_aan" if body.aan else "automatisch_uit", "driver", d.id,
        after={"versie": d.auto_consent_version})
    return {"aan": d.auto_enabled, "toestemming_op": d.auto_consent_at.isoformat() if d.auto_consent_at else None}


class AutoEvent(BaseModel):
    client_id: str = Field(min_length=8, max_length=64)
    kind: str = Field(pattern="^(start|end|discard)$")
    at: float  # ms sinds 1970 (UTC): moment van vertrek of van stilstaan
    lat: float | None = None
    lon: float | None = None
    vehicle_id: int | None = None
    via: str = ""
    private: bool = False
    dist_km: float = Field(0, ge=0, le=2000)
    temp_stops: int = Field(0, ge=0)
    temp_stop_min: int = Field(0, ge=0)
    warnings: list[str] = Field(default_factory=list, max_length=20)
    reason: str = ""
    points: list[dict] = Field(default_factory=list, max_length=5000)


@router.post("/auto/events")
def auto_event(ev: AutoEvent, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    done = db.get(ClientAction, ev.client_id)
    if done:
        return {**done.result, "dubbel": True}
    A.require_enabled(db, d)
    at = A._ms(ev.at)
    if at > now() + timedelta(minutes=2):
        raise HTTPException(422, "Tijdstip ligt in de toekomst")
    res: dict
    if ev.kind == "start":
        cur = active_trip(db, d.id)
        if cur:
            raise HTTPException(409, f"Er loopt al een rit ({cur.number}); een nieuwe rit start pas na het einde")
        v = A.check_vehicle(db, d, ev.vehicle_id)
        t = A.auto_start(db, d, v, at, ev.lat, ev.lon, ev.via, ev.warnings, ev.private, user.email)
        if ev.points and not ev.private:
            add_points(db, t, ev.points, "app")
        res = {"trip_id": t.id, "ritnummer": t.number}
        log(db, user.email, "rit_auto_gestart", "trip", t.id, after={"voertuig": v.plate, "via": ev.via, "prive": ev.private})
        if not ev.private:
            A.set_live(db, d, "onderweg", ev.lat, ev.lon, at=at)
    else:
        t = active_trip(db, d.id)
        if not t or not t.auto:
            raise HTTPException(409, "Er is geen actieve automatische rit")
        if ev.points and t.fiscal == "zakelijk":
            add_points(db, t, ev.points, "app")
        if ev.kind == "discard":
            A.auto_discard(db, t, ev.reason or "te_kort", user.email)
            res = {"trip_id": t.id, "vervallen": True}
            log(db, user.email, "rit_auto_vervallen", "trip", t.id, after={"reden": ev.reason})
        else:
            if at < t.start_at:
                raise HTTPException(422, "Aankomsttijd ligt vóór de vertrektijd")
            A.auto_end(db, t, at, ev.lat, ev.lon, ev.dist_km, ev.temp_stops, ev.temp_stop_min, ev.warnings, user.email)
            res = {"trip_id": t.id, "ritnummer": t.number, "km": t.km}
            log(db, user.email, "rit_auto_beeindigd", "trip", t.id, after={"km": t.km, "plaats": t.end_place_id})
            place = db.get(Place, t.end_place_id) if t.end_place_id else None
            if t.fiscal == "zakelijk":
                A.set_live(db, d, "bij_klant" if place else "geparkeerd", ev.lat, ev.lon, at=at, place_id=place.id if place else None)
            else:
                A.set_live(db, d, "geparkeerd")
            if place and place.tijd_location_id and t.fiscal == "zakelijk" and A.acfg(db).get("inklok_vraag", True):
                res["inklokken"] = {"location_id": place.tijd_location_id, "naam": place.name}
    db.add(ClientAction(id=ev.client_id, driver_id=d.id, kind=f"auto_{ev.kind}", result=res))
    db.commit()
    return {**res, "rit": trip_view(db, db.get(Trip, res["trip_id"]))}


class LiveIn(BaseModel):
    status: str
    lat: float | None = None
    lon: float | None = None
    speed_kmh: float | None = None
    place_id: int | None = None
    problem: str = ""
    at: float | None = None


@router.post("/auto/live")
def auto_live(body: LiveIn, d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    if not d.auto_enabled:
        raise HTTPException(403, "Automatische rittenregistratie staat uit")
    A.set_live(db, d, body.status, body.lat, body.lon, body.speed_kmh, A._ms(body.at) if body.at else None, body.place_id, body.problem)
    return {"ok": True}


# ------------------------------------------------------------------ open vragen na een rit
@router.get("/auto/open")
def open_questions(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    rows = db.query(Trip).filter(Trip.driver_id == d.id, Trip.auto.is_(True), Trip.status == "afgerond").order_by(Trip.end_at.desc()).limit(100).all()
    return [trip_view(db, t) for t in rows if t.confirm]


class ConfirmIn(BaseModel):
    code: str = Field(pattern="^(klant|adres|locatie|vervoermiddel)$")
    place_id: int | None = None
    ja: bool | None = None
    naam: str = Field("", max_length=200)
    categorie: str = "klant"
    bedrijf: str = Field("", max_length=200)
    objectnummer: str = Field("", max_length=40)
    overslaan: bool = False


@router.post("/trips/{tid}/confirm")
def confirm(tid: int, body: ConfirmIn, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    t = get_or_404(db, Trip, tid, "Rit")
    if t.driver_id != d.id:
        raise HTTPException(403, "Niet uw rit")
    items = list(t.confirm or [])
    item = next((c for c in items if c["code"] == body.code), None)
    if not item:
        raise HTTPException(409, "Deze vraag staat niet (meer) open")
    before = {"klant": t.customer, "naar": t.end_address, "plaats": t.end_place_id, "status": t.status}
    if body.code == "vervoermiddel":
        if body.ja is None:
            raise HTTPException(422, "Antwoord ja of nee")
        if not body.ja:
            t.status = "geannuleerd"
            t.note = "Geen autorit volgens de bestuurder (automatisch geregistreerd)"
    elif body.code == "klant":
        allowed = {c["id"] for c in item.get("kandidaten", [])}
        if body.place_id not in allowed:
            raise HTTPException(422, "Kies een van de voorgestelde klanten")
        p = db.get(Place, body.place_id)
        t.end_place_id, t.end_address = p.id, (p.address or t.end_address)[:300]
        if p.category == "klant" and t.fiscal == "zakelijk":
            t.customer = (p.company or p.name)[:200]
            t.purpose = f"Klantbezoek {p.name}"[:300]
    elif not body.overslaan:  # adres of locatie benoemen
        if body.categorie not in PLACE_CATEGORIES:
            raise HTTPException(422, "Onbekende categorie")
        if not body.naam.strip() or t.end_lat is None:
            raise HTTPException(422, "Geef een naam op")
        known = not t.end_address.startswith("Coördinaten")
        p = Place(name=body.naam.strip(), category=body.categorie, company=body.bedrijf, object_number=body.objectnummer,
                  lat=t.end_lat, lon=t.end_lon, source="app", created_by=user.email,
                  driver_id=d.id if body.categorie in ("prive", "favoriet") else None, visits=1, last_visit=t.end_at)
        if known:
            p.street = t.end_address[:200]
        db.add(p)
        db.flush()
        t.end_place_id = p.id
        if not known:
            t.end_address = f"{p.name} ({t.end_lat:.5f}, {t.end_lon:.5f})"[:300]
        if p.category == "klant" and t.fiscal == "zakelijk":
            t.customer = (p.company or p.name)[:200]
            t.purpose = t.purpose or f"Klantbezoek {p.name}"[:300]
    t.confirm = [c for c in items if c["code"] != body.code]
    db.commit()
    log(db, user.email, "rit_bevestigd", "trip", t.id, before=before,
        after={"vraag": body.code, "klant": t.customer, "naar": t.end_address, "plaats": t.end_place_id, "status": t.status})
    return trip_view(db, t)


class OdoIn(BaseModel):
    km: int = Field(ge=0, le=2_000_000)
    photo_id: int | None = None


@router.post("/trips/{tid}/odometer")
def measured_end(tid: int, body: OdoIn, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    """Afgelezen eindstand bij een automatische rit (vervangt de berekende). Alleen voor de laatste rit van het voertuig."""
    t = get_or_404(db, Trip, tid, "Rit")
    if t.driver_id != d.id or t.status != "afgerond":
        raise HTTPException(403, "Alleen bij uw eigen, afgeronde rit")
    newer = db.query(Trip).filter(Trip.vehicle_id == t.vehicle_id, Trip.status.in_(["afgerond", "actief"]), Trip.start_at > t.start_at).first()
    if newer:
        raise HTTPException(409, "Er is al een latere rit met dit voertuig; laat kantoor de km-stand corrigeren")
    photo = _photo(db, body.photo_id, d)
    ws = check_end_km(db, t, body.km, t.end_at, photo.sha256 if photo else "")
    if errors(ws):
        raise HTTPException(422, errors(ws)[0]["tekst"])
    before = {"eindstand": t.end_km, "bron": t.end_km_source}
    t.end_km, t.end_km_source = body.km, "gemeten"
    t.warnings = [w for w in (t.warnings or []) if w.get("code") != "km_berekend" or "Eindstand" not in w.get("tekst", "")] + ws
    _reading(db, t.vehicle, t, "eind", body.km, photo, user.email, ws)
    db.commit()
    log(db, user.email, "kmstand_afgelezen", "trip", t.id, before=before, after={"eindstand": t.end_km, "bron": "gemeten"})
    return trip_view(db, t)


# ------------------------------------------------------------------ eigen locaties
@router.get("/places")
def my_places(d: Driver = Depends(me_driver), db: Session = Depends(get_db)):
    return [A.place_dict(p) for p in A.places_for(db, d)]


@router.delete("/places/{pid}")
def delete_my_place(pid: int, d: Driver = Depends(me_driver), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    p = get_or_404(db, Place, pid, "Locatie")
    if p.driver_id != d.id:
        raise HTTPException(403, "Alleen uw eigen (privé) locaties kunt u verwijderen")
    db.delete(p)
    db.commit()
    log(db, user.email, "locatie_verwijderd", "place", pid)
    return {"ok": True}
