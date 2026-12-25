"""Volledige stromen via de API met fictieve medewerkers en locaties. Er worden geen echte locaties geregistreerd
(alleen verzonnen coördinaten) en e-mail gaat uitsluitend naar een lokale testserver."""
import base64
import io
import threading
import time
import uuid
from datetime import date, datetime, timedelta

import pyotp
import pytest
from openpyxl import load_workbook

from app.core.db import TZ, SessionLocal
from app.models import EntryChange, TimeEntry
from conftest import H, login

PNG = base64.b64encode(open(__import__("app.core.config", fromlist=["LOGO"]).LOGO, "rb").read()).decode()


def test_health_and_security_headers(client):
    r = client.get("/api/health")
    assert r.json()["app"] == "tijd"
    assert r.headers["x-frame-options"] == "DENY"


def test_login_lockout_and_roles(client, owner, make_employee):
    emp, h, email = make_employee()
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": email, "password": "fout"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": email, "password": "Medewerker-Test-1"}).status_code == 423
    # rollen: medewerker mag geen kantoorgegevens zien
    assert client.get("/api/employees", headers=h).status_code == 403
    assert client.get("/api/admin/users", headers=h).status_code == 403
    assert client.get("/api/dashboard/live", headers=owner).status_code == 200


def test_2fa_and_pin_quick_login(client, owner, make_employee):
    emp, h, email = make_employee()
    s = client.post("/api/auth/2fa/setup", headers=h).json()
    assert "<svg" in s["qr_svg"]
    assert client.post("/api/auth/2fa/enable", headers=h, json={"code": "000000"}).status_code == 400
    assert client.post("/api/auth/2fa/enable", headers=h, json={"code": pyotp.TOTP(s["secret"]).now()}).status_code == 200
    assert client.post("/api/auth/login", json={"email": email, "password": "Medewerker-Test-1"}).json() == {"needs_2fa": True}
    r = login(client, email, "Medewerker-Test-1", totp=pyotp.TOTP(s["secret"]).now(), trust_device=True, device_name="Test-telefoon")
    dev, h2 = r["device_token"], H(r["token"])
    assert client.post("/api/auth/pin", headers=h2, json={"pin": "1111", "password": "Medewerker-Test-1"}).status_code == 400
    assert client.post("/api/auth/pin", headers=h2, json={"pin": "4826", "password": "Medewerker-Test-1"}).status_code == 200
    ok = client.post("/api/auth/quick", json={"device_token": dev, "pin": "4826"})
    assert ok.status_code == 200 and ok.json()["user"]["id"]
    bio = client.post("/api/auth/quick", json={"device_token": dev, "method": "biometrie"})
    assert bio.status_code == 200
    for _ in range(5):
        client.post("/api/auth/quick", json={"device_token": dev, "pin": "0000"})
    assert client.post("/api/auth/quick", json={"device_token": dev, "pin": "4826"}).status_code == 401  # apparaat ingetrokken
    # sessie beëindigen
    sess = client.get("/api/auth/sessions", headers=h2).json()["sessies"]
    other = [x for x in sess if not x["huidig"]][0]
    assert client.delete(f"/api/auth/sessions/{other['id']}", headers=h2).status_code == 200


def test_clock_flow_qr_double_and_breaks(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    a, b = location("Object A", checklist=["Prullenbakken legen", "Toiletten"]), location("Object B")
    scan = client.get(f"/api/me/scan/{a['qr_token']}", headers=h).json()
    assert scan["actie"] == "inklokken" and scan["locatie"] == "Object A"
    assert client.get("/api/me/scan/onzin", headers=h).status_code == 404
    r = client.post("/api/me/clock-in", headers=h, json={"qr_token": a["qr_token"]})
    assert r.status_code == 200, r.text
    # dubbel en op twee locaties tegelijk geblokkeerd
    assert client.post("/api/me/clock-in", headers=h, json={"qr_token": a["qr_token"]}).status_code == 409
    assert client.post("/api/me/clock-in", headers=h, json={"location_id": b["id"]}).status_code == 409
    assert client.get(f"/api/me/scan/{b['qr_token']}", headers=h).json()["actie"] == "andere_locatie"
    assert client.post("/api/me/break/start", headers=h).status_code == 200
    assert client.post("/api/me/break/start", headers=h).status_code == 409
    assert client.post("/api/me/break/end", headers=h).status_code == 200
    # uitklokken met QR van verkeerde locatie geweigerd
    assert client.post("/api/me/clock-out", headers=h, json={"qr_token": b["qr_token"]}).status_code == 409
    out = client.post("/api/me/clock-out", headers=h, json={"qr_token": a["qr_token"],
                      "checklist": {"Prullenbakken legen": True, "Niet bestaand": True}})
    assert out.status_code == 200, out.text
    assert out.json()["checklist"] == {"Prullenbakken legen": True, "Toiletten": False}
    assert out.json()["berekening"]["uren"] >= 0
    assert client.post("/api/me/clock-out", headers=h, json={}).status_code == 409


def test_existing_sticker_nfc_and_worklist(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    a, b = location("Sticker A", checklist=["Sanitair: Toiletten", "Vloer: Dweilen"]), location("Sticker B")
    code = uuid.uuid4().hex
    url = f"/api/locations/{a['id']}/codes"
    assert client.post(url, headers=h, json={"code": code}).status_code == 403
    assert client.post(url, headers=owner, json={"code": "../x' or 1"}).status_code == 422
    cid = client.post(url, headers=owner, json={"code": code, "kind": "nfc"}).json()["id"]
    r = client.post(f"/api/locations/{b['id']}/codes", headers=owner, json={"code": code})
    assert r.status_code == 409 and "Sticker A" in r.json()["detail"]
    assert client.post(f"/api/locations/{b['id']}/codes", headers=owner, json={"code": a["qr_token"]}).status_code == 409
    assert code not in client.get(url, headers=owner).text  # code zelf wordt niet teruggegeven
    assert client.get(f"/api/me/scan/{code}", headers=h).json()["location_id"] == a["id"]
    eid = client.post("/api/me/clock-in", headers=h, json={"qr_token": code, "via": "nfc"}).json()["id"]
    assert client.put("/api/me/checklist", headers=h, json={"checklist": {"Sanitair: Toiletten": True, "x": True}}).json() == {
        "Sanitair: Toiletten": True, "Vloer: Dweilen": False}
    live = client.get("/api/dashboard/live", headers=owner).json()["personen"]
    p = next(x for x in live if x["employee_id"] == emp["id"])
    assert (p["werk_gedaan"], p["werk_totaal"]) == (1, 2)
    # uitklokken zonder lijst mee te sturen behoudt de vinkjes
    out = client.post("/api/me/clock-out", headers=h, json={"qr_token": code})
    assert out.status_code == 200 and out.json()["checklist"]["Sanitair: Toiletten"] is True
    d = client.get(f"/api/entries/{eid}", headers=owner).json()
    assert d["source"] == "nfc" and d["checklist"]["Vloer: Dweilen"] is False
    assert client.delete(f"{url}/{cid}", headers=owner).status_code == 200
    assert client.get(f"/api/me/scan/{code}", headers=h).status_code == 404


def _tap(client, h, code, ago=0.0, **kw):
    body = {"id": str(uuid.uuid4()), "kind": "nfc_tap", "at": datetime.now(TZ).isoformat(), "age_s": ago, "qr_token": code, **kw}
    r = client.post("/api/me/sync", headers=h, json=[body])
    assert r.status_code == 200, r.text
    return r.json()[0], body


def _tag(client, owner, loc, **kw):
    t = client.post("/api/nfc-tags", headers=owner, json={"location_id": loc["id"], "label": "Voordeur", **kw}).json()
    return t["id"], client.post(f"/api/nfc-tags/{t['id']}/program", headers=owner).json()["url"].split("/nfc/")[1]


def test_nfc_tap_toggles_and_blocks_double_scans(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    loc = location("NFC object", checklist=["Vloer: Dweilen"])
    _, code = _tag(client, owner, loc)
    r, body = _tap(client, h, code, ago=9000)
    assert r["ok"] and r["actie"] == "ingeklokt" and r["registratie"]["klant"] == "Testklant NFC object"
    again = client.post("/api/me/sync", headers=h, json=[body]).json()[0]  # zelfde scan opnieuw verstuurd
    assert again["dubbel"] and again["actie"] == "ingeklokt" and again["registratie"]["eind"] is None
    r, _ = _tap(client, h, code, ago=8970)
    assert r["actie"] == "dubbel" and r["registratie"]["eind"] is None
    r, _ = _tap(client, h, code, checklist={"Vloer: Dweilen": True})
    assert r["actie"] == "uitgeklokt" and r["registratie"]["gewerkt_min"] in (149, 150, 151)
    assert r["registratie"]["checklist"] == {"Vloer: Dweilen": True}
    r2, _ = _tap(client, h, code)
    assert r2["actie"] == "dubbel" and r2["registratie"]["id"] == r["registratie"]["id"]
    rows = client.get(f"/api/entries/{r['registratie']['id']}", headers=owner).json()
    assert rows["source"] == "offline"  # scan van 2,5 uur geleden: zichtbaar als offline
    # lijst nog kort aanvullen, maar alleen de eigen registratie
    eid = r["registratie"]["id"]
    assert client.put("/api/me/checklist", headers=h, json={"entry_id": eid, "checklist": {}}).json() == {"Vloer: Dweilen": False}
    _, h2, _ = make_employee()
    assert client.put("/api/me/checklist", headers=h2, json={"entry_id": eid, "checklist": {}}).status_code == 409


def test_nfc_tap_wrong_phone_clock_other_location_and_forgotten(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    a, b = location("NFC A"), location("NFC B")
    (_, ca), (_, cb) = _tag(client, owner, a), _tag(client, owner, b)
    r, _ = _tap(client, h, ca, ago=20 * 3600, at="2020-01-01T00:00:00+01:00")  # telefoonklok staat verkeerd
    start = datetime.fromisoformat(r["registratie"]["start"])
    assert abs((datetime.now(TZ) - start).total_seconds() - 20 * 3600) < 60
    r, _ = _tap(client, h, cb)
    assert not r["ok"] and "NFC A" in r["fout"]
    r, _ = _tap(client, h, ca)
    assert not r["ok"] and "nog ingeklokt sinds" in r["fout"]
    client.post("/api/me/clock-out", headers=h, json={})
    r, _ = _tap(client, h, cb)
    assert r["actie"] == "ingeklokt"
    live = client.get("/api/dashboard/live", headers=owner).json()["personen"]
    assert next(x for x in live if x["employee_id"] == emp["id"])["locatie"] == "NFC B"
    assert client.get(f"/api/entries/{r['registratie']['id']}", headers=owner).json()["source"] == "nfc"


def test_simultaneous_nfc_taps_register_once(client, owner, make_employee, location):
    _, h, _ = make_employee()
    _, code = _tag(client, owner, location("NFC tegelijk"))
    out = []
    ts = [threading.Thread(target=lambda: out.append(_tap(client, h, code)[0]["actie"])) for _ in range(6)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert sorted(out) == ["dubbel"] * 5 + ["ingeklokt"]


def test_nfc_tag_management_and_security(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    a, b = location("Tag A"), location("Tag B")
    assert client.get("/api/nfc-tags", headers=h).status_code == 403
    assert client.post("/api/nfc-tags", headers=h, json={"location_id": a["id"]}).status_code == 403
    tid, code = _tag(client, owner, a)
    assert len(code) >= 32 and code not in client.get("/api/nfc-tags", headers=owner).text
    s1, s2 = "04a1b2c3d4e580", "04ffffffffff80"
    assert client.post(f"/api/nfc-tags/{tid}/programmed", headers=owner, json={"serial": s1}).json()["programmed_at"]
    look = lambda c, s="", t=False: client.post("/api/nfc-tags/lookup", headers=owner, json={"code": c, "serial": s, "test": t}).json()  # noqa: E731
    assert look(code, s1, True)["ok"] and look(code, s1)["tag"]["tested_at"]
    assert "kopie" in look(code, s2)["probleem"]
    assert "kopie" in _tap(client, h, code, serial=s2)[0]["fout"]
    assert not _tap(client, h, "nfc-" + s1)[0]["ok"]  # na programmeren telt alleen het geheime token
    # wijzigen naar andere locatie
    assert client.put(f"/api/nfc-tags/{tid}", headers=owner, json={"label": "Achterdeur", "location_id": b["id"]}).json()["locatie"] == "Tag B"
    # vervangen: oud token direct dood
    new = client.post(f"/api/nfc-tags/{tid}/replace", headers=owner).json()
    assert new["label"] == "Achterdeur" and not _tap(client, h, code)[0]["ok"]
    assert client.post(f"/api/nfc-tags/{tid}/active", headers=owner, json={"active": True}).status_code == 409
    ncode = client.post(f"/api/nfc-tags/{new['id']}/program", headers=owner).json()["url"].split("/nfc/")[1]
    # uitschakelen en weer inschakelen
    client.post(f"/api/nfc-tags/{new['id']}/active", headers=owner, json={"active": False})
    assert "uitgeschakeld" in _tap(client, h, ncode)[0]["fout"]
    client.post(f"/api/nfc-tags/{new['id']}/active", headers=owner, json={"active": True})
    assert _tap(client, h, ncode)[0]["actie"] == "ingeklokt"
    # sticker zonder adres: koppelen op chipnummer, daarna programmeren; dezelfde sticker overschrijven zet de oude uit
    t3 = client.post("/api/nfc-tags", headers=owner, json={"location_id": a["id"], "code": "nfc-" + s2, "serial": s2}).json()
    assert t3["eigen_adres"] is False
    c3 = client.post(f"/api/nfc-tags/{t3['id']}/program", headers=owner).json()["url"].split("/nfc/")[1]
    assert look("nfc-" + s2)["ok"] and look(c3)["ok"]  # werkt nog zolang het schrijven niet is gelukt
    client.post(f"/api/nfc-tags/{t3['id']}/programmed", headers=owner, json={"serial": s2})
    client.post(f"/api/nfc-tags/{new['id']}/programmed", headers=owner, json={"serial": s2})
    assert "uitgeschakeld" in look(c3)["probleem"]
    assert look("onbekende-code-123")["tag"] is None


def test_app_link_files(client, owner):
    for f in ("apple-app-site-association", "assetlinks.json"):
        assert client.get(f"/.well-known/{f}").status_code == 404
    fp = ":".join(["AB"] * 32)
    client.put("/api/admin/settings/app_koppeling", headers=owner, json={"apple_team_id": "abcde12345", "android_sha256": fp + ", onzin"})
    a = client.get("/.well-known/apple-app-site-association")
    assert a.headers["content-type"].startswith("application/json")
    assert a.json()["applinks"]["details"][0]["appIDs"] == ["ABCDE12345.nl.cleanschoonmaakbedrijf.tijdregistratie"]
    assert client.get("/.well-known/assetlinks.json").json()[0]["target"]["sha256_cert_fingerprints"] == [fp]


def test_simultaneous_clock_in_is_blocked_by_database(client, make_employee, location):
    emp, h, _ = make_employee()
    locs = [location(f"Gelijktijdig {i}") for i in range(6)]
    results = []

    def go(l):
        results.append(client.post("/api/me/clock-in", headers=h, json={"location_id": l["id"]}).status_code)
    ts = [threading.Thread(target=go, args=(l,)) for l in locs]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert results.count(200) == 1 and results.count(409) == 5
    client.post("/api/me/clock-out", headers=h, json={})


def test_offline_sync_idempotent(client, make_employee, location):
    emp, h, _ = make_employee()
    loc = location("Offline object")
    t0 = datetime.now(TZ) - timedelta(hours=5)
    acts = [{"id": str(uuid.uuid4()), "kind": "clock_in", "at": t0.isoformat(), "qr_token": loc["qr_token"]},
            {"id": str(uuid.uuid4()), "kind": "break_start", "at": (t0 + timedelta(hours=2)).isoformat()},
            {"id": str(uuid.uuid4()), "kind": "break_end", "at": (t0 + timedelta(hours=2, minutes=30)).isoformat()},
            {"id": str(uuid.uuid4()), "kind": "clock_out", "at": (t0 + timedelta(hours=4)).isoformat()}]
    r = client.post("/api/me/sync", headers=h, json=acts).json()
    assert all(x["ok"] for x in r), r
    again = client.post("/api/me/sync", headers=h, json=acts).json()
    assert all(x.get("dubbel") for x in again)
    d = t0.date().isoformat()
    rows = client.get(f"/api/me/entries?start={d}&end={(t0 + timedelta(hours=4)).date().isoformat()}", headers=h).json()["regels"]
    assert len(rows) == 1 and rows[0]["uren"] == 3.5 and rows[0]["bron"] == "offline"
    fut = client.post("/api/me/sync", headers=h, json=[{"id": str(uuid.uuid4()), "kind": "clock_in",
                      "at": (datetime.now(TZ) + timedelta(hours=1)).isoformat(), "location_id": loc["id"]}]).json()
    assert not fut[0]["ok"] and "toekomst" in fut[0]["fout"]
    old = client.post("/api/me/sync", headers=h, json=[{"id": str(uuid.uuid4()), "kind": "clock_in",
                      "at": (datetime.now(TZ) - timedelta(days=5)).isoformat(), "location_id": loc["id"]}]).json()
    assert not old[0]["ok"]


def test_location_check_modes_store_no_coordinates(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    loc = location("GPS object", lat=52.0907, lon=5.1214)
    client.put("/api/admin/settings/registratie", headers=owner, json={"locatiecontrole": "verplicht", "straal_meter": 200})
    try:
        assert client.post("/api/me/clock-in", headers=h, json={"location_id": loc["id"]}).status_code == 400
        far = client.post("/api/me/clock-in", headers=h, json={"location_id": loc["id"], "lat": 52.37, "lon": 4.89, "accuracy": 10})
        assert far.status_code == 400 and "m van" in far.json()["detail"]
        ok = client.post("/api/me/clock-in", headers=h, json={"location_id": loc["id"], "lat": 52.0910, "lon": 5.1216, "accuracy": 15})
        assert ok.status_code == 200
        with SessionLocal() as db:
            e = db.get(TimeEntry, ok.json()["id"])
            assert e.start_distance_m < 100 and e.location_check == "binnen"
            assert not any(k in e.to_dict() for k in ("lat", "lon"))  # geen coördinaten opgeslagen
        client.post("/api/me/clock-out", headers=h, json={"lat": 52.0910, "lon": 5.1216})
    finally:
        client.put("/api/admin/settings/registratie", headers=owner, json={"locatiecontrole": "uit"})


def test_manual_entry_approval_and_correction_history(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    loc = location("Handmatig object")
    d = (date.today() - timedelta(days=2)).isoformat()
    r = client.post("/api/me/manual", headers=h, json={"location_id": loc["id"], "date": d, "start": "08:00", "end": "12:00",
                    "pause_min": 15, "reason": "Telefoon was leeg"})
    assert r.status_code == 200 and r.json()["status"] == "ingediend"
    assert client.post("/api/me/manual", headers=h, json={"location_id": loc["id"], "date": d, "start": "11:00", "end": "13:00",
                       "reason": "overlap"}).status_code == 409
    eid = r.json()["id"]
    assert client.post(f"/api/entries/{eid}/decide", headers=owner, json={"approve": True}).json()["status"] == "afgerond"
    c = client.patch(f"/api/entries/{eid}", headers=owner, json={"end": "12:30", "reason": "Klant bevestigde langere dienst"})
    assert c.status_code == 200, c.text
    assert len(c.json()["wijzigingen"]) == 2
    assert client.patch(f"/api/entries/{eid}", headers=owner, json={"end": "12:30"}).status_code == 422  # reden verplicht
    with SessionLocal() as db:
        ch = db.query(EntryChange).filter_by(entry_id=eid).order_by(EntryChange.id).all()[-1]
        assert ch.before["end_at"] != ch.after["end_at"]


def test_planning_concept_publish_and_live_board(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    loc = location("Planning object")
    today = datetime.now(TZ).date()
    nowl = datetime.now(TZ)
    if nowl.hour == 0 and nowl.minute < 7 or nowl.hour == 23 and nowl.minute > 52:
        pytest.skip("precies rond middernacht")
    early = max(nowl - timedelta(hours=1), nowl.replace(hour=0, minute=0)).strftime("%H:%M")
    late_end = min(nowl + timedelta(hours=1), nowl.replace(hour=23, minute=59)).strftime("%H:%M")
    s = client.post("/api/shifts", headers=owner, json={"employee_id": emp["id"], "location_id": loc["id"], "date": today.isoformat(),
                    "start": early, "end": late_end, "pause_min": 0, "task": "Ramen"}).json()
    assert s["status"] == "concept"
    assert client.get(f"/api/me/shifts?start={today}&end={today}", headers=h).json() == []
    conflict = client.post("/api/shifts", headers=owner, json={"employee_id": emp["id"], "location_id": loc["id"],
                           "date": today.isoformat(), "start": early, "end": late_end})
    assert conflict.status_code == 409
    assert client.post("/api/shifts/publish", headers=owner, json={"start": str(today), "end": str(today), "shift_ids": [s["id"]]}).json()["gepubliceerd"] == 1
    assert len(client.get(f"/api/me/shifts?start={today}&end={today}", headers=h).json()) == 1
    board = client.get("/api/dashboard/live", headers=owner).json()
    me_ = [p for p in board["personen"] if p["employee_id"] == emp["id"]][0]
    assert me_["status"] == "te_laat"
    client.post("/api/me/clock-in", headers=h, json={"location_id": loc["id"]})
    me_ = [p for p in client.get("/api/dashboard/live", headers=owner).json()["personen"] if p["employee_id"] == emp["id"]][0]
    assert me_["status"] == "aan_het_werk"
    # verslepen in de kalender maakt een gepubliceerde dienst weer concept
    moved = client.put(f"/api/shifts/{s['id']}", headers=owner, json={"employee_id": emp["id"], "location_id": loc["id"],
                       "date": (today + timedelta(days=1)).isoformat(), "start": "09:00", "end": "11:00"}).json()
    assert moved["status"] == "concept" and moved["was_gepubliceerd"]
    client.post("/api/me/clock-out", headers=h, json={})


def _past_entries(client, owner, emp, loc, days):
    for d, s, e, p in days:
        r = client.post("/api/entries", headers=owner, json={"employee_id": emp["id"], "location_id": loc["id"], "date": d,
                        "start": s, "end": e, "pause_min": p, "reason": "testgegevens"})
        assert r.status_code == 200, r.text


@pytest.fixture
def rates(client, owner):
    r = client.post("/api/rates", headers=owner, json={"valid_from": "2020-01-01", "saturday_pct": 25, "sunday_pct": 100,
                    "holiday_pct": 100, "night_pct": 20, "overtime_pct": 50, "overtime_after_week": 38, "travel_per_km": 0.23,
                    "travel_max_km_day": 60, "note": "testtarieven"})
    assert r.status_code == 200


def test_weeksheet_sign_approve_and_mail_to_local_server(client, owner, make_employee, location, rates):
    from aiosmtpd.controller import Controller

    class Box:
        def __init__(self):
            self.msgs = []

        async def handle_DATA(self, server, session, envelope):
            self.msgs.append(envelope)
            return "250 OK"
    box = Box()
    ctl = Controller(box, hostname="127.0.0.1", port=8526)
    ctl.start()
    try:
        emp, h, _ = make_employee(wage=14.5, travel_km=12)
        loc = location("Weekbriefje object")
        y, w = 2026, 10  # 2-8 maart 2026
        _past_entries(client, owner, emp, loc, [("2026-03-02", "08:00", "16:30", 30), ("2026-03-07", "09:00", "13:00", 0)])
        p = client.get(f"/api/me/weeks/{y}/{w}", headers=h).json()
        assert p["totaal"]["uren"] == 12.0 and "loon_basis" not in p["totaal"]
        assert client.post(f"/api/weeks/{emp['id']}/{y}/{w}/decide", headers=owner, json={"signature_png_b64": PNG}).status_code == 409
        s = client.post(f"/api/me/weeks/{y}/{w}/sign", headers=h, json={"signature_png_b64": PNG, "remarks": "Alles klopt"})
        assert s.status_code == 200 and s.json()["status"] == "ondertekend"
        a = client.post(f"/api/weeks/{emp['id']}/{y}/{w}/decide", headers=owner, json={"signature_png_b64": PNG})
        assert a.status_code == 200 and a.json()["status"] == "goedgekeurd", a.text
        t = a.json()["totaal"]
        # 8u werkdag + 4u zaterdag (25%) ; reiskosten 2 dagen x 24 km x 0,23
        assert t["loon_basis"] == 174.0 and t["toeslagen"] == 14.5 and t["reiskosten"] == 11.04 and t["kosten_totaal"] == 199.54
        pdf = client.get(f"/api/weeks/{emp['id']}/{y}/{w}/pdf", headers=owner)
        assert pdf.content[:4] == b"%PDF"
        m = client.post(f"/api/weeks/{emp['id']}/{y}/{w}/prepare-mail", headers=owner).json()
        assert m["status"] == "concept" and m["to"] == "uren@cleanschoonmaakbedrijf.nl" and len(m["attachments"]) == 2
        assert box.msgs == []  # niets automatisch verzonden
        # route 'uit' -> verzenden mislukt bewust
        assert client.post(f"/api/admin/mail/{m['id']}/send", headers=owner).json()["status"] == "mislukt"
        client.put("/api/admin/settings/mail", headers=owner, json={"route": "smtp", "host": "127.0.0.1", "port": 8526,
                   "security": "geen", "from_email": "test@test.local"})
        sent = client.post(f"/api/admin/mail/{m['id']}/send", headers=owner).json()
        assert sent["status"] == "verzonden", sent
        assert len(box.msgs) == 1 and box.msgs[0].rcpt_tos == ["uren@cleanschoonmaakbedrijf.nl"]
        body = box.msgs[0].content
        assert b"weekbriefje-" in body and b".xlsx" in body and b".pdf" in body
        assert client.post(f"/api/admin/mail/{m['id']}/send", headers=owner).status_code == 409
    finally:
        ctl.stop()
        client.put("/api/admin/settings/mail", headers=owner, json={"route": "uit"})


def _xlsx_sum(content: bytes, sheet: str, header: str) -> float:
    wb = load_workbook(io.BytesIO(content))
    ws = wb[sheet]
    hdr_row = 9
    col = next(c.column for c in ws[hdr_row] if c.value == header)
    total = 0.0
    formula = None
    for row in ws.iter_rows(min_row=hdr_row + 1):
        a = row[0].value
        v = row[col - 1].value
        if a == "Totaal":
            formula = v
            break
        total += float(v or 0)
    assert formula and formula.startswith("=SUBTOTAL(9,")
    return round(total, 2)


def test_reports_totals_match_dashboard_pdf_and_excel(client, owner, make_employee, location, rates):
    e1, _, _ = make_employee(name="Rapport Anna", wage=15)
    e2, _, _ = make_employee(name="Rapport Bram", wage=16.25, contract=24)
    loc = location("Rapport object")
    _past_entries(client, owner, e1, loc, [("2025-06-02", "06:00", "14:00", 30), ("2025-06-15", "10:00", "14:15", 0),
                                           ("2025-06-09", "22:00", "06:00", 0)])  # 9 juni 2025 = Tweede Pinksterdag
    _past_entries(client, owner, e2, loc, [("2025-06-03", "08:00", "17:00", 45), ("2025-06-04", "08:00", "17:00", 45),
                                           ("2025-06-05", "08:00", "17:00", 45), ("2025-06-06", "08:00", "15:00", 30)])
    q = "kind=maand&ref=2025-06-15"
    dash = client.get("/api/dashboard/summary?start=2025-06-01&end=2025-06-30", headers=owner).json()
    js = client.get(f"/api/reports/hours?{q}&format=json", headers=owner).json()
    x = client.get(f"/api/reports/hours?{q}&format=xlsx", headers=owner).content
    pdf = client.get(f"/api/reports/hours?{q}&format=pdf", headers=owner).content
    assert pdf[:4] == b"%PDF"
    pay = client.get(f"/api/reports/payroll?kind=maand&ref=2025-06-15", headers=owner).json()
    assert js["totaal"]["uren"] == dash["totaal"]["uren"] == _xlsx_sum(x, "Registraties", "Uren") == pay["totaal"]["uren"]
    px = client.get(f"/api/reports/payroll?kind=maand&ref=2025-06-15&format=xlsx", headers=owner).content
    assert _xlsx_sum(px, "Loon", "Totaal") == dash["totaal"]["kosten_totaal"] == pay["totaal"]["kosten_totaal"]
    assert _xlsx_sum(px, "Loon", "Overuren") == pay["totaal"]["overuren"]
    anna = next(r for r in pay["regels"] if r["medewerker"] == "Rapport Anna")
    assert anna["uren_zondag"] == 4.25 and anna["uren_feestdag"] == 2.0 and anna["uren_nacht"] > 0
    bram = next(r for r in pay["regels"] if r["medewerker"] == "Rapport Bram")
    assert bram["uren"] == 31.25 and bram["overuren"] == 7.25  # contract 24 uur
    csv = client.get(f"/api/reports/payroll?kind=maand&ref=2025-06-15&format=csv", headers=owner)
    assert "Rapport Bram" in csv.text and ";" in csv.text
    # vaststellen kan pas als alles is goedgekeurd
    assert client.post("/api/reports/payroll/close", headers=owner, json={"kind": "maand", "ref": "2025-06-15"}).status_code == 409


def test_payroll_close_locks_period(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    loc = location("Lock object")
    _past_entries(client, owner, emp, loc, [("2024-02-06", "08:00", "12:00", 0)])
    eid = client.get("/api/entries?start=2024-02-06&end=2024-02-06&employee_id=%d" % emp["id"], headers=owner).json()["regels"][0]["id"]
    with SessionLocal() as db:
        db.get(TimeEntry, eid).status = "goedgekeurd"
        db.commit()
    # 4-wekenperiode 2 van 2024
    r = client.post("/api/reports/payroll/close", headers=owner, json={"kind": "4weken", "ref": "2024-02-06"})
    if r.status_code == 409 and "nog niet goedgekeurd" in r.text:
        pytest.skip("andere testregistraties in dezelfde periode")
    assert r.status_code == 200, r.text
    assert client.patch(f"/api/entries/{eid}", headers=owner, json={"end": "13:00", "reason": "te laat"}).status_code == 409


def test_integration_api_key_scopes(client, owner, make_employee, location):
    emp, h, _ = make_employee()
    loc = location("Koppeling object")
    k = client.post("/api/admin/api-keys", headers=owner, json={"name": "Rittenregistratie", "scopes": ["inklokken"]}).json()
    hk = {"X-API-Key": k["sleutel"]}
    assert client.get("/api/v1/employees", headers=hk).status_code == 403
    r = client.post("/api/v1/clock-in", headers=hk, json={"personeelsnummer": emp["personnel_number"], "location_id": loc["id"], "ritnummer": "R2026-000123"})
    assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/status/{emp['personnel_number']}", headers=hk).json()["ingeklokt"]
    assert client.post("/api/v1/clock-out", headers=hk, json={"personeelsnummer": emp["personnel_number"]}).status_code == 200
    client.delete(f"/api/admin/api-keys/{k['id']}", headers=owner)
    assert client.get(f"/api/v1/status/{emp['personnel_number']}", headers=hk).status_code == 401


def test_qr_pdf_leave_sick_privacy_retention_audit(client, owner, make_employee, location):
    emp, h, email = make_employee()
    loc = location("QR object")
    pdf = client.get(f"/api/locations/{loc['id']}/qr.pdf", headers=owner)
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    lv = client.post("/api/me/leave", headers=h, json={"kind": "vakantie", "date_from": "2026-08-03", "date_to": "2026-08-14", "hours": 80})
    assert lv.status_code == 200
    assert client.post(f"/api/leave/{lv.json()['id']}/decide", headers=owner, json={"approve": True}).json()["status"] == "goedgekeurd"
    sick = client.post("/api/me/sick", headers=h, json={"date_from": str(date.today()), "note": "sleutel ligt bij receptie"})
    assert sick.status_code == 200 and client.post("/api/me/sick", headers=h, json={"date_from": str(date.today())}).status_code == 409
    priv = client.get("/api/admin/privacy/me", headers=h).json()
    assert priv["gebruiker"]["email"] == email and "password_hash" not in priv["gebruiker"]
    assert len(priv["verlof_en_ziekte"]) == 2
    ret = client.get("/api/admin/retention", headers=owner).json()
    assert {r["sleutel"] for r in ret} >= {"werkfotos", "registraties"}
    assert isinstance(client.post("/api/admin/retention/run", headers=owner).json(), dict)
    audit = client.get("/api/admin/audit?q=ziek", headers=owner).json()
    assert any(a["action"] == "ziek_gemeld" for a in audit)


def test_photo_upload_and_access_control(client, owner, make_employee, location):
    e1, h1, _ = make_employee()
    e2, h2, _ = make_employee()
    loc = location("Foto object")
    eid = client.post("/api/me/clock-in", headers=h1, json={"location_id": loc["id"]}).json()["id"]
    data = open(__import__("app.core.config", fromlist=["LOGO"]).LOGO, "rb").read()
    r = client.post(f"/api/me/entries/{eid}/photo", headers=h1, files={"file": ("werk.png", data, "image/png")})
    assert r.status_code == 200
    bad = client.post(f"/api/me/entries/{eid}/photo", headers=h1, files={"file": ("x.png", b"MZ\x90\x00 nep", "image/png")})
    assert bad.status_code == 415
    fid = r.json()["id"]
    assert client.get(f"/api/me/files/{fid}", headers=h1).content == data
    assert client.get(f"/api/me/files/{fid}", headers=h2).status_code == 404
    assert client.get(f"/api/files/{fid}", headers=owner).status_code == 200
    from app.core.crypto import files_dir
    assert not any(data[:8] in f.read_bytes() for f in files_dir().glob("*.bin"))  # versleuteld op schijf
    film = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * (21 * 1024 * 1024)  # groter dan de grens voor foto's
    url = f"/api/me/entries/{eid}/photo"
    r = client.post(url, headers=h1, files={"file": ("werk.mp4", film, "video/mp4")})
    assert r.status_code == 200, r.text
    v = client.get(f"/api/files/{r.json()['id']}", headers=owner)
    assert v.content == film and v.headers["content-type"] == "video/mp4"
    assert client.get(f"/api/me/files/{r.json()['id']}", headers=h2).status_code == 404
    assert client.post(url, headers=h1, files={"file": ("groot.mp4", film + b"\x00" * (80 * 1024 * 1024), "video/mp4")}).status_code == 413
    assert client.post(url, headers=h1, files={"file": ("x.pdf", b"%PDF-1.4 x", "application/pdf")}).status_code == 415
    client.post("/api/me/clock-out", headers=h1, json={})


def test_backup_and_restore(client, owner):
    import shutil
    if not shutil.which("pg_dump"):
        pytest.skip("pg_dump niet beschikbaar")
    r = client.post("/api/admin/backups", headers=owner)
    assert r.status_code == 200, r.text
    name = r.json()["naam"]
    assert any(b["naam"] == name for b in client.get("/api/admin/backups", headers=owner).json()["backups"])
    assert client.post(f"/api/admin/backups/{name}/restore", headers=owner).status_code == 400  # bevestiging nodig
    assert client.post(f"/api/admin/backups/{name}/restore?bevestig=true", headers=owner).status_code == 200
    assert client.get("/api/auth/me", headers=owner).status_code == 200
