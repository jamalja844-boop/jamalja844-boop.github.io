"""Automatische ritten: starten, beëindigen en herkennen van klant/locatie. Alle regels gelden in de server, ook als
een (aangepaste) app iets anders zou sturen:
- alleen als de beheerder het toestaat EN de bestuurder het zelf heeft aangezet (toestemming met tijdstip);
- alleen binnen de afgesproken registratietijden;
- alleen met een voertuig dat de bestuurder mag gebruiken;
- privé-modus: alleen datum, tijden en km (Belastingdienst, auto van de werkgever: bij privéritten alleen begin- en
  eindstand); geen adres, geen coördinaten, geen route en geen live-positie;
- km-standen die niet zijn afgelezen heten 'berekend' (vorige eindstand + GPS-afstand), nooit 'gemeten'.
"""
from datetime import date, datetime, time, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from . import detector, geocode
from .core.db import TZ, now
from .core.realtime import hub
from .models import (Driver, LiveState, Place, PlannedVisit, Trip, TripPoint, Vehicle, VehicleDriver, VehicleLink)
from .services import cfg, end_trip, haversine_km, last_km, start_trip, trip_type

CONSENT_VERSION = "2026-12-1"
PRIVATE_ADDRESS = "Privé (adres niet vastgelegd)"
CONSENT_TEXT = (
    "Automatische rittenregistratie gebruikt de locatie en bewegingssensoren van deze telefoon en de Bluetooth-verbinding "
    "met de auto om ritten zelf te starten en te stoppen. Dit gebeurt alleen binnen de registratietijden die uw werkgever "
    "heeft ingesteld. Tijdens zakelijke ritten worden route en positie opgeslagen en ziet kantoor uw status op het "
    "live-dashboard. In privé-modus worden alleen datum, tijden en kilometers bewaard: geen adressen, geen route en "
    "geen positie (de Belastingdienst vraagt voor privéritten alleen de begin- en eindstand). "
    "Buiten de registratietijden wordt niets bijgehouden. Op Android ziet u een vaste melding zolang het aan staat. "
    "U kunt het op elk moment uitzetten; uw ritten blijven dan bewaard.")


def acfg(db: Session) -> dict:
    return cfg(db, "automatisch")


def detector_config(db: Session) -> dict:
    a = acfg(db)
    c = {k: a.get(k, v) for k, v in detector.DEFAULT_CONFIG.items() if k not in ("registratietijden", "tijdzone")}
    days = []
    for x in a.get("registratie_dagen", [1, 2, 3, 4, 5]) or []:
        try:
            if 1 <= int(x) <= 7:
                days.append(int(x))
        except (TypeError, ValueError):
            pass
    c["registratietijden"] = {"dagen": sorted(set(days)), "van": a.get("registratie_van", "06:00"),
                              "tot": a.get("registratie_tot", "20:00")}
    c["tijdzone"] = "Europe/Amsterdam"
    return c


def in_window(db: Session, at: datetime) -> bool:
    return detector.in_registration_window(at.timestamp() * 1000, detector_config(db))


# ------------------------------------------------------------------ voertuigen en locaties
def allowed_vehicles(db: Session, d: Driver) -> list[Vehicle]:
    links = {vid for (vid,) in db.query(VehicleDriver.vehicle_id).filter_by(driver_id=d.id)}
    vs = db.query(Vehicle).filter_by(active=True).order_by(Vehicle.plate).all()
    mine = [v for v in vs if v.driver_id == d.id or v.id in links]
    return mine or vs  # geen koppelingen ingesteld: alle actieve voertuigen (zoals bij handmatige ritten)


def check_vehicle(db: Session, d: Driver, vehicle_id: int | None) -> Vehicle:
    if not vehicle_id:
        raise HTTPException(422, "Kies het voertuig (geen auto-Bluetooth of vast voertuig herkend)")
    v = next((x for x in allowed_vehicles(db, d) if x.id == vehicle_id), None)
    if not v:
        raise HTTPException(403, "U mag dit voertuig niet gebruiken")
    return v


def places_for(db: Session, d: Driver | None) -> list[Place]:
    q = db.query(Place).filter(Place.active.is_(True), Place.lat.isnot(None), Place.lon.isnot(None))
    if d:
        q = q.filter(or_(Place.driver_id.is_(None) & (Place.category != "prive"), Place.driver_id == d.id))
    else:
        q = q.filter(Place.driver_id.is_(None), Place.category != "prive")
    return q.all()


def place_dict(p: Place) -> dict:
    return {"id": p.id, "naam": p.name, "categorie": p.category, "bedrijf": p.company, "adres": p.address,
            "objectnummer": p.object_number, "type": p.location_type, "lat": p.lat, "lon": p.lon, "straal": p.radius_m,
            "eigen": p.driver_id is not None, "tijd_locatie": p.tijd_location_id}


def _planned(db: Session, d: Driver, p: Place, at: datetime) -> bool:
    day = at.astimezone(TZ).date()
    if day.weekday() in (p.visit_days or []):
        return True
    return db.query(PlannedVisit).filter(PlannedVisit.place_id == p.id, PlannedVisit.visit_date == day,
                                         or_(PlannedVisit.driver_id.is_(None), PlannedVisit.driver_id == d.id)).first() is not None


def match_place(db: Session, d: Driver, lat: float, lon: float, at: datetime) -> tuple[Place | None, list[dict], bool]:
    """Kiest de locatie bij een stilstandpunt. Geeft (locatie, kandidaten, twijfel).
    Meerdere locaties dichtbij (bv. dezelfde straat): eerst de werkplanning van vandaag, dan de afstand; is het verschil
    kleiner dan de twijfelmarge, dan wordt de dichtstbijzijnde voorgesteld en moet de bestuurder bevestigen."""
    a = acfg(db)
    default_r = float(a.get("geofence_straal_m", 100))
    cands = []
    for p in places_for(db, d):
        dist = haversine_km((lat, lon), (p.lat, p.lon)) * 1000
        if dist <= (p.radius_m or default_r):
            cands.append((dist, p))
    cands.sort(key=lambda x: x[0])
    if not cands:
        return None, [], False
    info = [{"id": p.id, "naam": p.label, "afstand_m": round(dist), "gepland": _planned(db, d, p, at)} for dist, p in cands]
    if len(cands) == 1:
        return cands[0][1], info, False
    planned = [c for c, i in zip(cands, info) if i["gepland"]]
    if len(planned) == 1:
        return planned[0][1], info, False
    pool = planned or cands
    if len(pool) > 1 and pool[1][0] - pool[0][0] < float(a.get("twijfel_marge_m", 25)):
        return pool[0][1], info, True
    return pool[0][1], info, False


def address_for(db: Session, lat: float, lon: float, place: Place | None) -> tuple[str, bool]:
    """(adres, bekend). Onbekend = alleen coördinaten; de bestuurder kan het achteraf benoemen."""
    if place and place.address:
        return place.address[:300], True
    found = geocode.reverse(db, lat, lon)
    if found and found.get("address"):
        return found["address"][:300], True
    return f"Coördinaten {lat:.5f}, {lon:.5f}", False


# ------------------------------------------------------------------ ritten
def _ms(at) -> datetime:
    if isinstance(at, datetime):
        return at if at.tzinfo else at.replace(tzinfo=timezone.utc)
    return datetime.fromtimestamp(float(at) / 1000, tz=timezone.utc)


def _check_coords(lat, lon):
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        raise HTTPException(422, "Positie ontbreekt")
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise HTTPException(422, "Ongeldige positie")
    return lat, lon


def require_enabled(db: Session, d: Driver):
    if not acfg(db).get("toegestaan", True):
        raise HTTPException(403, "Automatische rittenregistratie is door de beheerder uitgezet")
    if not d.auto_enabled or not d.auto_consent_at:
        raise HTTPException(403, "Zet automatische rittenregistratie eerst zelf aan in de app")


def auto_start(db: Session, d: Driver, v: Vehicle, at: datetime, lat: float, lon: float, via: str, warnings: list[str],
               private: bool, actor: str, odometer_km: int | None = None) -> Trip:
    lat, lon = _check_coords(lat, lon)
    if not in_window(db, at):
        raise HTTPException(409, "Buiten de afgesproken registratietijden wordt niet automatisch geregistreerd")
    kind = "prive" if private else acfg(db).get("standaard_ritsoort", "zakelijk")
    if kind != "prive" and trip_type(db, kind)["fiscaal"] == "prive":
        kind = "zakelijk"
    prive = trip_type(db, kind)["fiscaal"] == "prive"
    place = None if prive else match_place(db, d, lat, lon, at)[0]
    address = PRIVATE_ADDRESS if prive else address_for(db, lat, lon, place)[0]
    measured = odometer_km is not None
    km = int(odometer_km) if measured else last_km(db, v)
    t = start_trip(db, d, v, kind, km, address, actor, want_gps=not private, at=at, source="automatisch",
                   record_reading=measured)
    t.auto, t.via = True, (via or "")[:20]
    t.start_lat, t.start_lon = (None, None) if prive else (round(lat, 6), round(lon, 6))
    t.start_place_id = place.id if place else None
    t.start_km_source = "gemeten" if measured else "berekend"
    conf = []
    if "vervoermiddel_bevestigen" in (warnings or []):
        conf.append({"code": "vervoermiddel", "tekst": f"Was dit een rit met de auto ({v.plate})?"})
    t.confirm = conf
    if not measured:
        t.warnings = (t.warnings or []) + [{"code": "km_berekend", "niveau": "info",
                                            "tekst": "Beginstand overgenomen van de vorige eindstand (niet afgelezen)."}]
    db.commit()
    return t


def auto_end(db: Session, t: Trip, at: datetime, lat: float, lon: float, dist_km: float, temp_stops: int, temp_stop_min: int,
             warnings: list[str], actor: str, odometer_km: int | None = None) -> Trip:
    lat, lon = _check_coords(lat, lon)
    if t.status != "actief" or not t.auto:
        raise HTTPException(409, "Er is geen actieve automatische rit")
    d = t.driver
    dist_km = max(0.0, float(dist_km or 0))
    prive = t.fiscal == "prive"
    place, cands, doubt = (None, [], False) if prive else match_place(db, d, lat, lon, at)
    address, known = (PRIVATE_ADDRESS, True) if prive else address_for(db, lat, lon, place)
    measured = odometer_km is not None and int(odometer_km) >= t.start_km
    km = int(odometer_km) if measured else t.start_km + int(round(dist_km))
    if not measured and t.start_km_source == "gemeten" and odometer_km is not None:
        warnings = list(warnings or []) + ["teller_onlogisch"]
    end_trip(db, t, km, address, actor, at=at, gps_km=round(dist_km, 2), record_reading=measured)
    t.end_lat, t.end_lon = (None, None) if prive else (round(lat, 6), round(lon, 6))
    t.end_place_id = place.id if place else None
    t.end_km_source = "gemeten" if measured else "berekend"
    t.temp_stops, t.temp_stop_min = int(temp_stops or 0), int(temp_stop_min or 0)
    conf = list(t.confirm or [])
    if place:
        place.visits = (place.visits or 0) + 1
        place.last_visit = at
        if place.category == "klant" and t.fiscal == "zakelijk":
            t.customer = (place.company or place.name)[:200]
            t.purpose = t.purpose or f"Klantbezoek {place.name}"[:300]
    if doubt:
        conf.append({"code": "klant", "tekst": "Bij welke klant bent u aangekomen?", "kandidaten": cands})
    if not place and not known:
        conf.append({"code": "adres", "tekst": "Onbekend adres: geef deze plek een naam, dan wordt hij voortaan herkend."})
    elif not place and not prive:
        conf.append({"code": "locatie", "tekst": "Nieuwe plek: wilt u hem opslaan als klant, leverancier of andere locatie?",
                     "optioneel": True})
    if "vervoermiddel_bevestigen" in (warnings or []) and not any(c["code"] == "vervoermiddel" for c in conf):
        conf.append({"code": "vervoermiddel", "tekst": f"Was dit een rit met de auto ({t.vehicle.plate})?"})
    t.confirm = conf
    extra = []
    if not measured:
        extra.append({"code": "km_berekend", "niveau": "info", "tekst": f"Eindstand berekend: beginstand + {dist_km:.1f} km GPS-afstand."})
    if "gps_kwijt" in (warnings or []):
        extra.append({"code": "gps_kwijt", "niveau": "waarschuwing", "tekst": "Tijdens de rit was er een tijd geen GPS (tunnel of parkeergarage)."})
    t.warnings = (t.warnings or []) + extra
    db.commit()
    return t


def auto_discard(db: Session, t: Trip, reason: str, actor: str) -> Trip:
    if t.status != "actief" or not t.auto:
        raise HTTPException(409, "Er is geen actieve automatische rit")
    t.status = "geannuleerd"
    t.note = f"Automatisch vervallen: {reason}"[:2000]
    db.query(TripPoint).filter_by(trip_id=t.id).delete()
    db.commit()
    hub.publish("rit", id=t.id, actie="vervallen")
    return t


# ------------------------------------------------------------------ live-dashboard
def set_live(db: Session, d: Driver, status: str, lat=None, lon=None, speed_kmh=None, at: datetime | None = None,
             place_id=None, problem: str = "", vehicle_id=None):
    """Bewaart alleen de laatste status. Positie alleen tijdens een actieve zakelijke rit (of direct bij aankomst)."""
    if status not in ("wacht", "onderweg", "tijdelijk_gestopt", "bij_klant", "geparkeerd", "probleem", "buiten_tijd", "uit"):
        raise HTTPException(422, "Onbekende status")
    t = db.query(Trip).filter_by(driver_id=d.id, status="actief").first()
    last = db.query(Trip).filter(Trip.driver_id == d.id, Trip.status == "afgerond").order_by(Trip.end_at.desc()).first()
    business = (t and t.fiscal == "zakelijk") or (not t and status in ("bij_klant", "geparkeerd") and last and last.fiscal == "zakelijk"
                                                   and last.end_at and now() - last.end_at < timedelta(hours=12))
    show_pos = bool(acfg(db).get("live_dashboard", True) and business and lat is not None)
    ls = db.get(LiveState, d.id) or LiveState(driver_id=d.id)
    ls.status = status
    ls.vehicle_id = (t.vehicle_id if t else vehicle_id or (last.vehicle_id if last else None))
    ls.trip_id = t.id if t else None
    if show_pos:
        ls.lat, ls.lon = _check_coords(lat, lon)
        ls.speed_kmh = speed_kmh
    elif not business:
        ls.lat = ls.lon = ls.speed_kmh = None
    if status in ("bij_klant", "geparkeerd") and not t and last and last.fiscal == "zakelijk" and ls.lat is None:
        ls.lat, ls.lon = last.end_lat, last.end_lon
    ls.place_id = place_id if business else None
    ls.problem = problem[:200]
    ls.at = at or now()
    ls.updated_at = now()
    db.add(ls)
    db.commit()
    hub.publish("live", driver_id=d.id)
    return ls


def visited_today(db: Session, driver_id: int, day: date) -> list[dict]:
    # op aankomst: een rit die voor middernacht begon, telt bij de dag waarop de klant is bezocht
    begin = datetime.combine(day, time.min, TZ)
    rows = db.query(Trip).filter(Trip.driver_id == driver_id, Trip.end_at >= begin,
                                 Trip.end_at < datetime.combine(day + timedelta(days=1), time.min, TZ), Trip.status == "afgerond",
                                 Trip.fiscal == "zakelijk", Trip.end_place_id.isnot(None)).order_by(Trip.end_at).all()
    out = []
    for r in rows:
        p = db.get(Place, r.end_place_id)
        if p and p.category != "prive":
            out.append({"naam": p.name, "aankomst": r.end_at.astimezone(TZ).strftime("%H:%M")})
    return out


def vehicle_for_bt(db: Session, identifiers: list[str]) -> Vehicle | None:
    ids = [i.strip().upper() for i in identifiers if i and i.strip()]
    if not ids:
        return None
    for link in db.query(VehicleLink).all():
        if link.identifier.strip().upper() in ids:
            return db.get(Vehicle, link.vehicle_id)
    return None
