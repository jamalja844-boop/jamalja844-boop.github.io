"""Ritdetectie voor GPS-boxen / OBD-II (server). Regel-voor-regel gelijk aan web/src/auto/detector.ts (telefoon);
beide worden getest met tests/rit-scenarios.json.

Pure functies: step(state, event, ctx, cfg) -> (state, actions). Tijden in milliseconden sinds 1970 (UTC).
De toestand is een dict (JSON) zodat hij in de database kan worden bewaard en na een herstart verder gaat.
Privacy: posities buiten de registratietijden worden niet bewaard (ook niet de parkeerplek in de toestand).
"""
import copy
import math
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

DEFAULT_CONFIG = {
    "stilstand_minuten": 10, "klant_stilstand_minuten": 2, "klant_stilstand_bt_minuten": 4, "stilstand_bt_minuten": 20,
    "geparkeerd_minuten": 1, "start_snelheid_kmh": 20, "start_afstand_m": 250, "stop_snelheid_kmh": 5, "stop_straal_m": 60,
    "min_rit_km": 0.5, "geofence_straal_m": 100, "max_nauwkeurigheid_m": 60, "gps_verlies_seconden": 90, "max_lopen_kmh": 7,
    "gps_start_kmh": 35, "ov_max_kmh": 150, "sensor_vereist": True,
    "registratietijden": {"dagen": [1, 2, 3, 4, 5], "van": "06:00", "tot": "20:00"}, "tijdzone": "Europe/Amsterdam",
}


def initial_state() -> dict:
    return {"phase": "idle", "anchor": None, "last": None, "bt": None, "activity": None, "trip": None, "status": "wacht",
            "statusPlace": None, "fastNoSensor": 0, "prompted": False}


def dist_m(a_lat, a_lon, b_lat, b_lon) -> float:
    r, rad = 6371008.8, math.pi / 180
    d_lat, d_lon = (b_lat - a_lat) * rad, (b_lon - a_lon) * rad
    h = math.sin(d_lat / 2) ** 2 + math.cos(a_lat * rad) * math.cos(b_lat * rad) * math.sin(d_lon / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(h)))


def _hm(s: str) -> int:
    h, _, m = str(s).partition(":")
    return int(h or 0) * 60 + int(m or 0)


def in_registration_window(t: float, cfg: dict) -> bool:
    w = cfg.get("registratietijden") or {}
    if not w.get("dagen"):
        return False
    d = datetime.fromtimestamp(t / 1000, tz=timezone.utc).astimezone(ZoneInfo(cfg.get("tijdzone", "Europe/Amsterdam")))
    minutes = d.hour * 60 + d.minute
    return d.isoweekday() in w["dagen"] and _hm(w["van"]) <= minutes < _hm(w["tot"])


def place_at(lat, lon, ctx, cfg):
    best, best_d = None, math.inf
    for p in ctx.get("places") or []:
        d = dist_m(lat, lon, p["lat"], p["lon"])
        if d <= (p.get("radius") or cfg["geofence_straal_m"]) and d < best_d:
            best, best_d = p, d
    return best


def _acc(x, default):
    return default if x is None else x


def step(state: dict, ev: dict, ctx: dict, cfg: dict):
    s = copy.deepcopy(state)
    out: list[dict] = []

    def set_status(st, t, place_id=None):
        if s["status"] != st or s["statusPlace"] != place_id:
            s["status"], s["statusPlace"] = st, place_id
            out.append({"type": "status", "status": st, "t": t, "placeId": place_id})

    typ = ev["type"]
    if typ == "bt":
        prev_vehicle = s["bt"]["vehicleId"] if s["bt"] and s["bt"]["connected"] else None
        s["bt"] = {"connected": ev["connected"], "vehicleId": ev.get("vehicleId"), "t": ev["t"]}
        tr = s["trip"]
        if tr and s["phase"] == "paused" and ev["connected"] and ev.get("vehicleId") is not None and tr["vehicleId"] is not None \
                and ev["vehicleId"] != tr["vehicleId"]:
            _finish(s, out, ctx, cfg, "ander_voertuig")
        elif tr and ev["connected"] and ev.get("vehicleId") == tr["vehicleId"]:
            tr["parkedT"] = None
        elif tr and not ev["connected"] and prev_vehicle is not None and prev_vehicle == tr["vehicleId"] and s["phase"] == "paused":
            tr["parkedT"] = tr["parkedT"] if tr["parkedT"] is not None else ev["t"]
        _check_pause(s, out, ev["t"], ctx, cfg)
        return s, out

    if typ == "activity":
        s["activity"] = {"kind": ev["kind"], "t": ev["t"]}
        tr = s["trip"]
        if tr and s["phase"] == "paused" and ev["kind"] in ("walking", "running") and ev["t"] >= ((tr["pause"] or {}).get("t") or 0):
            tr["parkedT"] = tr["parkedT"] if tr["parkedT"] is not None else ev["t"]
        _check_pause(s, out, ev["t"], ctx, cfg)
        return s, out

    if typ == "tick":
        _tick(s, out, ev["t"], ctx, cfg, set_status)
        return s, out

    acc = ev.get("acc")
    if acc is not None and acc > cfg["max_nauwkeurigheid_m"]:
        _tick(s, out, ev["t"], ctx, cfg, set_status)
        return s, out
    if s["last"] and ev["t"] <= s["last"]["t"]:
        return s, out
    prev = s["last"]
    speed = ev.get("speed") if ev.get("speed") is not None and ev["speed"] >= 0 else None
    if speed is None and prev:
        d = dist_m(prev["lat"], prev["lon"], ev["lat"], ev["lon"]) - (_acc(prev["acc"], 10) + _acc(acc, 10))
        speed = max(0.0, d) / max(1.0, (ev["t"] - prev["t"]) / 1000)
    fix = {"t": ev["t"], "lat": ev["lat"], "lon": ev["lon"], "speed": speed, "acc": acc}
    kmh = (speed or 0) * 3.6

    if s["phase"] == "idle":
        _idle_fix(s, out, fix, kmh, ctx, cfg, set_status)
    elif s["trip"]:
        tr = s["trip"]
        tr["gpsLost"] = False
        if s["phase"] == "driving":
            if prev:
                d = dist_m(prev["lat"], prev["lon"], fix["lat"], fix["lon"])
                if d > max(5, _acc(acc, 10) * 0.5):
                    tr["distM"] += d
            tr["maxKmh"] = max(tr["maxKmh"], kmh)
            out.append({"type": "point", "t": fix["t"], "lat": fix["lat"], "lon": fix["lon"], "acc": acc, "speed": speed})
            if kmh < cfg["stop_snelheid_kmh"]:
                s["phase"] = "paused"
                tr["pause"] = dict(fix)
                bt = s["bt"]
                tr["parkedT"] = bt["t"] if bt and not bt["connected"] and bt["t"] >= fix["t"] - 60000 and tr["via"] == "bluetooth" else None
            set_status("tijdelijk_gestopt" if s["phase"] == "paused" else "onderweg", fix["t"])
        elif s["phase"] == "paused" and tr["pause"]:
            p = tr["pause"]
            d = dist_m(p["lat"], p["lon"], fix["lat"], fix["lon"])
            limit = _pause_limit_ms(s, ctx, cfg)
            if fix["t"] - p["t"] >= limit:
                _finish(s, out, ctx, cfg, "geparkeerd" if tr["parkedT"] is not None else "stilstand")
                _idle_fix(s, out, fix, kmh, ctx, cfg, set_status)
            elif d > max(cfg["stop_straal_m"], _acc(acc, 0) * 1.5) and kmh >= cfg["stop_snelheid_kmh"]:
                tr["tempStops"] += 1
                tr["tempStopMs"] += fix["t"] - p["t"]
                tr["distM"] += d
                tr["pause"], tr["parkedT"] = None, None
                s["phase"] = "driving"
                tr["maxKmh"] = max(tr["maxKmh"], kmh)
                out.append({"type": "point", "t": fix["t"], "lat": fix["lat"], "lon": fix["lon"], "acc": acc, "speed": speed})
                set_status("onderweg", fix["t"])
            else:
                pl = place_at(p["lat"], p["lon"], ctx, cfg)
                set_status("bij_klant" if pl else "tijdelijk_gestopt", fix["t"], pl["id"] if pl else None)
    s["last"] = fix
    _check_pause(s, out, fix["t"], ctx, cfg)
    return s, out


def _sensor_via(s, ctx, t):
    if ctx.get("hardware"):
        return {"via": "gps-box", "vehicleId": ctx.get("defaultVehicleId")}
    bt = s["bt"]
    if bt and bt["connected"] and bt.get("vehicleId") is not None:
        return {"via": "bluetooth", "vehicleId": bt["vehicleId"]}
    a = s["activity"]
    if a and a["kind"] == "automotive" and t - a["t"] < 5 * 60000:
        return {"via": "activiteit", "vehicleId": ctx.get("defaultVehicleId")}
    return None


def _idle_fix(s, out, fix, kmh, ctx, cfg, set_status):
    if not in_registration_window(fix["t"], cfg):
        s["anchor"], s["fastNoSensor"], s["prompted"] = None, 0, False
        set_status("buiten_tijd", fix["t"])
        return
    if not s["anchor"]:
        s["anchor"] = dict(fix)
        return
    a = s["anchor"]
    d = dist_m(a["lat"], a["lon"], fix["lat"], fix["lon"])
    if d <= max(cfg["stop_straal_m"], _acc(fix["acc"], 0) * 1.5):
        a["t"] = fix["t"]
        s["fastNoSensor"] = 0
        if s["status"] == "buiten_tijd":
            set_status("wacht", fix["t"])
        return
    if d < cfg["start_afstand_m"] and kmh < cfg["start_snelheid_kmh"]:
        return
    avg_kmh = d / max(1.0, (fix["t"] - a["t"]) / 1000) * 3.6
    walking = avg_kmh <= cfg["max_lopen_kmh"] and kmh <= cfg["max_lopen_kmh"] * 1.5
    act = s["activity"]["kind"] if s["activity"] and fix["t"] - s["activity"]["t"] < 5 * 60000 else "unknown"
    sensor = _sensor_via(s, ctx, fix["t"])
    human = act in ("walking", "running", "cycling") and not (sensor and sensor["via"] != "activiteit")
    if walking or human:
        s["anchor"], s["fastNoSensor"] = dict(fix), 0
        return
    start = bool(sensor) and (kmh >= cfg["start_snelheid_kmh"] or avg_kmh > cfg["max_lopen_kmh"] * 2 or d >= cfg["start_afstand_m"])
    via = sensor["via"] if sensor else "gps"
    vehicle_id = sensor["vehicleId"] if sensor else None
    if not sensor:
        s["fastNoSensor"] = s["fastNoSensor"] + 1 if kmh >= cfg["gps_start_kmh"] else 0
        if not cfg["sensor_vereist"] and s["fastNoSensor"] >= 2:
            start, via, vehicle_id = True, "gps", ctx.get("defaultVehicleId")
        elif cfg["sensor_vereist"] and s["fastNoSensor"] >= 2 and not s["prompted"]:
            s["prompted"] = True
            out.append({"type": "prompt", "code": "rijdt_u", "t": fix["t"]})
    if not start:
        return
    warnings = []
    if via in ("activiteit", "gps"):
        warnings.append("vervoermiddel_bevestigen")
    if vehicle_id is None:
        warnings.append("voertuig_onbekend")
        out.append({"type": "prompt", "code": "kies_voertuig", "t": fix["t"]})
    s["trip"] = {"startT": a["t"], "startLat": a["lat"], "startLon": a["lon"], "vehicleId": vehicle_id, "via": via, "distM": d,
                 "maxKmh": kmh, "tempStops": 0, "tempStopMs": 0, "warnings": warnings, "pause": None, "parkedT": None, "gpsLost": False}
    s["phase"], s["fastNoSensor"], s["prompted"], s["anchor"] = "driving", 0, False, None
    out.append({"type": "start", "at": a["t"], "lat": a["lat"], "lon": a["lon"], "vehicleId": vehicle_id, "via": via, "warnings": list(warnings)})
    out.append({"type": "point", "t": a["t"], "lat": a["lat"], "lon": a["lon"], "acc": a["acc"], "speed": 0})
    out.append({"type": "point", "t": fix["t"], "lat": fix["lat"], "lon": fix["lon"], "acc": fix["acc"], "speed": fix["speed"]})
    set_status("onderweg", fix["t"])


def _pause_limit_ms(s, ctx, cfg):
    tr = s["trip"]
    p = tr["pause"]
    place = place_at(p["lat"], p["lon"], ctx, cfg)
    bt = s["bt"]
    bt_on = bool(bt and bt["connected"] and tr["vehicleId"] is not None and bt.get("vehicleId") == tr["vehicleId"])
    if place:
        limit = cfg["klant_stilstand_bt_minuten"] if bt_on else cfg["klant_stilstand_minuten"]
    else:
        limit = max(cfg["stilstand_bt_minuten"], cfg["stilstand_minuten"]) if bt_on else cfg["stilstand_minuten"]
    limit *= 60000
    if tr["parkedT"] is not None:
        limit = min(limit, max(0, tr["parkedT"] - p["t"]) + cfg["geparkeerd_minuten"] * 60000)
    return limit


def _check_pause(s, out, t, ctx, cfg):
    if s["phase"] != "paused" or not (s["trip"] and s["trip"]["pause"]):
        return
    if t - s["trip"]["pause"]["t"] >= _pause_limit_ms(s, ctx, cfg):
        _finish(s, out, ctx, cfg, "geparkeerd" if s["trip"]["parkedT"] is not None else "stilstand")


def _tick(s, out, t, ctx, cfg, set_status):
    tr, last = s["trip"], s["last"]
    if s["phase"] == "driving" and tr and last and t - last["t"] > cfg["gps_verlies_seconden"] * 1000:
        if not tr["gpsLost"]:
            tr["gpsLost"] = True
            tr["warnings"].append("gps_kwijt")
            out.append({"type": "prompt", "code": "gps_kwijt", "t": t})
        last_kmh = (last["speed"] or 0) * 3.6
        if last_kmh < 30 or t - last["t"] > (cfg["stilstand_minuten"] * 60 + cfg["gps_verlies_seconden"]) * 1000:
            s["phase"], tr["pause"] = "paused", dict(last)
        set_status("probleem", t)
    _check_pause(s, out, t, ctx, cfg)
    if s["phase"] == "idle" and s["status"] != "buiten_tijd" and not in_registration_window(t, cfg):
        s["anchor"] = None
        set_status("buiten_tijd", t)


def _finish(s, out, ctx, cfg, reason):
    tr = s["trip"]
    p = tr["pause"] or s["last"]
    dist_km = round(tr["distM"]) / 1000
    if dist_km < cfg["min_rit_km"]:
        out.append({"type": "discard", "at": p["t"], "reason": "te_kort", "distKm": dist_km})
    else:
        place = place_at(p["lat"], p["lon"], ctx, cfg)
        warnings = list(tr["warnings"])
        if tr["maxKmh"] > cfg["ov_max_kmh"] and "vervoermiddel_bevestigen" not in warnings:
            warnings.append("vervoermiddel_bevestigen")
        out.append({"type": "end", "at": p["t"], "lat": p["lat"], "lon": p["lon"], "distKm": dist_km,
                    "placeId": place["id"] if place else None, "reason": reason, "tempStops": tr["tempStops"],
                    "tempStopMin": round(tr["tempStopMs"] / 60000), "maxKmh": round(tr["maxKmh"]), "warnings": warnings})
    place = place_at(p["lat"], p["lon"], ctx, cfg)
    s["trip"], s["phase"] = None, "idle"
    last = s["last"]
    still = last and last["t"] > p["t"] and dist_m(p["lat"], p["lon"], last["lat"], last["lon"]) <= max(cfg["stop_straal_m"], _acc(last["acc"], 0) * 1.5)
    s["anchor"] = {**p, "t": last["t"] if still else p["t"]}
    s["status"], s["statusPlace"] = ("bij_klant", place["id"]) if place else ("geparkeerd", None)
    out.append({"type": "status", "status": s["status"], "t": p["t"], "placeId": s["statusPlace"]})
