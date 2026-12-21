"""Kernlogica van ritten. Alle controles gebeuren hier (server), niet alleen in de app."""
import math
import uuid
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .config import SETTINGS_DEFAULTS
from .core.audit import get_setting
from .core.db import TZ, now
from .core.realtime import hub
from .models import (Driver, Expense, Notification, OdometerReading, Trip, TripPoint, Vehicle, VehicleDocument)

D2 = Decimal("0.01")


def cfg(db: Session, key: str) -> dict:
    return get_setting(db, key, SETTINGS_DEFAULTS[key])


def trip_types(db: Session) -> list[dict]:
    return cfg(db, "ritsoorten").get("lijst") or SETTINGS_DEFAULTS["ritsoorten"]["lijst"]


def trip_type(db: Session, code: str) -> dict:
    t = next((t for t in trip_types(db) if t["code"] == code), None)
    if not t:
        raise HTTPException(422, f"Onbekende ritsoort '{code}'")
    return t


def km_rate(db: Session, d: date) -> dict:
    """Kilometervergoeding die geldt op datum d (laatste periode met vanaf <= d)."""
    per = sorted(cfg(db, "kilometervergoeding").get("perioden") or [], key=lambda p: p["vanaf"])
    cur = None
    for p in per:
        try:
            start = date.fromisoformat(str(p["vanaf"]))
        except (KeyError, ValueError):
            continue
        if start <= d:
            cur = p
    return cur or {"vanaf": None, "onbelast_max": 0, "uitbetaald": 0, "bron": "geen tarief ingesteld"}


def haversine_km(a, b) -> float:
    r = 6371.0088
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def notify(db: Session, title: str, body: str = "", driver_id: int | None = None, user_id: int | None = None, link: str = ""):
    db.add(Notification(title=title[:200], body=body, driver_id=driver_id, user_id=user_id, link=link))
    db.commit()
    hub.publish("melding", driver_id=driver_id, user_id=user_id)


# ------------------------------------------------------------------ km-standen
def last_km(db: Session, vehicle: Vehicle, exclude_trip: int | None = None) -> int:
    q = db.query(func.max(Trip.end_km)).filter(Trip.vehicle_id == vehicle.id, Trip.status == "afgerond")
    if exclude_trip:
        q = q.filter(Trip.id != exclude_trip)
    m1 = q.scalar() or 0
    m2 = db.query(func.max(Trip.start_km)).filter(Trip.vehicle_id == vehicle.id, Trip.status == "actief",
                                                   Trip.id != (exclude_trip or 0)).scalar() or 0
    return max(vehicle.start_km or 0, m1, m2)


def previous_trip(db: Session, vehicle_id: int, before: datetime, exclude: int | None = None) -> Trip | None:
    q = db.query(Trip).filter(Trip.vehicle_id == vehicle_id, Trip.status == "afgerond", Trip.start_at < before)
    if exclude:
        q = q.filter(Trip.id != exclude)
    return q.order_by(Trip.start_at.desc()).first()


def W(code, tekst, niveau="waarschuwing"):
    return {"code": code, "niveau": niveau, "tekst": tekst}


def check_start_km(db: Session, vehicle: Vehicle, km: int | None, at: datetime, photo_hash: str = "",
                   exclude: int | None = None) -> list[dict]:
    c = cfg(db, "kmstand")
    if km is None:
        return [W("ontbreekt", "Beginstand ontbreekt.", "fout")]
    out = []
    prev = previous_trip(db, vehicle.id, at, exclude)
    ref = prev.end_km if prev else (vehicle.start_km or 0)
    if km < ref:
        out.append(W("lager_dan_vorige", f"Beginstand {km} is lager dan de vorige eindstand {ref}.", "fout"))
    elif km - ref > int(c.get("max_gat_km", 1)):
        out.append(W("afwijking", f"{km - ref} km tussen de vorige eindstand ({ref}) en deze beginstand is niet geregistreerd. "
                     "Registreer de ontbrekende rit(ten) of licht dit toe."))
    out += _dup(db, vehicle, photo_hash)
    return out


def check_end_km(db: Session, trip: Trip, km: int | None, at: datetime, photo_hash: str = "") -> list[dict]:
    c = cfg(db, "kmstand")
    if km is None:
        return [W("ontbreekt", "Eindstand ontbreekt.", "fout")]
    out = []
    if km < trip.start_km:
        return [W("eind_lager", f"Eindstand {km} is lager dan beginstand {trip.start_km}.", "fout")]
    dist = km - trip.start_km
    if dist > int(c.get("max_km_per_rit", 1500)):
        out.append(W("onwaarschijnlijk", f"{dist} km voor één rit is onwaarschijnlijk; controleer de km-stand."))
    hrs = max((at - trip.start_at).total_seconds() / 3600, 1 / 60)
    if dist / hrs > float(c.get("max_gemiddelde_kmh", 150)) and dist > 5:
        out.append(W("onwaarschijnlijk", f"Gemiddeld {dist / hrs:.0f} km/u over {hrs * 60:.0f} minuten is onwaarschijnlijk."))
    if trip.gps_km and trip.gps_km > 1:
        dev = abs(dist - trip.gps_km) / max(trip.gps_km, 1) * 100
        if dev > float(c.get("afwijking_gps_procent", 25)):
            out.append(W("gps_afwijking", f"Tellerstand ({dist} km) wijkt {dev:.0f}% af van de GPS-afstand ({trip.gps_km:.1f} km)."))
    out += _dup(db, trip.vehicle, photo_hash)
    return out


def _dup(db: Session, vehicle: Vehicle, photo_hash: str) -> list[dict]:
    if photo_hash and db.query(OdometerReading).filter_by(vehicle_id=vehicle.id, photo_hash=photo_hash).first():
        return [W("dubbele_foto", "Deze foto is al eerder gebruikt voor een km-stand.", "fout")]
    return []


def errors(ws: list[dict]) -> list[dict]:
    return [w for w in ws if w["niveau"] == "fout"]


# ------------------------------------------------------------------ ritten
def active_trip(db: Session, driver_id: int) -> Trip | None:
    return db.query(Trip).filter_by(driver_id=driver_id, status="actief").first()


def _number(db: Session, t: Trip):
    t.number = f"R{t.trip_date.year}-{t.id:06d}"


def gps_allowed(db: Session, ttype: dict) -> bool:
    return cfg(db, "gps").get("modus") == "tijdens_rit" and ttype.get("gps", False) and ttype.get("fiscaal") == "zakelijk"


def start_trip(db: Session, driver: Driver, vehicle: Vehicle, kind: str, km: int, address: str, actor: str,
               purpose: str = "", customer: str = "", want_gps: bool = False, at: datetime | None = None,
               reading_photo=None, source: str = "app", allow_warnings: bool = True, record_reading: bool = True) -> Trip:
    at = at or now()
    if at > now() + timedelta(minutes=2):
        raise HTTPException(422, "Starttijd ligt in de toekomst")
    if not vehicle.active:
        raise HTTPException(409, "Dit voertuig is niet actief")
    if vehicle.available_until and at.astimezone(TZ).date() > vehicle.available_until:
        raise HTTPException(409, "Dit voertuig is na de einddatum van beschikbaarheid")
    ttype = trip_type(db, kind)
    if ttype["fiscaal"] == "prive" and vehicle.no_private_use:
        raise HTTPException(409, "Voor dit voertuig is een verklaring geen privégebruik: privéritten zijn niet toegestaan")
    if active_trip(db, driver.id):
        raise HTTPException(409, "U heeft al een actieve rit. Beëindig die eerst.")
    if db.query(Trip).filter_by(vehicle_id=vehicle.id, status="actief").first():
        raise HTTPException(409, "Met dit voertuig is al een actieve rit bezig")
    if not address.strip():
        raise HTTPException(422, "Vertrekadres is verplicht")
    ws = check_start_km(db, vehicle, km, at, reading_photo.sha256 if reading_photo else "")
    if errors(ws):
        raise HTTPException(422, errors(ws)[0]["tekst"])
    t = Trip(number=f"tmp-{uuid.uuid4().hex[:12]}", vehicle_id=vehicle.id, driver_id=driver.id, kind=kind,
             fiscal=ttype["fiscaal"], trip_date=at.astimezone(TZ).date(), start_at=at, start_km=km,
             start_address=address.strip()[:300], purpose=purpose[:300], customer=customer[:200],
             gps_enabled=bool(want_gps and gps_allowed(db, ttype)), source=source, warnings=ws)
    db.add(t)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Er is al een actieve rit voor deze bestuurder of dit voertuig")
    _number(db, t)
    if record_reading:
        _reading(db, vehicle, t, "start", km, reading_photo, actor, ws)
    db.commit()
    hub.publish("rit", id=t.id, actie="start")
    return t


def _reading(db, vehicle, trip, kind, km, photo, actor, ws):
    ocr_val, ocr_conf = None, None
    if photo is not None:
        import json
        try:
            meta = json.loads(photo.note or "{}")
            ocr_val, ocr_conf = meta.get("km_totaal"), meta.get("zekerheid")
        except ValueError:
            pass
        photo.owner_type, photo.owner_id = "trip", trip.id if trip else 0
    db.add(OdometerReading(vehicle_id=vehicle.id, trip_id=trip.id if trip else None, kind=kind, km=km,
                           file_id=photo.id if photo else None, photo_hash=photo.sha256 if photo else "",
                           ocr_value=ocr_val, ocr_confidence=ocr_conf, corrected=ocr_val is not None and ocr_val != km,
                           warnings=ws, created_by=actor))


def end_trip(db: Session, trip: Trip, km: int, address: str, actor: str, private_detour_km: int = 0,
             route_deviation: str = "", note: str = "", at: datetime | None = None, reading_photo=None,
             gps_km: float | None = None, record_reading: bool = True) -> Trip:
    at = at or now()
    if trip.status != "actief":
        raise HTTPException(409, "Deze rit is niet actief")
    if at < trip.start_at:
        raise HTTPException(422, "Eindtijd ligt vóór de starttijd")
    if at > now() + timedelta(minutes=2):
        raise HTTPException(422, "Eindtijd ligt in de toekomst")
    if not address.strip():
        raise HTTPException(422, "Aankomstadres is verplicht")
    if private_detour_km < 0 or (km is not None and private_detour_km > max(km - trip.start_km, 0)):
        raise HTTPException(422, "Privé-omrijkilometers kunnen niet meer zijn dan de ritafstand")
    trip.gps_km = gps_km if gps_km is not None else (route_km(db, trip.id) if trip.gps_enabled else None)
    ws = check_end_km(db, trip, km, at, reading_photo.sha256 if reading_photo else "")
    if errors(ws):
        raise HTTPException(422, errors(ws)[0]["tekst"])
    trip.end_at, trip.end_km, trip.end_address = at, km, address.strip()[:300]
    trip.private_detour_km, trip.route_deviation = private_detour_km, route_deviation[:300]
    trip.note = (note or trip.note)[:2000]
    trip.status = "afgerond"
    trip.warnings = (trip.warnings or []) + ws
    if record_reading:
        _reading(db, trip.vehicle, trip, "eind", km, reading_photo, actor, ws)
    db.commit()
    hub.publish("rit", id=trip.id, actie="stop")
    return trip


def route_km(db: Session, trip_id: int) -> float:
    pts = db.query(TripPoint.lat, TripPoint.lon).filter_by(trip_id=trip_id).order_by(TripPoint.at).all()
    return round(sum(haversine_km(pts[i - 1], pts[i]) for i in range(1, len(pts))), 2)


def add_points(db: Session, trip: Trip | None, points: list[dict], source: str = "app") -> tuple[int, int]:
    """Slaat GPS-punten op ALLEEN als er een actieve rit is, de rit zakelijk is en GPS voor die rit is toegestaan
    (app: de bestuurder zette GPS aan bij de start; hardware: de ritsoort staat GPS toe en de instelling staat aan).
    Punten buiten de ritperiode of met slechte nauwkeurigheid worden niet opgeslagen. Geeft (opgeslagen, genegeerd)."""
    if not trip or trip.status != "actief" or trip.fiscal != "zakelijk":
        return 0, len(points)
    allowed = trip.gps_enabled if source == "app" else gps_allowed(db, trip_type(db, trip.kind))
    if not allowed:
        return 0, len(points)
    max_acc = float(cfg(db, "gps").get("max_nauwkeurigheid_m", 100))
    ok = 0
    upper = now() + timedelta(minutes=2)
    for p in points:
        try:
            at = p["at"] if isinstance(p["at"], datetime) else datetime.fromisoformat(str(p["at"]).replace("Z", "+00:00"))
            lat, lon = float(p["lat"]), float(p["lon"])
        except (KeyError, ValueError, TypeError):
            continue
        acc = p.get("accuracy")
        if at.tzinfo is None or not (trip.start_at - timedelta(seconds=2) <= at <= upper) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        if acc is not None and float(acc) > max_acc:
            continue
        db.add(TripPoint(trip_id=trip.id, at=at, lat=lat, lon=lon, accuracy=acc, speed=p.get("speed"), source=source))
        ok += 1
    db.commit()
    return ok, len(points) - ok


# ------------------------------------------------------------------ berekeningen
def q2(x) -> Decimal:
    return Decimal(str(x)).quantize(D2, ROUND_HALF_UP)


def trip_row(db: Session, t: Trip, rate_cache: dict | None = None) -> dict:
    """Eén rit als rapportregel. Alle totalen in dashboard/PDF/Excel zijn sommen van deze regels."""
    km = t.km
    detour = t.private_detour_km or 0
    business = km - detour if t.fiscal == "zakelijk" else 0
    private = km if t.fiscal == "prive" else detour
    own = t.vehicle.ownership == "prive" and t.driver.reimburse_own_car
    ttype = next((x for x in trip_types(db) if x["code"] == t.kind), {"naam": t.kind, "vergoeding": False})
    rate = km_rate(db, t.trip_date)
    pay = q2(business * float(rate.get("uitbetaald", 0))) if (own and ttype.get("vergoeding")) else Decimal("0.00")
    free = min(pay, q2(business * float(rate.get("onbelast_max", 0)))) if own else Decimal("0.00")
    return {"id": t.id, "ritnummer": t.number, "datum": t.trip_date.isoformat(), "voertuig": t.vehicle.plate,
            "merk_type": f"{t.vehicle.brand} {t.vehicle.model}".strip(), "bestuurder": t.driver.name,
            "soort": ttype.get("naam", t.kind), "fiscaal": t.fiscal,
            "start": t.start_at.astimezone(TZ).strftime("%H:%M"), "eind": t.end_at.astimezone(TZ).strftime("%H:%M") if t.end_at else "",
            "beginstand": t.start_km, "eindstand": t.end_km, "van": t.start_address, "naar": t.end_address,
            "doel": t.purpose or t.customer, "afwijkende_route": t.route_deviation, "omrij_km": detour,
            "km": km, "zakelijk_km": business, "prive_km": private, "gps_km": t.gps_km,
            "vergoeding": float(pay), "onbelast": float(free), "belast": float(pay - free),
            "waarschuwingen": len(t.warnings or []), "status": t.status,
            "klant": t.customer, "plaats_id": t.end_place_id,
            "reistijd_min": int((t.end_at - t.start_at).total_seconds() // 60) if t.end_at else 0,
            "km_bron": "gemeten" if (t.start_km_source, t.end_km_source) == ("gemeten", "gemeten") else "berekend",
            "automatisch": bool(t.auto), "opmerking": t.note or "",
            "bijzonderheden": "; ".join(x for x in ((f"Afwijkende route: {t.route_deviation}" if t.route_deviation else ""),
                                                    (t.note or "")[:300]) if x)}


def trips_in(db: Session, d_from: date, d_to: date, vehicle_id=None, driver_id=None, include_active=False):
    q = db.query(Trip).filter(Trip.trip_date >= d_from, Trip.trip_date <= d_to)
    q = q.filter(Trip.status.in_(["afgerond", "actief"] if include_active else ["afgerond"]))
    if vehicle_id:
        q = q.filter(Trip.vehicle_id == vehicle_id)
    if driver_id:
        q = q.filter(Trip.driver_id == driver_id)
    return q.order_by(Trip.vehicle_id, Trip.start_at).all()


def summary(db: Session, d_from: date, d_to: date, vehicle_id=None, driver_id=None) -> dict:
    rows = [trip_row(db, t) for t in trips_in(db, d_from, d_to, vehicle_id, driver_id)]
    exp = db.query(Expense).filter(Expense.expense_date >= d_from, Expense.expense_date <= d_to, Expense.status != "afgewezen")
    if vehicle_id:
        exp = exp.filter(Expense.vehicle_id == vehicle_id)
    if driver_id:
        exp = exp.filter(Expense.driver_id == driver_id)
    exp = exp.all()
    tot = lambda k: sum(r[k] for r in rows)  # noqa: E731
    cost_by: dict = {}
    for e in exp:
        cost_by[e.category] = cost_by.get(e.category, Decimal("0")) + Decimal(str(e.amount))
    costs = sum(cost_by.values(), Decimal("0"))
    liters = sum((Decimal(str(e.liters)) for e in exp if e.category == "brandstof" and e.liters), Decimal("0"))
    km = tot("km")
    per_vehicle: dict = {}
    for r in rows:
        v = per_vehicle.setdefault(r["voertuig"], {"voertuig": r["voertuig"], "merk_type": r["merk_type"], "ritten": 0, "km": 0,
                                                   "zakelijk_km": 0, "prive_km": 0})
        v["ritten"] += 1
        for k in ("km", "zakelijk_km", "prive_km"):
            v[k] += r[k]
    veh_cost: dict = {}
    for e in exp:
        if e.vehicle:
            veh_cost[e.vehicle.plate] = veh_cost.get(e.vehicle.plate, Decimal("0")) + Decimal(str(e.amount))
    for plate, c in veh_cost.items():
        if plate not in per_vehicle:
            per_vehicle[plate] = {"voertuig": plate, "merk_type": "", "ritten": 0, "km": 0, "zakelijk_km": 0, "prive_km": 0}
    for v in per_vehicle.values():
        v["kosten"] = float(q2(veh_cost.get(v["voertuig"], 0)))
    per_driver: dict = {}
    for r in rows:
        d = per_driver.setdefault(r["bestuurder"], {"bestuurder": r["bestuurder"], "ritten": 0, "km": 0, "zakelijk_km": 0,
                                                    "prive_km": 0, "vergoeding": 0.0, "onbelast": 0.0, "belast": 0.0})
        d["ritten"] += 1
        for k in ("km", "zakelijk_km", "prive_km"):
            d[k] += r[k]
        for k in ("vergoeding", "onbelast", "belast"):
            d[k] = float(q2(d[k] + r[k]))
    return {"van": d_from.isoformat(), "tot": d_to.isoformat(), "ritten": rows, "aantal_ritten": len(rows), "km": km,
            "zakelijk_km": tot("zakelijk_km"), "prive_km": tot("prive_km"),
            "vergoeding": float(sum((q2(r["vergoeding"]) for r in rows), Decimal("0"))),
            "onbelast": float(sum((q2(r["onbelast"]) for r in rows), Decimal("0"))),
            "belast": float(sum((q2(r["belast"]) for r in rows), Decimal("0"))),
            "kosten": float(costs), "kosten_per_soort": {k: float(v) for k, v in sorted(cost_by.items())},
            "kosten_per_km": float(q2(costs / km)) if km else None,
            "liters": float(liters), "verbruik_l_100km": float(q2(liters / km * 100)) if km and liters else None,
            "per_voertuig": list(per_vehicle.values()), "per_bestuurder": list(per_driver.values()),
            "waarschuwingen": sum(1 for r in rows if r["waarschuwingen"])}


def private_km_year(db: Session, vehicle: Vehicle, year: int) -> int:
    rows = trips_in(db, date(year, 1, 1), date(year, 12, 31), vehicle_id=vehicle.id)
    return sum(trip_row(db, t)["prive_km"] for t in rows)


def reminders(db: Session, today: date | None = None) -> list[dict]:
    today = today or now().astimezone(TZ).date()
    c = cfg(db, "herinneringen")
    days = int(c.get("dagen_vooraf", 30))
    km_ahead = int(c.get("onderhoud_km_vooraf", 1000))
    limit = int(cfg(db, "kmstand").get("prive_limiet_km_jaar", 500))
    out = []

    def due(what, d, ref, link, extra=""):
        if d and d <= today + timedelta(days=days):
            left = (d - today).days
            out.append({"soort": what, "datum": d.isoformat(), "dagen": left, "ernst": "hoog" if left < 0 else "middel",
                        "onderwerp": ref, "link": link, "tekst": f"{what} {ref}: {'verlopen' if left < 0 else f'over {left} dagen'} ({d:%d-%m-%Y}){extra}"})
    for v in db.query(Vehicle).filter_by(active=True):
        due("APK", v.apk_expiry, v.plate, f"/voertuigen/{v.id}")
        due("Leasecontract", v.lease_end, v.plate, f"/voertuigen/{v.id}")
        due("Verzekering", v.insurance_expiry, v.plate, f"/voertuigen/{v.id}")
        due("Onderhoud", v.service_due_date, v.plate, f"/voertuigen/{v.id}")
        if v.service_due_km:
            cur = last_km(db, v)
            if cur >= v.service_due_km - km_ahead:
                out.append({"soort": "Onderhoud (km)", "datum": None, "dagen": None, "ernst": "hoog" if cur >= v.service_due_km else "middel",
                            "onderwerp": v.plate, "link": f"/voertuigen/{v.id}",
                            "tekst": f"Onderhoud {v.plate} bij {v.service_due_km} km (nu {cur} km)"})
        if v.no_private_use or v.ownership in ("eigendom", "lease"):
            pk = private_km_year(db, v, today.year)
            if pk > limit * 0.8:
                out.append({"soort": "Privé-kilometers", "datum": None, "dagen": None, "ernst": "hoog" if pk > limit else "middel",
                            "onderwerp": v.plate, "link": f"/voertuigen/{v.id}",
                            "tekst": f"{v.plate}: {pk} privé-km in {today.year} (grens {limit} km voor 'geen bijtelling')"})
    for d in db.query(VehicleDocument).filter(VehicleDocument.expires.isnot(None)):
        v = db.get(Vehicle, d.vehicle_id)
        if v and v.active:
            due(d.title or d.kind, d.expires, v.plate, f"/voertuigen/{v.id}")
    for dr in db.query(Driver).filter_by(active=True):
        due("Rijbewijs", dr.license_expiry, dr.name, "/bestuurders")
    return sorted(out, key=lambda r: (r["ernst"] != "hoog", r["dagen"] if r["dagen"] is not None else 0))


def get_or_404(db: Session, model, id_: int, what: str):
    obj = db.get(model, id_)
    if not obj:
        raise HTTPException(404, f"{what} niet gevonden")
    return obj
