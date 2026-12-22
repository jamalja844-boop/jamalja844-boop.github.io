"""Kantoor: locatiedatabase (klanten, kantoor, leveranciers, tank-/laadstations …) met import uit Excel/CSV,
CLEAN TIJDREGISTRATIE PRO en CLEAN BUSINESS PRO, werkplanning, voertuigherkenning (Bluetooth/CarPlay/Android Auto),
toegestane bestuurders per voertuig en het live-dashboard. Privélocaties van bestuurders zijn hier nooit zichtbaar."""
import csv
import io
import re
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import autotrips as A, geocode, tijd
from ..core.audit import log
from ..core.db import TZ, get_db, now
from ..core.models import User
from ..core.security import require
from ..models import (PLACE_CATEGORIES, Driver, LiveState, Place, PlannedVisit, Trip, TripPoint, Vehicle, VehicleDriver,
                      VehicleLink)
from ..services import cfg, get_or_404, haversine_km

router = APIRouter(prefix="/api", tags=["locaties"])
TIME = r"^([01]\d|2[0-3]):[0-5]\d$|^$"
DAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"]


def _shared(q):
    return q.filter(Place.driver_id.is_(None), Place.category != "prive")


def _view(p: Place) -> dict:
    return {**A.place_dict(p), "straat": p.street, "huisnummer": p.house_number, "postcode": p.postcode, "plaats": p.city,
            "bron": p.source, "externe_id": p.external_ref, "actief": p.active, "bezoeken": p.visits,
            "laatste_bezoek": p.last_visit.isoformat() if p.last_visit else None, "bezoekdagen": p.visit_days or [],
            "bezoektijd": p.visit_start, "opmerking": p.note}


class PlaceIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    category: str = "klant"
    company: str = Field("", max_length=200)
    street: str = Field("", max_length=200)
    house_number: str = Field("", max_length=20)
    postcode: str = Field("", max_length=10)
    city: str = Field("", max_length=100)
    object_number: str = Field("", max_length=40)
    location_type: str = Field("", max_length=60)
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    radius_m: int | None = Field(None, ge=20, le=2000)
    tijd_location_id: int | None = None
    visit_days: list[int] = Field(default_factory=list)
    visit_start: str = Field("", pattern=TIME)
    active: bool = True
    note: str = ""
    zoek_coordinaten: bool = True


def _apply(db: Session, p: Place, body: PlaceIn):
    if body.category not in PLACE_CATEGORIES or body.category == "prive":
        raise HTTPException(422, "Kies een categorie (privélocaties legt de bestuurder zelf vast in de app)")
    if any(d not in range(7) for d in body.visit_days):
        raise HTTPException(422, "Bezoekdagen: 0 (ma) t/m 6 (zo)")
    for k, v in body.model_dump(exclude={"zoek_coordinaten"}).items():
        setattr(p, k, v)
    p.postcode = _pc(p.postcode)
    if (p.lat is None or p.lon is None) and body.zoek_coordinaten and p.address:
        found = geocode.forward(db, p.address)
        if found:
            p.lat, p.lon = found["lat"], found["lon"]


def _pc(v: str) -> str:
    v = (v or "").strip().upper().replace(" ", "")
    return f"{v[:4]} {v[4:]}" if re.fullmatch(r"\d{4}[A-Z]{2}", v) else (v or "")


@router.get("/places")
def places(q: str = "", category: str = "", user: User = Depends(require("locaties:lezen")), db: Session = Depends(get_db)):
    rows = _shared(db.query(Place))
    if category:
        rows = rows.filter(Place.category == category)
    if q:
        like = f"%{q}%"
        rows = rows.filter(or_(Place.name.ilike(like), Place.company.ilike(like), Place.street.ilike(like), Place.city.ilike(like),
                               Place.object_number.ilike(like), Place.postcode.ilike(like)))
    return [_view(p) for p in rows.order_by(Place.category, Place.name).limit(5000)]


@router.post("/places")
def add_place(body: PlaceIn, user: User = Depends(require("locaties")), db: Session = Depends(get_db)):
    p = Place(source="handmatig", created_by=user.email)
    _apply(db, p, body)
    db.add(p)
    db.commit()
    log(db, user.email, "locatie_toegevoegd", "place", p.id, after={"naam": p.name, "categorie": p.category})
    return _view(p)


@router.put("/places/{pid}")
def update_place(pid: int, body: PlaceIn, user: User = Depends(require("locaties")), db: Session = Depends(get_db)):
    p = get_or_404(db, Place, pid, "Locatie")
    if p.driver_id is not None or p.category == "prive":
        raise HTTPException(404, "Locatie niet gevonden")
    before = _view(p)
    _apply(db, p, body)
    db.commit()
    log(db, user.email, "locatie_gewijzigd", "place", p.id, before=before, after=_view(p))
    return _view(p)


@router.delete("/places/{pid}")
def delete_place(pid: int, bevestig: bool = False, user: User = Depends(require("locaties")), db: Session = Depends(get_db)):
    if not bevestig:
        raise HTTPException(428, "Bevestiging vereist (bevestig=true)")
    p = get_or_404(db, Place, pid, "Locatie")
    if p.driver_id is not None or p.category == "prive":
        raise HTTPException(404, "Locatie niet gevonden")
    db.delete(p)
    db.commit()
    log(db, user.email, "locatie_verwijderd", "place", pid, before={"naam": p.name})
    return {"ok": True}


# ------------------------------------------------------------------ import
ALIASES = {
    "name": ["naam", "locatie", "locatienaam", "objectnaam", "name", "omschrijving"],
    "company": ["klant", "klantnaam", "bedrijf", "bedrijfsnaam", "company", "relatie"],
    "street": ["adres", "straat", "straatnaam", "address", "street"],
    "house_number": ["huisnummer", "nr", "nummer", "huisnr", "house_number"],
    "postcode": ["postcode", "postal_code", "pc", "zip"],
    "city": ["plaats", "woonplaats", "stad", "city", "gemeente"],
    "object_number": ["objectnummer", "object", "objectnr", "object_nr", "object_number"],
    "location_type": ["type", "locatietype", "soort", "building_type", "objecttype"],
    "lat": ["lat", "latitude", "breedtegraad"],
    "lon": ["lon", "lng", "longitude", "lengtegraad"],
    "radius_m": ["straal", "radius", "straal_m"],
    "category": ["categorie", "category"],
    "external_ref": ["externe_id", "external_id", "extern_id", "id", "code", "klantnummer"],
    "visit_days": ["bezoekdagen", "dagen", "visit_days"],
    "visit_start": ["starttijd", "bezoektijd", "tijd", "preferred_start"],
}


def _read_table(data: bytes, filename: str) -> list[dict]:
    if filename.lower().endswith((".xlsx", ".xlsm")):
        from openpyxl import load_workbook
        try:
            wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        except Exception:
            raise HTTPException(422, "Het Excelbestand kan niet worden gelezen")
        rows = list(wb.active.iter_rows(values_only=True))
        if not rows:
            return []
        head = [str(h or "").strip() for h in rows[0]]
        return [{head[i]: ("" if v is None else str(v).strip()) for i, v in enumerate(r) if i < len(head)} for r in rows[1:]
                if any(v not in (None, "") for v in r)]
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            text = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    sample = text[:4096]
    delim = ";" if sample.count(";") >= sample.count(",") else ","
    return [{(k or "").strip(): (v or "").strip() for k, v in r.items()} for r in csv.DictReader(io.StringIO(text), delimiter=delim)]


def _mapping(headers: list[str]) -> dict:
    low = {h.lower().strip(): h for h in headers}
    out = {}
    for field, names in ALIASES.items():
        for n in names:
            if n in low and low[n] not in out.values():
                out[field] = low[n]
                break
    return out


def _num(v):
    try:
        return float(str(v).replace(",", "."))
    except (TypeError, ValueError):
        return None


def _days(v: str) -> list[int]:
    out = []
    for part in re.split(r"[,;/ ]+", (v or "").lower()):
        if part[:2] in DAYS:
            out.append(DAYS.index(part[:2]))
        elif part.isdigit() and int(part) in range(7):
            out.append(int(part))
    return sorted(set(out))


def import_rows(db: Session, rows: list[dict], mapping: dict, source: str, actor: str, category: str = "klant",
                geocode_missing: bool = True) -> dict:
    stats = {"nieuw": 0, "bijgewerkt": 0, "overgeslagen": 0, "zonder_coordinaten": 0, "fouten": []}
    looked_up = 0
    for i, r in enumerate(rows, start=2):
        g = lambda f: (r.get(mapping[f]) or "").strip() if mapping.get(f) else ""  # noqa: E731
        street, nr = g("street"), g("house_number")
        if street and not nr:
            m = re.match(r"^(.*?)\s+(\d+\s*[a-zA-Z]?(?:[-/]\S+)?)$", street)
            if m:
                street, nr = m.group(1), m.group(2).replace(" ", "")
        name = g("name") or g("company") or " ".join(x for x in (street, nr) if x)
        if not name:
            stats["overgeslagen"] += 1
            continue
        cat = (g("category") or category).lower()
        if cat not in PLACE_CATEGORIES or cat == "prive":
            stats["fouten"].append(f"Regel {i}: onbekende categorie '{cat}'")
            continue
        ext = g("external_ref")
        pc = _pc(g("postcode"))
        p = None
        if ext:
            p = _shared(db.query(Place)).filter(Place.external_ref == ext[:60]).first()
        if not p and pc and nr:
            p = _shared(db.query(Place)).filter(Place.postcode == pc, Place.house_number == nr[:20], Place.name == name[:200]).first()
        new = p is None
        if new:
            p = Place(source=source, created_by=actor)
            db.add(p)
        p.name, p.category, p.company = name[:200], cat, g("company")[:200]
        p.street, p.house_number, p.postcode, p.city = street[:200], nr[:20], pc, g("city")[:100]
        p.object_number, p.location_type, p.external_ref = g("object_number")[:40], g("location_type")[:60], ext[:60]
        lat, lon = _num(g("lat")), _num(g("lon"))
        if lat is not None and lon is not None and -90 <= lat <= 90 and -180 <= lon <= 180:
            p.lat, p.lon = lat, lon
        rad = _num(g("radius_m"))
        if rad:
            p.radius_m = int(min(2000, max(20, rad)))
        if mapping.get("visit_days"):
            p.visit_days = _days(g("visit_days"))
        if re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", g("visit_start")[:5]):
            p.visit_start = g("visit_start")[:5]
        if (p.lat is None or p.lon is None) and geocode_missing and p.address and looked_up < 1000:
            looked_up += 1
            found = geocode.forward(db, p.address)
            if found:
                p.lat, p.lon = found["lat"], found["lon"]
        if p.lat is None:
            stats["zonder_coordinaten"] += 1
        stats["nieuw" if new else "bijgewerkt"] += 1
    db.commit()
    log(db, actor, "locaties_geimporteerd", "place", None, after={k: v for k, v in stats.items() if k != "fouten"} | {"bron": source})
    return stats


@router.post("/places/import")
async def import_places(file: UploadFile = File(...), category: str = Form("klant"), bron: str = Form("import"),
                        voorbeeld: bool = Form(False), user: User = Depends(require("locaties")), db: Session = Depends(get_db)):
    data = await file.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Bestand groter dan 10 MB")
    rows = _read_table(data, file.filename or "")
    if not rows:
        raise HTTPException(422, "Geen regels gevonden")
    mapping = _mapping(list(rows[0].keys()))
    if not any(k in mapping for k in ("name", "company", "street")):
        raise HTTPException(422, "Geen kolom met naam, klant of adres gevonden")
    if voorbeeld:
        return {"kolommen": list(rows[0].keys()), "koppeling": mapping, "regels": len(rows), "voorbeeld": rows[:10]}
    source = "business" if bron == "business" or any(str(r.get(mapping.get("external_ref", ""), "")).startswith("business:") for r in rows[:5]) else "import"
    return import_rows(db, rows, mapping, source, user.email, category)


@router.post("/places/import-tijd")
def import_from_tijd(user: User = Depends(require("locaties")), db: Session = Depends(get_db)):
    """Klantlocaties uit CLEAN TIJDREGISTRATIE PRO (API-sleutel met 'locaties:lezen'), gekoppeld voor inklokken."""
    locs = tijd.request(db, "GET", "/locations")
    rows = [{"externe_id": f"tijd:{l['id']}", "naam": l.get("naam", ""), "klant": l.get("klant", ""), "adres": l.get("adres", ""),
             "postcode": l.get("postcode", ""), "plaats": l.get("plaats", ""), "lat": l.get("lat") if l.get("lat") is not None else "",
             "lon": l.get("lon") if l.get("lon") is not None else ""} for l in locs]
    stats = import_rows(db, rows, _mapping(["externe_id", "naam", "klant", "adres", "postcode", "plaats", "lat", "lon"]), "tijd", user.email)
    for l in locs:
        p = _shared(db.query(Place)).filter(Place.external_ref == f"tijd:{l['id']}").first()
        if p:
            p.tijd_location_id = l["id"]
    db.commit()
    return stats


# ------------------------------------------------------------------ werkplanning
class VisitIn(BaseModel):
    place_id: int
    driver_id: int | None = None
    visit_date: date
    start_time: str = Field("", pattern=TIME)
    end_time: str = Field("", pattern=TIME)
    note: str = Field("", max_length=300)


@router.get("/planning")
def planning(d_from: date, d_to: date, user: User = Depends(require("locaties:lezen")), db: Session = Depends(get_db)):
    rows = db.query(PlannedVisit).filter(PlannedVisit.visit_date >= d_from, PlannedVisit.visit_date <= d_to).order_by(
        PlannedVisit.visit_date, PlannedVisit.start_time).all()
    names = {p.id: p.label for p in db.query(Place).filter(Place.id.in_([r.place_id for r in rows]))} if rows else {}
    drivers = {d.id: d.name for d in db.query(Driver)}
    return [{**r.to_dict(), "locatie": names.get(r.place_id, ""), "bestuurder": drivers.get(r.driver_id, "Iedereen")} for r in rows]


@router.post("/planning")
def add_visit(body: VisitIn, user: User = Depends(require("locaties")), db: Session = Depends(get_db)):
    p = get_or_404(db, Place, body.place_id, "Locatie")
    if p.driver_id is not None:
        raise HTTPException(404, "Locatie niet gevonden")
    if body.driver_id:
        get_or_404(db, Driver, body.driver_id, "Bestuurder")
    v = PlannedVisit(**body.model_dump())
    db.add(v)
    db.commit()
    log(db, user.email, "planning_toegevoegd", "planned_visit", v.id, after=body.model_dump(mode="json"))
    return v.to_dict()


@router.delete("/planning/{vid}")
def del_visit(vid: int, user: User = Depends(require("locaties")), db: Session = Depends(get_db)):
    v = get_or_404(db, PlannedVisit, vid, "Planning")
    db.delete(v)
    db.commit()
    log(db, user.email, "planning_verwijderd", "planned_visit", vid)
    return {"ok": True}


# ------------------------------------------------------------------ voertuigherkenning en toegestane bestuurders
class LinkIn(BaseModel):
    kind: str = Field("bluetooth", pattern="^(bluetooth|carplay|android_auto)$")
    identifier: str = Field(min_length=2, max_length=120)
    label: str = Field("", max_length=120)


@router.get("/vehicles/{vid}/recognition")
def recognition(vid: int, user: User = Depends(require("voertuigen:lezen")), db: Session = Depends(get_db)):
    get_or_404(db, Vehicle, vid, "Voertuig")
    return {"koppelingen": [l.to_dict() for l in db.query(VehicleLink).filter_by(vehicle_id=vid)],
            "bestuurders": [r.driver_id for r in db.query(VehicleDriver).filter_by(vehicle_id=vid)]}


@router.post("/vehicles/{vid}/links")
def add_link(vid: int, body: LinkIn, user: User = Depends(require("voertuigen")), db: Session = Depends(get_db)):
    get_or_404(db, Vehicle, vid, "Voertuig")
    ident = body.identifier.strip()
    if db.query(VehicleLink).filter(VehicleLink.kind == body.kind, VehicleLink.identifier.ilike(ident)).first():
        raise HTTPException(409, "Deze Bluetooth-/autokoppeling hoort al bij een voertuig; elke auto moet uniek zijn")
    l = VehicleLink(vehicle_id=vid, kind=body.kind, identifier=ident, label=body.label, created_by=user.email)
    db.add(l)
    db.commit()
    log(db, user.email, "voertuigkoppeling_toegevoegd", "vehicle", vid, after={"soort": l.kind, "id": l.identifier})
    return l.to_dict()


@router.delete("/vehicles/{vid}/links/{lid}")
def del_link(vid: int, lid: int, user: User = Depends(require("voertuigen")), db: Session = Depends(get_db)):
    l = get_or_404(db, VehicleLink, lid, "Koppeling")
    if l.vehicle_id != vid:
        raise HTTPException(404, "Koppeling niet gevonden")
    db.delete(l)
    db.commit()
    log(db, user.email, "voertuigkoppeling_verwijderd", "vehicle", vid, before={"id": l.identifier})
    return {"ok": True}


class DriversIn(BaseModel):
    driver_ids: list[int] = Field(default_factory=list, max_length=500)


@router.put("/vehicles/{vid}/drivers")
def set_drivers(vid: int, body: DriversIn, user: User = Depends(require("voertuigen")), db: Session = Depends(get_db)):
    get_or_404(db, Vehicle, vid, "Voertuig")
    ids = sorted(set(body.driver_ids))
    if ids and db.query(Driver).filter(Driver.id.in_(ids)).count() != len(ids):
        raise HTTPException(422, "Onbekende bestuurder")
    before = [r.driver_id for r in db.query(VehicleDriver).filter_by(vehicle_id=vid)]
    db.query(VehicleDriver).filter_by(vehicle_id=vid).delete()
    for i in ids:
        db.add(VehicleDriver(vehicle_id=vid, driver_id=i))
    db.commit()
    log(db, user.email, "voertuig_bestuurders", "vehicle", vid, before={"bestuurders": before}, after={"bestuurders": ids})
    return {"bestuurders": ids}


# ------------------------------------------------------------------ live-dashboard
COLORS = {"onderweg": "groen", "tijdelijk_gestopt": "oranje", "bij_klant": "blauw", "geparkeerd": "grijs", "probleem": "rood"}


def _trip_live(db: Session, t: Trip) -> dict:
    pts = db.query(TripPoint.lat, TripPoint.lon).filter_by(trip_id=t.id).order_by(TripPoint.at).all()
    km = round(sum(haversine_km(pts[i - 1], pts[i]) for i in range(1, len(pts))), 1) if pts else None
    return {"id": t.id, "ritnummer": t.number, "vertrek": t.start_at.astimezone(TZ).strftime("%H:%M"),
            "vertrekadres": t.start_address, "km": km, "reistijd_min": int((now() - t.start_at).total_seconds() // 60),
            "laatste": list(pts[-1]) if pts else None}


@router.get("/live")
def live(user: User = Depends(require("live")), db: Session = Depends(get_db)):
    """Alleen zakelijke ritten: privéritten verschijnen als 'privé' zonder positie, adres of route."""
    today = now().astimezone(TZ).date()
    drivers = {d.id: d for d in db.query(Driver).filter_by(active=True)}
    states = {s.driver_id: s for s in db.query(LiveState)}
    active = {t.driver_id: t for t in db.query(Trip).filter_by(status="actief")}
    plates = {v.id: v.plate for v in db.query(Vehicle)}
    names = {p.id: p.name for p in _shared(db.query(Place))}
    out = []
    for did, d in drivers.items():
        s, t = states.get(did), active.get(did)
        if not s and not t:
            continue
        status = s.status if s else "onderweg"
        if t and t.fiscal == "prive":
            out.append({"bestuurder": d.name, "bestuurder_id": did, "voertuig": plates.get(t.vehicle_id, ""), "status": "prive",
                        "kleur": "grijs", "lat": None, "lon": None, "rit": None, "bezocht": []})
            continue
        if status in ("uit", "buiten_tijd", "wacht") and not t:
            continue
        rit = _trip_live(db, t) if t else None
        lat, lon = (s.lat, s.lon) if s and s.lat is not None else ((rit or {}).get("laatste") or (None, None))
        nxt = None
        if t:
            pv = db.query(PlannedVisit).filter(PlannedVisit.visit_date == today, or_(PlannedVisit.driver_id.is_(None), PlannedVisit.driver_id == did),
                                               PlannedVisit.start_time >= t.start_at.astimezone(TZ).strftime("%H:%M")).order_by(PlannedVisit.start_time).first()
            nxt = names.get(pv.place_id) if pv else None
        stand = int((now() - s.at).total_seconds() // 60) if s and s.at and status in ("tijdelijk_gestopt", "bij_klant", "geparkeerd") else None
        out.append({"bestuurder": d.name, "bestuurder_id": did, "voertuig": plates.get((t.vehicle_id if t else s.vehicle_id), ""),
                    "status": status, "kleur": COLORS.get(status, "grijs"), "probleem": s.problem if s else "",
                    "lat": lat, "lon": lon, "plaats": names.get(s.place_id) if s and s.place_id else None,
                    "sinds": s.at.isoformat() if s and s.at else None, "stilstand_min": stand, "rit": rit, "bestemming": nxt,
                    "bezocht": A.visited_today(db, did, today)})
    return sorted(out, key=lambda x: x["bestuurder"])


@router.get("/live-config")
def live_config(user: User = Depends(require("live")), db: Session = Depends(get_db)):
    return {"kaart": cfg(db, "kaart")}


@router.get("/live/{driver_id}/route")
def live_route(driver_id: int, day: date | None = None, user: User = Depends(require("live")), db: Session = Depends(get_db)):
    day = day or now().astimezone(TZ).date()
    trips = db.query(Trip).filter(Trip.driver_id == driver_id, Trip.trip_date == day, Trip.fiscal == "zakelijk",
                                  Trip.status.in_(["actief", "afgerond"])).order_by(Trip.start_at).all()
    out = []
    for t in trips:
        pts = db.query(TripPoint.lat, TripPoint.lon).filter_by(trip_id=t.id).order_by(TripPoint.at).all()
        out.append({"ritnummer": t.number, "van": t.start_address, "naar": t.end_address, "vertrek": t.start_at.astimezone(TZ).strftime("%H:%M"),
                    "aankomst": t.end_at.astimezone(TZ).strftime("%H:%M") if t.end_at else None, "km": t.km if t.end_km else None,
                    "punten": [list(p) for p in pts]})
    return out
