"""Medewerkersportaal: afscherming, in- en uitklokken, pauze, uren, verlof, QR en accounts."""
from datetime import date, datetime, time, timedelta

import pytest
from fastapi.testclient import TestClient

from app.core import TZ, put_setting, today
from app.models import Absence, ClockSession, Customer, Employee, Location, Shift, TimeEntry, User, now
from app.services import clock


def login(client, email, pw):
    c = TestClient(client.app)
    r = c.post("/api/auth/login", data={"username": email, "password": pw})
    assert r.status_code == 200, r.text
    c.headers["Authorization"] = "Bearer " + r.json()["access_token"]
    return c


@pytest.fixture(scope="module")
def world(client):
    from app.db import SessionLocal
    db = SessionLocal()
    cust = db.query(Customer).first()
    locs = [Location(customer_id=cust.id, name=f"Portaaltest {n}", address="Teststraat 1", city="Zeist", lat=52.09, lng=5.23) for n in "AB"]
    emps = [Employee(name=f"Portaal Tester {n}", email=f"portaal{n}@example.nl", contract_hours_week=20) for n in "AB"]
    db.add_all(locs + emps)
    db.commit()
    db.add(Shift(employee_id=emps[0].id, location_id=locs[0].id, date=today(), start_time=time(8), end_time=time(10), status="definitief"))
    db.add(Shift(employee_id=emps[1].id, location_id=locs[1].id, date=today(), start_time=time(8), end_time=time(10), status="definitief"))
    db.commit()
    out = {"locs": [l.id for l in locs], "emps": [e.id for e in emps], "cs": []}
    for e in emps:
        acc = client.post(f"/api/klok/accounts/{e.id}", json={"email": e.email}).json()
        c = login(client, e.email, acc["wachtwoord"])
        assert c.get("/api/mijn/overzicht").status_code == 403  # eerst eigen wachtwoord
        assert c.post("/api/auth/password", json={"current": acc["wachtwoord"], "new": acc["wachtwoord"]}).status_code == 400
        assert c.post("/api/auth/password", json={"current": acc["wachtwoord"], "new": "Eigen-Wachtwoord-1"}).status_code == 200
        out["cs"].append(c)
    db.close()
    return out


def back(db, eid, **kw):
    """Zet het begin van de lopende dienst terug in de tijd."""
    s = clock.open_session(db, eid)
    s.started_at = now() - timedelta(**kw)
    db.commit()


def test_afscherming(client, world):
    a, b = world["cs"]
    for p in ("/employees", "/dashboard", "/users", "/customers", "/klok/nu", "/klok/uren?start=2026-01-01&end=2026-01-02", "/klok/accounts",
              "/klok/qr", "/settings/inklokken", "/timesheets?start=2026-01-01&end=2026-01-02", "/accountant/overview", "/chat/groep"):
        assert a.get("/api" + p).status_code == 403, p
    me = a.get("/api/mijn/overzicht").json()
    assert {d["object"]["naam"] for d in me["diensten"]} == {"Portaaltest A"} and [l["naam"] for l in me["locaties"]] == ["Portaaltest A"]
    assert client.get("/api/mijn/overzicht").status_code == 403  # directeur is geen medewerker
    shift_b = b.get("/api/mijn/overzicht").json()["diensten"][0]["id"]
    assert a.post("/api/mijn/inklokken", json={"shift_id": shift_b}).json()["detail"] == "dienst_onbekend"
    assert a.post("/api/mijn/inklokken", json={"location_id": world["locs"][1]}).json()["detail"] == "locatie_onbekend"


def test_klokken_pauze_taken(client, world, db):
    a, b = world["cs"]
    eid = world["emps"][0]
    d = a.get("/api/mijn/overzicht").json()["diensten"][0]
    assert a.post("/api/mijn/inklokken", json={"shift_id": d["id"], "lat": 52.09, "lng": 5.23, "nauwkeurigheid": 20}).status_code == 200
    assert a.post("/api/mijn/inklokken", json={"shift_id": d["id"]}).json()["detail"] == "al_ingeklokt"
    assert b.post("/api/mijn/pauze", json={"aan": True}).json()["detail"] == "niet_ingeklokt"
    assert a.post("/api/mijn/taken", json={"nummer": 0, "klaar": True}).status_code == 200
    assert a.post("/api/mijn/taken", json={"nummer": 999, "klaar": True}).status_code == 404
    assert any(x["medewerker"] == "Portaal Tester A" and x["taken_klaar"] == 1 for x in client.get("/api/klok/nu").json()["bezig"])
    live = client.get("/api/klok/nu").json()
    waiting = {x["medewerker"] for x in live["te_laat"] + live["straks"]}
    assert "Portaal Tester B" in waiting and "Portaal Tester A" not in waiting
    back(db, eid, hours=2)
    s = clock.open_session(db, eid)
    s.break_start = now() - timedelta(minutes=30)
    db.commit()
    r = a.post("/api/mijn/uitklokken", json={"opmerking": "Klaar", "lat": 52.2, "lng": 5.23, "nauwkeurigheid": 10})
    assert r.json()["uren"] == pytest.approx(1.5, abs=0.02)
    assert a.post("/api/mijn/uitklokken", json={}).json()["detail"] == "niet_ingeklokt"
    assert a.get("/api/mijn/overzicht").json()["diensten"][0]["gedaan"]
    row = next(x for x in client.get("/api/klok/uren", params={"start": today() - timedelta(days=1), "end": today()}).json() if x["employee_id"] == eid)
    assert row["status"] == "ingediend" and "pauze 30 min" in row["notitie"] and row["signalen"] == ["12,2 km van het object"]
    db.expire_all()
    s = db.query(ClockSession).filter_by(time_entry_id=row["id"]).one()
    assert (row["in"], row["uit"], row["pauze"], row["tijdbron"]) == (*(f"{x.astimezone(TZ):%H:%M}" for x in (s.started_at, s.ended_at)), 30, "geklokt")
    assert row["week"] == date.fromisoformat(row["datum"]).isocalendar().week
    # Signaal: niet mee met 'alles goedkeuren'; aanpassen en daarna los goedkeuren
    span = {"start": today() - timedelta(days=1), "end": today()}
    client.post("/api/klok/uren/goedkeuren", params=span)
    db.expire_all()
    assert db.get(TimeEntry, row["id"]).status == "ingediend"
    assert client.post(f"/api/klok/uren/{row['id']}/aanpassen", json={"uren": 1.25, "reden": "Eerder weg"}).status_code == 200
    assert client.patch(f"/api/timesheets/{row['id']}?status=goedgekeurd").status_code == 200
    assert client.post(f"/api/klok/uren/{row['id']}/aanpassen", json={"uren": 9, "reden": "Te laat"}).status_code == 400
    mine = a.get("/api/mijn/uren", params={"start": today() - timedelta(days=3)}).json()
    assert mine["totaal"] == 1.25 and b.get("/api/mijn/uren", params={"start": today() - timedelta(days=3)}).json()["regels"] == []
    for soort, begin in (("xlsx", b"PK"), ("pdf", b"%PDF")):
        assert client.get("/api/klok/export", params={**span, "soort": soort}).content.startswith(begin)


def test_vergeten_uit_te_klokken(client, world, db):
    b, eid = world["cs"][1], world["emps"][1]
    assert b.post("/api/mijn/inklokken", json={"location_id": world["locs"][1]}).status_code == 200
    back(db, eid, hours=20)
    assert b.post("/api/mijn/uitklokken", json={}).json()["detail"] == "te_lang"
    db.expire_all()
    s = clock.open_session(db, eid)  # blijft gewoon open
    end = (s.started_at + timedelta(hours=3)).astimezone(TZ)
    r = b.post("/api/mijn/uitklokken", json={"eindtijd": f"{end:%H:%M}"})  # kan over middernacht gaan
    assert r.json()["uren"] == pytest.approx(3, abs=0.02)
    db.expire_all()
    row = next(x for x in clock.hours(db, today() - timedelta(days=2), today()) if x["employee_id"] == eid)
    assert "eindtijd zelf ingevuld" in row["signalen"]
    # Per ongeluk: meteen uit, geen urenregel. Kantoor kan ook uitklokken, niet in de toekomst.
    b.post("/api/mijn/inklokken", json={"location_id": world["locs"][1]})
    assert b.post("/api/mijn/uitklokken", json={}).json()["uren"] == 0
    b.post("/api/mijn/inklokken", json={"location_id": world["locs"][1]})
    back(db, eid, hours=1)
    sid = clock.open_session(db, eid).id
    assert client.post(f"/api/klok/sessies/{sid}/uitklokken", json={"datum": str(today() + timedelta(days=1)), "tijd": "12:00"}).status_code == 400
    local = datetime.now(TZ) - timedelta(minutes=2)
    assert client.post(f"/api/klok/sessies/{sid}/uitklokken", json={"datum": f"{local:%Y-%m-%d}", "tijd": f"{local:%H:%M}"}).status_code == 200


def test_gelijktijdig_blijft_een_sessie(world, db):
    from sqlalchemy.exc import IntegrityError
    e, l = world["emps"][0], world["locs"][0]
    db.add_all([ClockSession(employee_id=e, open_key=e, location_id=l), ClockSession(employee_id=e, open_key=e, location_id=l)])
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_zelf_ingevuld(client, world, db):
    a, l = world["cs"][0], world["locs"][0]
    d = str(today() - timedelta(days=5))
    body = {"location_id": l, "datum": d, "start": "22:00", "eind": "01:30", "pauze": 30, "reden": "Telefoon leeg"}
    assert a.post("/api/mijn/uren", json={**body, "reden": " "}).json()["detail"] == "reden_nodig"
    assert a.post("/api/mijn/uren", json={**body, "location_id": world["locs"][1]}).json()["detail"] == "locatie_onbekend"
    assert a.post("/api/mijn/uren", json={**body, "datum": str(today() + timedelta(days=1))}).json()["detail"] == "datum_onjuist"
    assert a.post("/api/mijn/uren", json=body).json()["uren"] == 3
    assert a.post("/api/mijn/uren", json=body).json()["detail"] == "al_uren"
    row = next(x for x in clock.hours(db, date.fromisoformat(d), date.fromisoformat(d)) if x["employee_id"] == world["emps"][0])
    assert row["signalen"] == ["zelf ingevuld"]
    assert (row["in"], row["uit"], row["pauze"], row["tijdbron"]) == ("22:00", "01:30", 30, "zelf")
    # Zonder kloktijd: de tijd uit het rooster, herkenbaar aan de bron; zonder rooster niets
    dag, e, l2 = today() - timedelta(days=9), world["emps"][0], world["locs"][1]
    entry = TimeEntry(employee_id=e, location_id=l2, date=dag, hours=2, status="ingediend")
    db.add(entry)
    db.commit()
    assert clock.times(db, [entry])[entry.id] == {"in": None, "uit": None, "pauze": None, "tijdbron": None}
    shift = Shift(employee_id=e, location_id=l2, date=dag, start_time=time(17), end_time=time(19), status="definitief")
    db.add(shift)
    db.commit()
    assert clock.times(db, [entry])[entry.id] == {"in": "17:00", "uit": "19:00", "pauze": None, "tijdbron": "rooster"}
    db.delete(entry)
    db.delete(shift)
    db.commit()


def test_qr(client, world, db):
    a = world["cs"][0]
    pdf = client.get("/api/klok/qr", params={"location_id": world["locs"][1]})
    assert pdf.content.startswith(b"%PDF")
    loc = db.get(Location, world["locs"][1])
    old = loc.clock_token
    assert len(old) > 15 and a.get(f"/api/mijn/qr/{old}").json()["naam"] == "Portaaltest B"
    cfg = {"qr_verplicht": True, "locatie_vragen": False, "max_afstand_m": 300}
    assert client.put("/api/klok/instellingen", json=cfg).status_code == 200
    assert a.post("/api/mijn/inklokken", json={"location_id": world["locs"][0]}).json()["detail"] == "qr_nodig"
    assert a.post("/api/mijn/inklokken", json={"qr": old}).status_code == 200
    a.post("/api/mijn/uitklokken", json={})
    client.post(f"/api/klok/qr/{loc.id}/vernieuwen")
    assert a.post("/api/mijn/inklokken", json={"qr": old}).json()["detail"] == "qr_onbekend"
    put_setting(db, "inklokken", {**cfg, "qr_verplicht": False})


def test_verlof_en_ziek(client, world, db):
    a, b = world["cs"]
    s, e = str(today() + timedelta(days=30)), str(today() + timedelta(days=34))
    assert a.post("/api/mijn/verlof", json={"type": "verlof", "start": e, "eind": s}).json()["detail"] == "datum_onjuist"
    assert a.post("/api/mijn/verlof", json={"type": "verlof", "start": s, "eind": e}).status_code == 200
    assert a.post("/api/mijn/verlof", json={"type": "verlof", "start": s, "eind": e}).json()["detail"] == "al_gemeld"
    req = next(x for x in client.get("/api/klok/verlof").json() if x["employee_id"] == world["emps"][0])
    assert client.patch(f"/api/hr/absences/{req['id']}?status=goedgekeurd").status_code == 200
    assert client.patch(f"/api/hr/absences/{req['id']}?status=afgewezen").status_code == 400
    assert b.post("/api/mijn/verlof", json={"type": "ziek", "start": str(today())}).status_code == 200
    assert db.query(Absence).filter_by(employee_id=world["emps"][1], type="ziek").count() == 1
    assert b.get("/api/mijn/overzicht").json()["verlof"][0]["type"] == "ziek" and b.post("/api/mijn/taal", json={"taal": "ar"}).status_code == 200


def test_accounts(client, world, db):
    a, eid = world["cs"][0], world["emps"][0]
    assert client.post(f"/api/klok/accounts/{eid}", json={"email": "directeur@cleanschoonmaakbedrijf.nl"}).status_code == 409
    assert client.post("/api/users", json={"email": "x@example.nl", "name": "X", "role": "medewerker", "password": "lang-genoeg-1"}).status_code == 400
    # Een nieuw tijdelijk wachtwoord maakt geen tweede account
    r = client.post(f"/api/klok/accounts/{eid}", json={"email": "portaala@example.nl"}).json()
    assert db.query(User).filter_by(employee_id=eid).count() == 1 and len(r["wachtwoord"]) == 14
    assert client.post(f"/api/klok/accounts/{eid}/blokkeren").status_code == 200
    assert a.get("/api/auth/me").status_code == 401
