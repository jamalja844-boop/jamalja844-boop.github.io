"""Automatische rittenregistratie: server-API (toestemming, start/stop, klantherkenning, privé-modus, bevestigen,
km-bron, locaties, planning, voertuigherkenning, live-dashboard, GPS-box) en rapport-totalen.
Alleen fictieve testgegevens: verzonnen coördinaten, geen echte medewerkerslocaties; PDOK wordt nagebootst."""
import io
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest
from openpyxl import Workbook

from app import geocode
from scenario import SCENARIOS, expand

TZ = ZoneInfo("Europe/Amsterdam")
ALL_DAY = {"registratie_dagen": [1, 2, 3, 4, 5, 6, 7], "registratie_van": "00:00", "registratie_tot": "24:00"}
KNOWN = {}  # (lat, lon) afgerond -> PDOK-document


def fake_pdok(url, params):
    if url.endswith("/reverse"):
        doc = KNOWN.get((round(float(params["lat"]), 3), round(float(params["lon"]), 3)))
        return {"response": {"docs": [doc] if doc else []}}
    q = params["q"].lower()
    if "proeflaan 7" in q:
        return {"response": {"docs": [{"straatnaam": "Proeflaan", "huisnummer": 7, "postcode": "3700AA", "woonplaatsnaam": "Zeist",
                                       "centroide_ll": "POINT(5.3001 52.3001)"}]}}
    return {"response": {"docs": []}}


@pytest.fixture(autouse=True, scope="module")
def setup(client, owner):
    geocode.FETCH = fake_pdok
    geocode._reverse.cache_clear()
    r = client.put("/api/admin/settings/automatisch", headers=owner, json=ALL_DAY)
    assert r.status_code == 200, r.text
    yield
    geocode.FETCH = None
    client.put("/api/admin/settings/automatisch", headers=owner,
               json={"registratie_dagen": [1, 2, 3, 4, 5], "registratie_van": "06:00", "registratie_tot": "20:00"})


def ms(dt: datetime) -> float:
    return dt.timestamp() * 1000


def ago(minutes: float) -> datetime:
    return datetime.now(timezone.utc) - timedelta(minutes=minutes)


def cid():
    return "t-" + uuid.uuid4().hex[:16]


def consent(client, h):
    cfg = client.get("/api/me/auto", headers=h).json()
    r = client.post("/api/me/auto/consent", headers=h, json={"aan": True, "versie": cfg["toestemming_versie"]})
    assert r.status_code == 200, r.text
    return cfg


def ev(client, h, kind, at, lat=None, lon=None, **kw):
    return client.post("/api/me/auto/events", headers=h,
                       json={"client_id": kw.pop("client_id", None) or cid(), "kind": kind, "at": ms(at), "lat": lat, "lon": lon, **kw})


def place(client, owner, name, lat, lon, **kw):
    r = client.post("/api/places", headers=owner, json={"name": name, "lat": lat, "lon": lon, **kw})
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------------ toestemming en grenzen
def test_consent_required_and_versioned(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=1000)
    cfg = client.get("/api/me/auto", headers=h).json()
    assert cfg["aan"] is False and "privé-modus" in cfg["toestemming_tekst"].lower()
    assert cfg["config"]["stilstand_minuten"] == 10 and cfg["config"]["registratietijden"]["van"] == "00:00"
    assert ev(client, h, "start", ago(20), 52.2, 5.2, vehicle_id=v["id"]).status_code == 403
    assert client.post("/api/me/auto/consent", headers=h, json={"aan": True, "versie": "oud"}).status_code == 409
    consent(client, h)
    assert client.get("/api/me/auto", headers=h).json()["aan"] is True
    # uitzetten: daarna weer geweigerd
    assert client.post("/api/me/auto/consent", headers=h, json={"aan": False}).json()["aan"] is False
    assert ev(client, h, "start", ago(20), 52.2, 5.2, vehicle_id=v["id"]).status_code == 403
    # beheerder zet het uit: aanzetten kan niet
    client.put("/api/admin/settings/automatisch", headers=owner, json={**ALL_DAY, "toegestaan": False})
    assert client.post("/api/me/auto/consent", headers=h, json={"aan": True, "versie": cfg["toestemming_versie"]}).status_code == 403
    client.put("/api/admin/settings/automatisch", headers=owner, json={**ALL_DAY, "toegestaan": True})


def test_registration_window_enforced_in_backend(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=1000)
    consent(client, h)
    client.put("/api/admin/settings/automatisch", headers=owner,
               json={"registratie_dagen": [1, 2, 3, 4, 5], "registratie_van": "06:00", "registratie_tot": "20:00"})
    try:
        today = datetime.now(TZ)
        sat = (today - timedelta(days=(today.weekday() - 5) % 7 or 7)).replace(hour=10, minute=0, second=0, microsecond=0)
        assert sat.weekday() == 5 and sat < today
        r = ev(client, h, "start", sat, 52.21, 5.21, vehicle_id=v["id"])
        assert r.status_code == 409 and "registratietijden" in r.json()["detail"]
        night = (today - timedelta(days=1)).replace(hour=3, minute=0, second=0, microsecond=0)
        assert ev(client, h, "start", night, 52.21, 5.21, vehicle_id=v["id"]).status_code == 409
    finally:
        client.put("/api/admin/settings/automatisch", headers=owner, json=ALL_DAY)
    # toekomst en verkeerd voertuig
    assert ev(client, h, "start", datetime.now(timezone.utc) + timedelta(minutes=10), 52.21, 5.21, vehicle_id=v["id"]).status_code == 422
    assert ev(client, h, "start", ago(5), 52.21, 5.21).status_code == 422  # geen voertuig


def test_vehicle_permissions_and_links(client, owner, make_driver, make_vehicle):
    d1, h1 = make_driver()
    d2, h2 = make_driver()
    v1 = make_vehicle(start_km=100)
    v2 = make_vehicle(start_km=200)
    consent(client, h1)
    r = client.put(f"/api/vehicles/{v1['id']}/drivers", headers=owner, json={"driver_ids": [d1["id"], d2["id"]]})
    assert r.json()["bestuurders"] == sorted([d1["id"], d2["id"]])
    assert client.put(f"/api/vehicles/{v2['id']}/drivers", headers=owner, json={"driver_ids": [999999]}).status_code == 422
    ident = f"AA:BB:CC:{uuid.uuid4().hex[:2]}:{uuid.uuid4().hex[:2]}:01".upper()
    assert client.post(f"/api/vehicles/{v1['id']}/links", headers=owner, json={"identifier": ident, "label": "Auto-BT"}).status_code == 200
    # elke auto uniek: dezelfde koppeling (ook in kleine letters) bij een ander voertuig wordt geweigerd
    assert client.post(f"/api/vehicles/{v2['id']}/links", headers=owner, json={"identifier": ident.lower()}).status_code == 409
    rec = client.get(f"/api/vehicles/{v1['id']}/recognition", headers=owner).json()
    assert rec["koppelingen"][0]["identifier"] == ident and set(rec["bestuurders"]) == {d1["id"], d2["id"]}
    cfg = client.get("/api/me/auto", headers=h1).json()
    vs = {x["id"]: x for x in cfg["voertuigen"]}
    assert v1["id"] in vs and v2["id"] not in vs and vs[v1["id"]]["koppelingen"][0]["id"] == ident
    r = ev(client, h1, "start", ago(30), 52.31, 5.31, vehicle_id=v2["id"])
    assert r.status_code == 403
    # chauffeur mag geen koppelingen beheren
    assert client.post(f"/api/vehicles/{v1['id']}/links", headers=h1, json={"identifier": "XX:YY"}).status_code == 403


# ------------------------------------------------------------------ praktijkvoorbeeld: klant, onbekend adres
def test_customer_arrival_unknown_address_and_idempotency(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=50000)
    consent(client, h)
    office = place(client, owner, "Kantoor test A", 52.4001, 5.4001, category="kantoor", street="Laan van Proef", house_number="1",
                   postcode="3706gs", city="Zeist")
    assert office["postcode"] == "3706 GS" and office["adres"].startswith("Laan van Proef 1")
    cust = place(client, owner, "Klant Utrecht A", 52.4101, 5.3001, company="Fictief BV", street="Klantweg", house_number="5",
                 postcode="3500AA", city="Utrecht", tijd_location_id=77, radius_m=100)
    # 1) vertrek bij kantoor (08:00 in het voorbeeld)
    t0 = ago(150)
    c1 = cid()
    r = ev(client, h, "start", t0, 52.40012, 5.40008, vehicle_id=v["id"], via="bluetooth", client_id=c1,
           points=[{"at": (t0 + timedelta(seconds=30)).isoformat(), "lat": 52.401, "lon": 5.39, "accuracy": 8}])
    assert r.status_code == 200, r.text
    rit = r.json()["rit"]
    assert rit["automatisch"] is True and rit["via"] == "bluetooth" and rit["van_plaats"] == "Kantoor test A"
    assert rit["van"].startswith("Laan van Proef 1")
    again = ev(client, h, "start", t0, 52.40012, 5.40008, vehicle_id=v["id"], client_id=c1)
    assert again.json()["dubbel"] is True and again.json()["trip_id"] == r.json()["trip_id"]
    # tweede start tijdens een rit: geweigerd (geen dubbele ritten)
    assert ev(client, h, "start", ago(140), 52.40012, 5.40008, vehicle_id=v["id"]).status_code == 409
    live = client.get("/api/live", headers=owner).json()
    me = next(x for x in live if x["bestuurder_id"] == d["id"])
    assert me["status"] == "onderweg" and me["kleur"] == "groen" and me["rit"]["vertrekadres"]
    # 2) aankomst bij klant om t0+30; de app meldt pas na 2 min stilstand, maar de aankomsttijd is het stilstandmoment
    arr = t0 + timedelta(minutes=30)
    r = ev(client, h, "end", arr, 52.41005, 5.30008, dist_km=8.4, temp_stops=2, temp_stop_min=3)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["inklokken"] == {"location_id": 77, "naam": "Klant Utrecht A"}
    rit = body["rit"]
    assert rit["naar_plaats"] == "Klant Utrecht A" and rit["km"] == 8 and rit["km_bron"] == {"begin": "berekend", "eind": "berekend"}
    assert rit["tijdelijke_stops"] == 2 and rit["stilstand_min"] == 3
    trip = client.get(f"/api/trips/{body['trip_id']}", headers=owner).json()
    assert trip["customer"] == "Fictief BV" and trip["end_km"] == 50008
    assert abs((datetime.fromisoformat(trip["end_at"]) - arr).total_seconds()) < 0.002  # stilstandmoment, niet het opslagmoment
    assert any(w["code"] == "km_berekend" for w in trip["warnings"])
    me = next(x for x in client.get("/api/live", headers=owner).json() if x["bestuurder_id"] == d["id"])
    assert me["status"] == "bij_klant" and me["kleur"] == "blauw" and me["plaats"] == "Klant Utrecht A"
    if arr.astimezone(TZ).date() == datetime.now(TZ).date():  # kort na middernacht was dit bezoek gisteren
        assert me["bezocht"] and me["bezocht"][0]["naam"] == "Klant Utrecht A"
    # 3) nieuwe rit; aankomst op een onbekend adres (geen PDOK-resultaat): alleen coördinaten + vraag om te benoemen
    t2 = t0 + timedelta(minutes=90)
    assert ev(client, h, "start", t2, 52.41005, 5.30008, vehicle_id=v["id"], via="bluetooth").status_code == 200
    arr2 = t2 + timedelta(minutes=45)
    r = ev(client, h, "end", arr2, 52.5555, 5.5555, dist_km=21.6)
    rit = r.json()["rit"]
    assert rit["naar_plaats"] is None and rit["naar"].startswith("Coördinaten")
    codes = [q["code"] for q in rit["open_vragen"]]
    assert codes == ["adres"]
    tid = r.json()["trip_id"]
    open_q = client.get("/api/me/auto/open", headers=h).json()
    assert [x["id"] for x in open_q if x["open_vragen"]] == [tid]
    # benoemen: wordt een locatie en de volgende keer herkend
    r = client.post(f"/api/me/trips/{tid}/confirm", headers=h, json={"code": "adres", "naam": "Leverancier Proef", "categorie": "leverancier"})
    assert r.status_code == 200, r.text
    assert r.json()["open_vragen"] == [] and r.json()["naar_plaats"] == "Leverancier Proef"
    assert client.post(f"/api/me/trips/{tid}/confirm", headers=h, json={"code": "adres", "naam": "x"}).status_code == 409
    t3 = arr2 + timedelta(minutes=5)
    ev(client, h, "start", t3, 52.5555, 5.5555, vehicle_id=v["id"])
    r = ev(client, h, "end", t3 + timedelta(minutes=10), 52.40011, 5.40011, dist_km=20)
    assert r.json()["rit"]["naar_plaats"] == "Kantoor test A"
    ps = client.get("/api/places", headers=owner, params={"q": "Leverancier Proef"}).json()
    assert ps and ps[0]["categorie"] == "leverancier" and ps[0]["bron"] == "app"
    # gemeten eindstand (dashboardfoto/handmatig) vervangt de berekende; alleen de laatste rit van het voertuig
    last = r.json()["trip_id"]
    assert client.post(f"/api/me/trips/{tid}/odometer", headers=h, json={"km": 50031}).status_code == 409
    r = client.post(f"/api/me/trips/{last}/odometer", headers=h, json={"km": 50052})
    assert r.status_code == 200, r.text
    assert r.json()["km_bron"] == {"begin": "berekend", "eind": "gemeten"} and r.json()["km"] == 22
    full = client.get(f"/api/trips/{last}", headers=owner).json()
    assert full["end_km"] == 50052 and full["end_km_source"] == "gemeten"


def test_reverse_geocode_used_for_unknown_place(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=7000)
    consent(client, h)
    KNOWN[(52.611, 5.611)] = {"straatnaam": "Proefstraat", "huisnummer": 12, "huisletter": "a", "postcode": "1234AB",
                              "woonplaatsnaam": "Teststad"}
    ev(client, h, "start", ago(60), 52.6201, 5.6201, vehicle_id=v["id"])
    r = ev(client, h, "end", ago(30), 52.611, 5.611, dist_km=3)
    rit = r.json()["rit"]
    trip = client.get(f"/api/trips/{r.json()['trip_id']}", headers=owner).json()
    assert trip["end_address"] == "Proefstraat 12a, 1234 AB Teststad"
    assert [q["code"] for q in rit["open_vragen"]] == ["locatie"]  # bekend adres, nieuwe plek: optioneel opslaan
    # overslaan haalt de vraag weg zonder iets op te slaan
    r = client.post(f"/api/me/trips/{trip['id']}/confirm", headers=h, json={"code": "locatie", "overslaan": True})
    assert r.json()["open_vragen"] == []


def test_same_street_planning_and_doubt(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=9000)
    consent(client, h)
    # twee klanten ±15 m uit elkaar in dezelfde straat
    a = place(client, owner, "Straatklant 10", 52.7000, 5.7000, street="Proefstraat", house_number="10")
    b = place(client, owner, "Straatklant 14", 52.70013, 5.7000, street="Proefstraat", house_number="14")
    # zonder planning: twijfel -> bevestigen met kandidaten
    ev(client, h, "start", ago(200), 52.75, 5.75, vehicle_id=v["id"])
    r = ev(client, h, "end", ago(180), 52.70006, 5.7000, dist_km=6)
    rit = r.json()["rit"]
    q = next(x for x in rit["open_vragen"] if x["code"] == "klant")
    assert {c["id"] for c in q["kandidaten"]} == {a["id"], b["id"]}
    tid = r.json()["trip_id"]
    assert client.post(f"/api/me/trips/{tid}/confirm", headers=h, json={"code": "klant", "place_id": 1}).status_code == 422
    r = client.post(f"/api/me/trips/{tid}/confirm", headers=h, json={"code": "klant", "place_id": b["id"]})
    assert r.json()["naar_plaats"] == "Straatklant 14" and r.json()["open_vragen"] == []
    # met planning voor de dag van aankomst: geen vraag, de geplande klant wordt gekozen
    today = ago(150).astimezone(TZ).date().isoformat()
    pv = client.post("/api/planning", headers=owner, json={"place_id": a["id"], "driver_id": d["id"], "visit_date": today})
    assert pv.status_code == 200
    ev(client, h, "start", ago(170), 52.70006, 5.7000, vehicle_id=v["id"])
    r = ev(client, h, "end", ago(150), 52.70008, 5.7000, dist_km=1)  # dichter bij 14, maar 10 staat gepland
    assert r.json()["rit"]["naar_plaats"] == "Straatklant 10" and r.json()["rit"]["open_vragen"] == []
    plan = client.get("/api/planning", headers=owner, params={"d_from": today, "d_to": today}).json()
    assert any(p["place_id"] == a["id"] and p["bestuurder"] == d["name"] for p in plan)
    assert client.delete(f"/api/planning/{pv.json()['id']}", headers=owner).json() == {"ok": True}


# ------------------------------------------------------------------ privé, vervoermiddel, vervallen
def test_private_mode_stores_no_location(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=3000)
    consent(client, h)
    place(client, owner, "Klant bij privé", 52.8000, 5.8000)
    pts = [{"at": ago(55).isoformat(), "lat": 52.81, "lon": 5.81, "accuracy": 5}]
    r = ev(client, h, "start", ago(60), 52.8000, 5.8000, vehicle_id=v["id"], private=True, points=pts)
    assert r.status_code == 200
    live = [x for x in client.get("/api/live", headers=owner).json() if x["bestuurder_id"] == d["id"]]
    assert live[0]["status"] == "prive" and live[0]["lat"] is None and live[0]["rit"] is None
    client.post("/api/me/auto/live", headers=h, json={"status": "onderweg", "lat": 52.82, "lon": 5.82})
    live = [x for x in client.get("/api/live", headers=owner).json() if x["bestuurder_id"] == d["id"]]
    assert live[0]["lat"] is None
    r = ev(client, h, "end", ago(20), 52.8000, 5.8000, dist_km=12, points=pts)
    tid = r.json()["trip_id"]
    t = client.get(f"/api/trips/{tid}", headers=owner).json()
    assert t["start_address"] == t["end_address"] == "Privé (adres niet vastgelegd)"
    assert t["start_lat"] is None and t["end_lat"] is None and t["end_place_id"] is None and t["customer"] in ("", None)
    assert t["punten_aantal"] == 0 and t["regel"]["km"] == 12 and r.json()["rit"]["open_vragen"] == []
    route = client.get(f"/api/live/{d['id']}/route", headers=owner).json()
    assert route == []


def test_vehicle_confirmation_no_cancels_trip_and_discard(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=4000)
    consent(client, h)
    ev(client, h, "start", ago(100), 52.9, 5.9, vehicle_id=v["id"], warnings=["vervoermiddel_bevestigen"])
    r = ev(client, h, "end", ago(60), 52.6, 5.9, dist_km=33, warnings=["vervoermiddel_bevestigen", "gps_kwijt"])
    rit = r.json()["rit"]
    assert [q["code"] for q in rit["open_vragen"]].count("vervoermiddel") == 1
    tid = r.json()["trip_id"]
    trip = client.get(f"/api/trips/{tid}", headers=owner).json()
    assert any(w["code"] == "gps_kwijt" for w in trip["warnings"])
    assert client.post(f"/api/me/trips/{tid}/confirm", headers=h, json={"code": "vervoermiddel"}).status_code == 422
    r = client.post(f"/api/me/trips/{tid}/confirm", headers=h, json={"code": "vervoermiddel", "ja": False})
    assert r.status_code == 200
    assert client.get(f"/api/trips/{tid}", headers=owner).json()["status"] == "geannuleerd"
    # te korte verplaatsing: vervalt, punten weg
    t0 = ago(50)
    ev(client, h, "start", t0, 52.9, 5.9, vehicle_id=v["id"])
    pts = [{"at": (t0 + timedelta(seconds=20)).isoformat(), "lat": 52.9001, "lon": 5.9, "accuracy": 5}]
    r = ev(client, h, "discard", ago(45), 52.9001, 5.9, reason="te_kort", points=pts)
    assert r.json()["vervallen"] is True
    t = client.get(f"/api/trips/{r.json()['trip_id']}", headers=owner).json()
    assert t["status"] == "geannuleerd" and t["punten_aantal"] == 0
    assert ev(client, h, "end", ago(40), 52.9, 5.9).status_code == 409  # geen actieve rit meer
    # na vervallen: de volgende rit begint gewoon weer bij de vorige eindstand
    r = ev(client, h, "start", ago(30), 52.9, 5.9, vehicle_id=v["id"])
    assert client.get(f"/api/trips/{r.json()['trip_id']}", headers=owner).json()["start_km"] == 4000  # "geen autorit": die km tellen niet


def test_manual_trip_not_touched_by_auto_end(client, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=1500)
    consent(client, h)
    r = client.post("/api/me/trips/start", headers=h, json={"vehicle_id": v["id"], "kind": "zakelijk", "km": 1500, "address": "Proefweg 1"})
    assert r.status_code == 200
    assert ev(client, h, "end", ago(1), 52.1, 5.1, dist_km=5).status_code == 409
    assert ev(client, h, "start", ago(1), 52.1, 5.1, vehicle_id=v["id"]).status_code == 409
    client.post("/api/me/trips/stop", headers=h, json={"km": 1505, "address": "Proefweg 9"})


# ------------------------------------------------------------------ locaties: beheer en import
def test_places_crud_import_and_private_places(client, owner, make_driver):
    d, h = make_driver()
    assert client.post("/api/places", headers=owner, json={"name": "x", "category": "prive", "lat": 1, "lon": 1}).status_code == 422
    p = client.post("/api/places", headers=owner, json={"name": "Gezocht", "street": "Proeflaan", "house_number": "7", "city": "Zeist"}).json()
    assert (p["lat"], p["lon"]) == (52.3001, 5.3001)  # PDOK (nagebootst) vond de coördinaten
    p2 = client.put(f"/api/places/{p['id']}", headers=owner, json={"name": "Gezocht 2", "category": "tankstation", "lat": 52.3, "lon": 5.3,
                                                                    "radius_m": 50}).json()
    assert p2["categorie"] == "tankstation" and p2["straal"] == 50
    assert client.delete(f"/api/places/{p['id']}", headers=owner).status_code == 428
    assert client.delete(f"/api/places/{p['id']}", headers=owner, params={"bevestig": True}).json() == {"ok": True}
    # CSV uit CLEAN BUSINESS PRO (zelfde kolommen als de export daar)
    csv = ("externe_id;klant;locatie;adres;postcode;plaats;lat;lon;type;bezoekdagen;starttijd\n"
           "business:901;Proef BV;Hoofdkantoor Proef;Importweg 3;3700ab;Zeist;52,3501;5,3501;kantoor;ma,wo;07:30\n"
           "business:902;Proef BV;Filiaal Proef;Importweg 9;3700AB;Zeist;;;winkel;vr;\n").encode("utf-8-sig")
    files = {"file": ("locaties.csv", csv, "text/csv")}
    pre = client.post("/api/places/import", headers=owner, files=files, data={"voorbeeld": "true"}).json()
    assert pre["regels"] == 2 and pre["koppeling"]["external_ref"] == "externe_id"
    files = {"file": ("locaties.csv", csv, "text/csv")}
    st = client.post("/api/places/import", headers=owner, files=files).json()
    assert st["nieuw"] == 2 and st["zonder_coordinaten"] == 1, st
    files = {"file": ("locaties.csv", csv, "text/csv")}
    st = client.post("/api/places/import", headers=owner, files=files).json()
    assert st["nieuw"] == 0 and st["bijgewerkt"] == 2  # geen dubbelen
    rows = client.get("/api/places", headers=owner, params={"q": "Proef BV"}).json()
    hq = next(r for r in rows if r["naam"] == "Hoofdkantoor Proef")
    assert hq["bron"] == "business" and hq["postcode"] == "3700 AB" and hq["bezoekdagen"] == [0, 2] and hq["bezoektijd"] == "07:30"
    assert hq["lat"] == 52.3501
    # Excel met huisnummer in de straatkolom en een andere categorie
    wb = Workbook()
    ws = wb.active
    ws.append(["Naam", "Straat", "Postcode", "Woonplaats", "Categorie", "Latitude", "Longitude"])
    ws.append(["Garage Proef", "Sleutelstraat 21b", "3701AA", "Zeist", "garage", 52.36, 5.36])
    ws.append(["Onbekend soort", "Ergens 1", "", "", "ruimteschip", 1, 1])
    b = io.BytesIO()
    wb.save(b)
    files = {"file": ("locaties.xlsx", b.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
    st = client.post("/api/places/import", headers=owner, files=files).json()
    assert st["nieuw"] == 1 and len(st["fouten"]) == 1
    g = client.get("/api/places", headers=owner, params={"q": "Garage Proef"}).json()[0]
    assert (g["straat"], g["huisnummer"], g["categorie"]) == ("Sleutelstraat", "21b", "garage")
    # chauffeur: eigen privélocatie aanmaken via een rit is mogelijk, maar kantoor ziet hem niet
    assert client.get("/api/places", headers=h).status_code == 403
    assert all(x["categorie"] != "prive" for x in client.get("/api/places", headers=owner).json())


def test_private_place_only_for_driver(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    d2, h2 = make_driver()
    v = make_vehicle(start_km=100)
    consent(client, h)
    ev(client, h, "start", ago(90), 53.01, 6.01, vehicle_id=v["id"])
    r = ev(client, h, "end", ago(60), 53.1, 6.1, dist_km=12)
    tid = r.json()["trip_id"]
    r = client.post(f"/api/me/trips/{tid}/confirm", headers=h, json={"code": "adres", "naam": "Thuis", "categorie": "prive"})
    assert r.status_code == 200
    mine = client.get("/api/me/places", headers=h).json()
    thuis = next(p for p in mine if p["naam"] == "Thuis")
    assert thuis["eigen"] is True
    assert all(p["naam"] != "Thuis" for p in client.get("/api/me/places", headers=h2).json())
    assert all(p["naam"] != "Thuis" for p in client.get("/api/places", headers=owner).json())
    assert client.delete(f"/api/me/places/{thuis['id']}", headers=h2).status_code == 403
    assert client.delete(f"/api/me/places/{thuis['id']}", headers=h).json() == {"ok": True}


# ------------------------------------------------------------------ GPS-box / OBD-II met dezelfde detector
def test_gps_box_automatic_trip(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=20000)
    sc = next(s for s in SCENARIOS if s["name"] == "GPS-box")
    shift = 1.2  # eigen, verzonnen coördinaten voor deze test
    klant = place(client, owner, "Box-klant", 52.07 + shift, 5.08)
    ident = f"box-{uuid.uuid4().hex[:6]}"
    r = client.post("/api/hardware", headers=owner, json={"name": "Autobox", "device_ident": ident, "vehicle_id": v["id"]})
    dev_id, tok = r.json()["id"], r.json()["token"]
    # auto_trips zonder bestuurder kan niet
    assert client.put(f"/api/hardware/{dev_id}", headers=owner, json={"name": "Autobox", "device_ident": ident, "vehicle_id": v["id"],
                                                                     "auto_trips": True}).status_code == 422
    r = client.put(f"/api/hardware/{dev_id}", headers=owner, json={"name": "Autobox", "device_ident": ident, "vehicle_id": v["id"],
                                                                  "auto_trips": True, "driver_id": d["id"]})
    assert r.status_code == 200, r.text
    base = datetime.now(timezone.utc) - timedelta(minutes=50)
    orig = datetime.fromisoformat(sc["start"]).timestamp() * 1000
    locs = [e for e in expand(sc) if e["type"] == "loc"]
    total = len(locs)
    for i, e in enumerate(locs):
        t = base.timestamp() + (e["t"] - orig) / 1000
        data = {"id": ident, "lat": f"{e['lat'] + shift:.6f}", "lon": f"{e['lon']:.6f}", "accuracy": "8", "timestamp": str(int(t))}
        if e["speed"] is not None:
            data["speed"] = f"{e['speed'] * 3.6 / 1.852:.2f}"  # OsmAnd: knopen
        data["odometer"] = str(int(20000_000 + 13_500 * min(1, max(0, (i - 20) / 40))))
        if i == 0:
            data["ignition"] = "true"
        assert client.post(f"/api/hw/osmand/{tok}", data=data).status_code == 200
    day = datetime.now(TZ).date()
    trips = client.get("/api/trips", headers=owner, params={"vehicle_id": v["id"], "d_from": (day - timedelta(days=1)).isoformat(),
                                                            "d_to": day.isoformat()}).json()
    auto = [t for t in trips if t["automatisch"] and t["status"] != "geannuleerd"]
    assert len(auto) == 1, trips
    t = client.get(f"/api/trips/{auto[0]['id']}", headers=owner).json()
    assert t["status"] == "afgerond" and t["via"] == "gps-box" and t["end_place_id"] == klant["id"]
    st = datetime.fromisoformat(t["start_at"])
    en = datetime.fromisoformat(t["end_at"])
    assert abs((st - (base + timedelta(minutes=10))).total_seconds()) <= 30
    assert abs((en - (base + timedelta(minutes=30))).total_seconds()) <= 30
    assert t["start_km"] == 20000 and t["end_km"] == 20014 and t["end_km_source"] == "gemeten"
    assert t["punten_aantal"] >= 30
    dev = next(x for x in client.get("/api/hardware", headers=owner).json() if x["id"] == dev_id)
    assert "auto_state" not in dev and dev["auto_status"]
    assert total > 60


# ------------------------------------------------------------------ rapport per klant = rittenrapport
def test_customer_report_totals_match_trips(client, owner):
    day = datetime.now(TZ).date()
    p = {"kind": "aangepast", "start": (day - timedelta(days=2)).isoformat(), "end": day.isoformat()}
    cust = client.get("/api/reports/customers", headers=owner, params={**p, "format": "json"})
    assert cust.status_code == 200, cust.text
    cust = cust.json()
    per = {r["klant"]: r for r in cust["klanten"]}
    assert "Fictief BV" in per and per["Fictief BV"]["km"] == 8 and per["Fictief BV"]["bezoeken"] == 1
    # totalen per klant == totalen van de losse ritten == de rittenlijst
    assert cust["per_klant"]["km"] == cust["ritten"]["km"] == sum(r["km"] for r in cust["klanten"])
    assert cust["per_klant"]["reistijd_min"] == cust["ritten"]["reistijd_min"]
    rows = client.get("/api/trips", headers=owner, params={"d_from": p["start"], "d_to": p["end"]}).json()
    biz = [r for r in rows if r["status"] == "afgerond" and r["klant"] and r["fiscaal"] == "zakelijk"]
    assert sum(r["km"] for r in biz) == cust["ritten"]["km"] and len(biz) == sum(r["bezoeken"] for r in cust["klanten"])
    for fmt in ("pdf", "xlsx"):
        r = client.get("/api/reports/customers", headers=owner, params={**p, "format": fmt})
        assert r.status_code == 200 and len(r.content) > 500, fmt
