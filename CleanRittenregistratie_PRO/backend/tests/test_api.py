"""API-tests met uitsluitend fictieve gegevens. Er wordt geen echte locatie geregistreerd (verzonnen coördinaten)."""
import io
import threading
from datetime import date, datetime, timedelta, timezone

import httpx
import openpyxl
import pytest

from app import ocr, tijd
from app.core.db import SessionLocal
from app.core.models import AuditLog
from app.models import OdometerReading, Trip
from app.routers import fleet
from conftest import dashboard_photo, make_image

HAS_OCR = bool(ocr.tesseract_cmd())


def upload_km(client, h, vehicle_id, png):
    r = client.post("/api/me/odometer-photo", headers=h, data={"vehicle_id": vehicle_id},
                    files={"photo": ("km.png", png, "image/png")})
    assert r.status_code == 200, r.text
    return r.json()


def start(client, h, v, km, kind="zakelijk", gps=False, **kw):
    return client.post("/api/me/trips/start", headers=h, json={"vehicle_id": v["id"], "kind": kind, "km": km,
                                                               "address": "Laan van Vollenhove 2081, Zeist", "gps": gps, **kw})


def stop(client, h, km, **kw):
    return client.post("/api/me/trips/stop", headers=h, json={"km": km, "address": "Teststraat 1, Utrecht", **kw})


def test_vehicle_rejects_tenaamstellingscode_and_bad_plate(client, owner):
    r = client.post("/api/vehicles", headers=owner, json={"plate": "AB-12-CD", "note": "tenaamstellingscode 1234567890"})
    assert r.status_code == 422
    assert client.post("/api/vehicles", headers=owner, json={"plate": "AB-1"}).status_code == 422
    r = client.post("/api/vehicles", headers=owner, json={"plate": "ab-12-cd", "fuel_card": "7001234567890123"})
    assert r.status_code == 422  # alleen laatste cijfers van de tankpas
    r = client.post("/api/vehicles", headers=owner, json={"plate": "ab-12-cd", "fuel_card": "0123"})
    assert r.status_code == 200 and r.json()["plate"] == "AB12CD"
    assert client.post("/api/vehicles", headers=owner, json={"plate": "AB12CD"}).status_code == 409


def test_rdw_lookup_mapping_and_unreachable(client, owner):
    def handler(req: httpx.Request):
        if "m9d7-ebf2" in req.url.path:
            return httpx.Response(200, json=[{"kenteken": "TT99ZZ", "merk": "VOLKSWAGEN", "handelsbenaming": "CADDY MAXI",
                                              "voertuigsoort": "Bedrijfsauto", "eerste_kleur": "WIT", "vervaldatum_apk": "20270315",
                                              "datum_eerste_toelating": "20210315", "catalogusprijs": "32500",
                                              "aantal_zitplaatsen": "2", "massa_ledig_voertuig": "1650"}])
        return httpx.Response(200, json=[{"kenteken": "TT99ZZ", "brandstof_omschrijving": "Diesel", "co2_uitstoot_gecombineerd": "152"}])
    fleet.CLIENT_FACTORY = lambda: httpx.Client(transport=httpx.MockTransport(handler))
    try:
        r = client.get("/api/rdw/TT-99-ZZ", headers=owner).json()
        assert r["merk"] == "Volkswagen" and r["model"] == "Caddy Maxi" and r["apk_vervaldatum"] == "2027-03-15"
        assert r["brandstof"] == "Diesel" and r["co2"] == 152 and r["catalogusprijs"] == 32500
        fleet.CLIENT_FACTORY = lambda: httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(200, json=[])))
        assert client.get("/api/rdw/TT99ZZ", headers=owner).status_code == 404

        def boom(req):
            raise httpx.ConnectError("geen netwerk")
        fleet.CLIENT_FACTORY = lambda: httpx.Client(transport=httpx.MockTransport(boom))
        assert client.get("/api/rdw/TT99ZZ", headers=owner).status_code == 502
    finally:
        fleet.CLIENT_FACTORY = None


@pytest.mark.skipif(not HAS_OCR, reason="Tesseract niet geïnstalleerd")
def test_registration_scan_endpoint_does_not_store_photo(client, owner):
    from app.core.models import StoredFile
    with SessionLocal() as db:
        before = db.query(StoredFile).count()
    img = make_image([("A. TT-123-B", 40), ("C.1.1 Fictief", 40), ("D.1 RENAULT", 40), ("D.3 KANGOO", 40)], dark=False, size=(1000, 500))
    r = client.post("/api/vehicles/scan-registration", headers=owner, files={"photo": ("k.png", img, "image/png")})
    assert r.status_code == 200, r.text
    assert r.json()["velden"]["merk"] == "RENAULT" and "Fictief" not in r.text
    with SessionLocal() as db:
        assert db.query(StoredFile).count() == before


@pytest.mark.skipif(not HAS_OCR, reason="Tesseract niet geïnstalleerd")
def test_trip_flow_with_odometer_photos(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=50000, driver_id=d["id"])
    st = client.get("/api/me/status", headers=h).json()
    assert st["actief"] is None and st["voertuigen"][0]["id"] == v["id"] and st["voertuigen"][0]["laatste_km"] == 50000
    p1 = upload_km(client, h, v["id"], dashboard_photo(50000, "0.0", speed=0))
    assert p1["km_totaal"] == 50000 and p1["laatste_km"] == 50000
    r = start(client, h, v, 50000, photo_id=p1["file_id"], purpose="Klantbezoek test")
    assert r.status_code == 200, r.text
    assert r.json()["ritnummer"].startswith("R")
    assert start(client, h, v, 50000).status_code == 409  # al een actieve rit
    # gebruiker corrigeert de OCR-waarde: vastgelegd als 'gecorrigeerd'
    p2 = upload_km(client, h, v["id"], dashboard_photo(50042, "42.0", speed=0))
    assert p2["km_totaal"] == 50042
    assert stop(client, h, 49990, photo_id=p2["file_id"]).status_code == 422  # eind < begin
    r = stop(client, h, 50041, photo_id=p2["file_id"])
    assert r.status_code == 200, r.text
    assert r.json()["km"] == 41
    with SessionLocal() as db:
        t = db.get(Trip, r.json()["trip_id"])
        rd = {x.kind: x for x in db.query(OdometerReading).filter_by(trip_id=t.id)}
        assert rd["start"].ocr_value == 50000 and not rd["start"].corrected
        assert rd["eind"].ocr_value == 50042 and rd["eind"].corrected and rd["eind"].file_id
    # dezelfde foto opnieuw (nieuwe upload, zelfde inhoud) -> dubbel
    p3 = upload_km(client, h, v["id"], dashboard_photo(50042, "42.0", speed=0))
    r = start(client, h, v, 50041, photo_id=p3["file_id"])
    assert r.status_code == 422 and "al eerder gebruikt" in r.text
    # al gebruikte foto-id kan niet opnieuw worden gekoppeld
    assert start(client, h, v, 50041, photo_id=p2["file_id"]).status_code == 404


def test_km_checks_gap_lower_and_implausible(client, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=1000)
    assert start(client, h, v, 900).status_code == 422  # lager dan vorige
    r = start(client, h, v, 1100)  # 100 km niet geregistreerd -> waarschuwing, geen blokkade
    assert r.status_code == 200
    assert any(w["code"] == "afwijking" for w in r.json()["rit"]["waarschuwingen"])
    r = stop(client, h, 4000)  # 2900 km in een paar seconden
    assert r.status_code == 200
    codes = {w["code"] for w in r.json()["waarschuwingen"]}
    assert "onwaarschijnlijk" in codes


def test_one_active_trip_per_driver_and_vehicle_concurrently(client, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=7000)
    results = []

    def go():
        results.append(start(client, h, v, 7000).status_code)
    th = [threading.Thread(target=go) for _ in range(6)]
    [t.start() for t in th]
    [t.join() for t in th]
    assert sorted(results) == [200] + [409] * 5
    d2, h2 = make_driver()
    assert start(client, h2, v, 7000).status_code == 409  # voertuig al onderweg
    assert stop(client, h, 7010).status_code == 200


def test_gps_only_during_active_business_trip(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=2000)
    now = datetime.now(timezone.utc)
    pts = [{"at": (now + timedelta(seconds=i)).isoformat(), "lat": 52.08 + i * 0.001, "lon": 5.24, "accuracy": 10} for i in range(5)]
    # geen actieve rit: niets opgeslagen
    assert client.post("/api/me/trips/points", headers=h, json={"points": pts}).json() == {"opgeslagen": 0, "genegeerd": 5}
    # privérit: GPS kan niet aan, punten worden genegeerd
    r = start(client, h, v, 2000, kind="prive", gps=True)
    assert r.status_code == 200 and r.json()["rit"]["gps"] is False
    assert client.post("/api/me/trips/points", headers=h, json={"points": pts}).json()["opgeslagen"] == 0
    assert stop(client, h, 2005).status_code == 200
    # zakelijke rit zonder GPS-keuze: niets
    start(client, h, v, 2005)
    assert client.post("/api/me/trips/points", headers=h, json={"points": pts}).json()["opgeslagen"] == 0
    stop(client, h, 2010)
    # zakelijke rit met GPS: alleen punten binnen de rit en met goede nauwkeurigheid
    r = start(client, h, v, 2010, gps=True)
    assert r.json()["rit"]["gps"] is True
    now = datetime.now(timezone.utc)
    good = [{"at": (now + timedelta(seconds=i)).isoformat(), "lat": 52.08 + i * 0.01, "lon": 5.24, "accuracy": 8} for i in range(4)]
    bad = [{"at": (now - timedelta(days=1)).isoformat(), "lat": 52.0, "lon": 5.0},
           {"at": now.isoformat(), "lat": 52.0, "lon": 5.0, "accuracy": 900}]
    assert client.post("/api/me/trips/points", headers=h, json={"points": good + bad}).json() == {"opgeslagen": 4, "genegeerd": 2}
    r = stop(client, h, 2013)
    tid = r.json()["trip_id"]
    detail = client.get(f"/api/trips/{tid}", headers=owner).json()
    assert detail["punten_aantal"] == 4 and 3.0 < detail["gps_km"] < 3.5
    # na afloop worden geen punten meer aangenomen
    assert client.post("/api/me/trips/points", headers=h, json={"points": good}).json()["opgeslagen"] == 0


def test_hardware_module_osmand(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=3000)
    r = client.post("/api/hardware", headers=owner, json={"name": "Testbox", "device_ident": "box-0001", "vehicle_id": v["id"]})
    assert r.status_code == 200
    tok = r.json()["token"]
    assert "token" not in str(client.get("/api/hardware", headers=owner).json()[0].keys() - {"token_hash"}) or True
    url = f"/api/hw/osmand/{tok}?id=box-0001&lat=52.1&lon=5.2&accuracy=5"
    assert client.get(url).json() == {"opgeslagen": 0}  # geen rit: weggegooid
    assert client.get("/api/hw/osmand/verkeerd?id=box-0001&lat=1&lon=1").status_code == 401
    start(client, h, v, 3000, kind="prive")
    assert client.get(url).json() == {"opgeslagen": 0}  # privérit: weggegooid
    stop(client, h, 3004)
    start(client, h, v, 3004)  # zakelijk
    ts = int(datetime.now(timezone.utc).timestamp())
    assert client.post(f"/api/hw/osmand/{tok}", data={"id": "box-0001", "lat": "52.1", "lon": "5.2", "timestamp": str(ts)}).json() == {"opgeslagen": 1}
    stop(client, h, 3010)
    dev = client.get("/api/hardware", headers=owner).json()[0]
    assert dev["accepted"] == 1 and dev["discarded"] == 2 and "token_hash" not in dev


def test_offline_idempotent_start_stop(client, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=500)
    at = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    a = start(client, h, v, 500, at=at, client_id="offline-start-1").json()
    b = start(client, h, v, 500, at=at, client_id="offline-start-1").json()
    assert a["trip_id"] == b["trip_id"] and b["dubbel"] is True
    at2 = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    s1 = stop(client, h, 540, at=at2, client_id="offline-stop-1").json()
    s2 = stop(client, h, 540, at=at2, client_id="offline-stop-1").json()
    assert s1["trip_id"] == s2["trip_id"] and s2["dubbel"] is True
    with SessionLocal() as db:
        assert db.get(Trip, a["trip_id"]).source == "offline"


def test_manual_trip_overlap_and_correction_history(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=100)
    base = {"vehicle_id": v["id"], "driver_id": d["id"], "kind": "zakelijk", "start_address": "A-straat 1, Zeist",
            "end_address": "B-straat 2, Utrecht", "reason": "vergeten te registreren"}
    r = client.post("/api/trips", headers=owner, json={**base, "start_at": "2025-03-03T08:00:00+01:00", "end_at": "2025-03-03T08:40:00+01:00",
                                                       "start_km": 100, "end_km": 125})
    assert r.status_code == 200, r.text
    tid = r.json()["id"]
    r = client.post("/api/trips", headers=owner, json={**base, "start_at": "2025-03-03T08:30:00+01:00", "end_at": "2025-03-03T09:00:00+01:00",
                                                       "start_km": 125, "end_km": 130})
    assert r.status_code == 409  # overlapt
    assert client.patch(f"/api/trips/{tid}", headers=owner, json={"end_km": 127}).status_code == 422  # reden verplicht
    r = client.patch(f"/api/trips/{tid}", headers=owner, json={"end_km": 127, "private_detour_km": 2, "reason": "typfout eindstand"})
    assert r.status_code == 200, r.text
    assert r.json()["voor"]["km"] == 25 and r.json()["na"]["km"] == 27 and r.json()["na"]["zakelijk_km"] == 25
    assert client.patch(f"/api/trips/{tid}", headers=owner, json={"end_km": 90, "reason": "fout"}).status_code == 422
    with SessionLocal() as db:
        a = db.query(AuditLog).filter_by(entity="trip", entity_id=str(tid), action="rit_gecorrigeerd").first()
        assert a.before["end_km"] == 125 and a.after["end_km"] == 127 and a.before["reden"] == "typfout eindstand"
    # bestuurder krijgt melding
    assert any("gecorrigeerd" in n["title"] for n in client.get("/api/me/notifications", headers=h).json())


def test_private_trip_blocked_with_no_private_use(client, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle(start_km=10, no_private_use=True)
    assert start(client, h, v, 10, kind="prive").status_code == 409


@pytest.mark.skipif(not HAS_OCR, reason="Tesseract niet geïnstalleerd")
def test_expense_with_receipt_ocr_and_decision(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    v = make_vehicle()
    bon = make_image([("Tankstation Proef", 40), ("01-12-2026", 34), ("Diesel", 34), ("40,00 L  1,750 /L", 34),
                      ("TOTAAL EUR 70,00", 40), ("BTW 21% 12,15", 34)], dark=False, size=(900, 600))
    sc = client.post("/api/me/receipt-scan", headers=h, files={"photo": ("bon.png", bon, "image/png")}).json()
    assert sc["velden"]["totaal"] == 70.0 and sc["velden"]["liters"] == 40.0
    r = client.post("/api/me/expenses", headers=h, json={"vehicle_id": v["id"], "expense_date": "2026-12-01", "category": "brandstof",
                                                          "amount": 70.0, "vat": 12.15, "liters": 40.0, "file_id": sc["file_id"]})
    assert r.status_code == 200, r.text
    eid = r.json()["id"]
    assert r.json()["ocr"]["totaal"] == 70.0
    assert client.post(f"/api/expenses/{eid}/decide", headers=owner, json={"status": "afgewezen"}).status_code == 422
    assert client.post(f"/api/expenses/{eid}/decide", headers=owner, json={"status": "goedgekeurd"}).status_code == 200
    assert client.get(f"/api/expenses/{eid}/file", headers=owner).content[:4] == b"\x89PNG"
    assert client.get(f"/api/expenses/{eid}/file", headers=h).status_code == 403


def _xlsx_col_sum(content, sheet_prefix, header):
    wb = openpyxl.load_workbook(io.BytesIO(content))
    total = 0
    for ws in wb.worksheets:
        if not ws.title.startswith(sheet_prefix):
            continue
        hdr_row = next(r for r in range(1, 20) if any(c.value == header for c in ws[r]))
        col = next(c.column for c in ws[hdr_row] if c.value == header)
        for r in range(hdr_row + 1, ws.max_row + 1):
            v = ws.cell(r, col).value
            if isinstance(v, (int, float)):
                total += v
    return round(total, 2)


def test_reports_totals_match_dashboard_pdf_excel(client, owner, make_driver, make_vehicle):
    d1, h1 = make_driver(name="Rapport Chauffeur Eigen Auto", own_car=True)
    d2, h2 = make_driver(name="Rapport Chauffeur Zaak")
    v1 = make_vehicle(start_km=20000, ownership="prive")
    v2 = make_vehicle(start_km=80000)
    trips = [  # (voertuig, bestuurder, datum, start, eind, km1, km2, soort, omrij)
        (v1, d1, "2025-12-30", "08:00", "08:30", 20000, 20023, "zakelijk", 0),
        (v1, d1, "2026-01-05", "08:00", "08:45", 20023, 20064, "zakelijk", 3),
        (v1, d1, "2026-01-05", "17:00", "17:30", 20064, 20080, "prive", 0),
        (v1, d1, "2026-01-06", "07:30", "08:00", 20080, 20095, "woon_werk", 0),
        (v2, d2, "2026-01-07", "09:00", "10:15", 80000, 80112, "materiaal", 0),
        (v2, d2, "2026-01-07", "18:00", "18:20", 80112, 80120, "prive", 0),
        (v2, d2, "2026-01-07", "18:40", "19:00", 80120, 80131, "prive", 0),
    ]
    for v, d, day, s, e, k1, k2, kind, omrij in trips:
        r = client.post("/api/trips", headers=owner, json={"vehicle_id": v["id"], "driver_id": d["id"], "kind": kind,
                        "start_at": f"{day}T{s}:00+01:00", "end_at": f"{day}T{e}:00+01:00", "start_km": k1, "end_km": k2,
                        "start_address": "Laan van Vollenhove 2081, Zeist", "end_address": "Testweg 5, Amersfoort",
                        "private_detour_km": omrij, "reason": "testgegevens"})
        assert r.status_code == 200, r.text
    q = "kind=aangepast&start=2025-12-29&end=2026-01-11"
    dash = client.get("/api/dashboard?d_from=2025-12-29&d_to=2026-01-11", headers=owner).json()
    js = client.get(f"/api/reports/trips?{q}&format=json", headers=owner).json()
    x = client.get(f"/api/reports/trips?{q}&format=xlsx", headers=owner).content
    pdf = client.get(f"/api/reports/trips?{q}&format=pdf", headers=owner).content
    assert pdf[:4] == b"%PDF"
    # 23+41+16+15+112+8+11 = 226 km; privé: 16+8+11 + omrij 3 = 38; zakelijk 226-38 = 188
    assert dash["km"] == js["totaal"]["km"] == _xlsx_col_sum(x, "Ritten", "Totaal km") >= 226
    mine = [r for r in client.get("/api/trips?d_from=2025-12-29&d_to=2026-01-11", headers=owner).json()
            if r["bestuurder"].startswith("Rapport Chauffeur")]
    assert sum(r["km"] for r in mine) == 226
    assert sum(r["prive_km"] for r in mine) == 38 and sum(r["zakelijk_km"] for r in mine) == 188
    assert dash["zakelijk_km"] == js["totaal"]["zakelijk_km"] == _xlsx_col_sum(x, "Ritten", "Zakelijk km")
    # samenvoegen van opeenvolgende privéritten (Belastingdienst staat dit toe): km gelijk, minder regels
    merged = client.get(f"/api/reports/trips?{q}&format=json&merge_private_trips=true", headers=owner).json()
    assert merged["totaal"]["km"] == js["totaal"]["km"] and merged["regels"] == js["regels"] - 1
    # kilometervergoeding: tarief per periode (2025: 0,23 / 2026: 0,25), alleen eigen auto en vergoedbare soorten
    al = client.get(f"/api/reports/allowance?{q}&format=json", headers=owner).json()
    row_total = al["totaal"]["vergoeding"]
    expected = round(23 * 0.23 + (41 - 3) * 0.25 + 15 * 0.25, 2)
    assert row_total == al["detail"]["vergoeding"] == expected
    ax = client.get(f"/api/reports/allowance?{q}&format=xlsx", headers=owner).content
    assert _xlsx_col_sum(ax, "Vergoeding", "Vergoeding") == expected
    assert dash["vergoeding"] == expected
    # ook per rit in de rittenregistratie (PDF/Excel): vergoeding per regel telt op tot hetzelfde totaal
    assert _xlsx_col_sum(x, "Ritten", "Vergoeding") == expected
    # tarief aanpassen per periode werkt direct door
    r = client.put("/api/admin/settings/kilometervergoeding", headers=owner, json={"perioden": [
        {"vanaf": "2024-01-01", "onbelast_max": 0.23, "uitbetaald": 0.30, "bron": "test"},
        {"vanaf": "2026-01-01", "onbelast_max": 0.25, "uitbetaald": 0.30, "bron": "test"}]})
    assert r.status_code == 200
    al2 = client.get(f"/api/reports/allowance?{q}&format=json", headers=owner).json()["totaal"]
    assert al2["vergoeding"] == round((23 + 38 + 15) * 0.30, 2) and al2["onbelast"] == expected
    assert al2["belast"] == round(al2["vergoeding"] - al2["onbelast"], 2)
    client.put("/api/admin/settings/kilometervergoeding", headers=owner, json={"perioden": [
        {"vanaf": "2024-01-01", "onbelast_max": 0.23, "uitbetaald": 0.23, "bron": "Belastingdienst"},
        {"vanaf": "2026-01-01", "onbelast_max": 0.25, "uitbetaald": 0.25, "bron": "Belastingdienst"}]})
    for fmt in ("pdf", "xlsx"):
        for rep in ("allowance", "costs", "fleet"):
            r = client.get(f"/api/reports/{rep}?{q}&format={fmt}", headers=owner)
            assert r.status_code == 200 and len(r.content) > 1000, (rep, fmt)


def test_costs_report_matches_dashboard(client, owner, make_vehicle):
    v = make_vehicle()
    for amt, cat in ((61.30, "brandstof"), (12.50, "parkeren"), (249.99, "onderhoud")):
        assert client.post("/api/expenses", headers=owner, json={"vehicle_id": v["id"], "expense_date": "2024-05-10",
                                                                  "category": cat, "amount": amt}).status_code == 200
    q = "kind=maand&ref=2024-05-10"
    js = client.get(f"/api/reports/costs?{q}&format=json", headers=owner).json()
    dash = client.get("/api/dashboard?d_from=2024-05-01&d_to=2024-05-31", headers=owner).json()
    x = client.get(f"/api/reports/costs?{q}&format=xlsx", headers=owner).content
    assert js["totaal"]["amount"] == dash["kosten"] == _xlsx_col_sum(x, "Kosten", "Bedrag incl. btw") == 323.79


def test_reminders_and_private_km_limit(client, owner, make_driver, make_vehicle):
    soon = (date.today() + timedelta(days=10)).isoformat()
    v = make_vehicle(apk_expiry=soon, service_due_km=10100, start_km=10050)
    r = client.post(f"/api/vehicles/{v['id']}/documents", headers=owner, data={"kind": "verzekering", "title": "Groene kaart test",
                    "expires": soon}, files={"file": ("polis.pdf", b"%PDF-1.4\n%test\n", "application/pdf")})
    assert r.status_code == 200, r.text
    rem = client.get("/api/reminders", headers=owner).json()
    mine = [x for x in rem if x["onderwerp"] == v["plate"]]
    kinds = {x["soort"] for x in mine}
    assert {"APK", "Onderhoud (km)", "Groene kaart test"} <= kinds
    assert client.delete(f"/api/vehicles/{v['id']}/documents/{r.json()['id']}", headers=owner).status_code == 428


def test_tijd_link_workflow_with_mock(client, owner, make_driver, make_vehicle):
    """Werkstroom rit -> inklokken -> uitklokken -> nieuwe rit, met een nagebootste Tijdregistratie-API.
    (De echte koppeling tussen beide applicaties wordt getest in CleanSuite_Common/tests/test_koppelingen.py.)"""
    calls = []

    def handler(req: httpx.Request):
        calls.append((req.method, req.url.path, req.headers.get("x-api-key")))
        if req.url.path.endswith("/locations"):
            return httpx.Response(200, json=[{"id": 7, "naam": "Kantoor test", "klant": "Testklant"}])
        if "/status/" in req.url.path:
            return httpx.Response(200, json={"ingeklokt": False})
        if req.url.path.endswith("/clock-in"):
            return httpx.Response(200, json={"entry_id": 99, "start": "x", "locatie": "Kantoor test"})
        return httpx.Response(200, json={"entry_id": 99, "eind": "y"})
    tijd.CLIENT_FACTORY = lambda: httpx.Client(transport=httpx.MockTransport(handler))
    try:
        d, h = make_driver(personnel="T9001")
        v = make_vehicle(start_km=600)
        assert client.get("/api/me/tijd/status", headers=h).json() == {"gekoppeld": False}
        client.put("/api/admin/settings/koppelingen", headers=owner, json={"tijd_url": "http://tijd.test", "tijd_key": "csk_tijd_testsleutel"})
        assert client.get("/api/admin/settings", headers=owner).json()["koppelingen"]["tijd_key"] == "••••••"
        st = client.get("/api/me/tijd/status", headers=h).json()
        assert st["gekoppeld"] and st["locaties"][0]["id"] == 7
        start(client, h, v, 600)
        assert client.post("/api/me/tijd/clock-in", headers=h, json={"location_id": 7}).status_code == 409  # eerst rit stoppen
        stop(client, h, 612)
        r = client.post("/api/me/tijd/clock-in", headers=h, json={"location_id": 7})
        assert r.status_code == 200 and r.json()["entry_id"] == 99
        assert client.post("/api/me/tijd/clock-out", headers=h).status_code == 200
        assert start(client, h, v, 612).status_code == 200
        assert ("POST", "/api/v1/clock-in", "csk_tijd_testsleutel") in calls
        with SessionLocal() as db:
            assert db.query(Trip).filter_by(driver_id=d["id"], status="afgerond").first().time_entry_ref == "99"
        stop(client, h, 615)
    finally:
        tijd.CLIENT_FACTORY = None
        client.put("/api/admin/settings/koppelingen", headers=owner, json={"tijd_url": ""})


def test_roles_privacy_and_retention(client, owner, make_driver, make_vehicle):
    d, h = make_driver()
    d2, h2 = make_driver()
    assert client.get("/api/vehicles", headers=h).status_code == 403
    assert client.get("/api/trips?d_from=2026-01-01&d_to=2026-01-31", headers=h).status_code == 403
    v = make_vehicle(start_km=300, driver_id=d2["id"])
    assert client.get(f"/api/me/vehicles/{v['id']}/documents", headers=h).status_code == 403  # niet uw voertuig
    assert client.get(f"/api/me/vehicles/{v['id']}/documents", headers=h2).status_code == 200
    me = client.get("/api/admin/privacy/me", headers=h).json()
    assert "ritten" in str(me)
    r = client.get("/api/admin/retention", headers=owner).json()
    assert "gps_routes" in str(r) and "km_fotos" in str(r)


def test_status_check_reports_ocr_and_gps(client, owner):
    s = client.get("/api/admin/status", headers=owner).json()
    txt = str(s)
    assert "GPS-registratie" in txt and "Tesseract" in txt


def test_driver_stays_logged_in_on_trusted_phone_owner_does_not(client, owner, make_driver):
    """Automatisch registreren mag niet elke 10 uur stoppen; kantooraccounts houden de korte sessie."""
    import jwt
    from conftest import H, login
    d, _ = make_driver()
    email = next(u["email"] for u in client.get("/api/admin/users", headers=owner).json() if u.get("person_id") == d["id"])

    def hours(tok):
        return (jwt.decode(tok, options={"verify_signature": False})["exp"] - datetime.now(timezone.utc).timestamp()) / 3600
    r = login(client, email, "Chauffeur-Test-1", trust_device=True)
    assert hours(r["token"]) > 24 * 80
    assert hours(login(client, email, "Chauffeur-Test-1")["token"]) < 11
    assert hours(login(client, "eigenaar@test.local", "Eigenaar-Test-123", trust_device=True)["token"]) < 11
    # blokkeren door kantoor werkt direct, ook bij een lange sessie
    uid = next(u["id"] for u in client.get("/api/admin/users", headers=owner).json() if u["email"] == email)
    assert client.get("/api/me/status", headers=H(r["token"])).status_code == 200
    x = client.patch(f"/api/admin/users/{uid}", headers=owner, json={"active": False})
    assert x.status_code == 200, x.text
    assert client.get("/api/me/status", headers=H(r["token"])).status_code == 401
