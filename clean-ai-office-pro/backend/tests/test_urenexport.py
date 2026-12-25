"""Uren controleren: filters, rechten en gelijke totalen op het scherm, in Excel en in PDF."""
import re
import shutil
import subprocess
from datetime import date, datetime, time, timedelta
from io import BytesIO
from zipfile import ZipFile

import pytest
from openpyxl import load_workbook
from test_medewerkersportaal import login

from app.core import TZ
from app.models import ActivityLog, ClockSession, Customer, Employee, Location, Shift, TimeEntry, User
from app.security import hash_password
from app.services import clock, hours_report

MON = date(2025, 12, 29)  # maandag van week 1 van 2026
SPAN = {"start": "2025-12-01", "end": "2026-01-31"}


@pytest.fixture(scope="module")
def data(client):
    """Drie medewerkers bij twee klanten, met gelijke namen, een ster in een naam en een tekst die op een formule lijkt."""
    from app.db import SessionLocal
    db = SessionLocal()
    custs = [Customer(name="Exporttest *"), Customer(name="Exporttest <B> & Zn")]
    db.add_all(custs)
    db.flush()
    locs = [Location(customer_id=custs[0].id, name="Kantoor"), Location(customer_id=custs[0].id, name="=Magazijn"), Location(customer_id=custs[1].id, name="Kantoor")]
    emps = [Employee(name="Jan Export", contract_hours_week=6), Employee(name="Jan Export", contract_hours_week=20), Employee(name="Łucja Ünal-Export", contract_hours_week=20)]
    db.add_all(locs + emps)
    db.flush()
    row = lambda e, l, n, h, st, note="": TimeEntry(employee_id=emps[e].id, location_id=locs[l].id, date=MON + timedelta(days=n), hours=h, status=st, note=note)
    rows = [row(0, 0, 0, 4.1, "goedgekeurd"), row(0, 0, 1, 3.2, "goedgekeurd"), row(0, 2, 5, 2.35, "goedgekeurd"), row(0, 1, 7, 1.7, "ingediend", "=1+1"),
            row(1, 0, 0, 2.25, "ingediend", "Zelf ingevuld 08:00-10:30, pauze 15 min. Klok vergeten"), row(1, 2, 3, 3, "afgekeurd"),
            row(2, 1, 6, 5, "goedgekeurd"), row(2, 2, 28, 1.15, "ingediend")]
    db.add_all(rows + [Shift(employee_id=emps[0].id, location_id=locs[0].id, date=MON, start_time=time(8), end_time=time(11), status="definitief")])
    db.flush()
    at = lambda h, m=0: datetime(2025, 12, 30, h, m, tzinfo=TZ)
    db.add(ClockSession(employee_id=emps[0].id, location_id=locs[0].id, started_at=at(8), ended_at=at(12), break_minutes=30, method="qr", time_entry_id=rows[1].id))
    db.commit()
    out = {"e": [x.id for x in emps], "k": [x.id for x in custs], "l": [x.id for x in locs], "r": [x.id for x in rows]}
    yield out
    db.query(ClockSession).filter(ClockSession.time_entry_id.in_(out["r"])).delete()
    db.query(TimeEntry).filter(TimeEntry.id.in_(out["r"])).delete()
    db.query(Shift).filter(Shift.employee_id.in_(out["e"])).delete()
    db.query(Location).filter(Location.id.in_(out["l"])).delete()
    db.query(Customer).filter(Customer.id.in_(out["k"])).delete()
    db.query(Employee).filter(Employee.id.in_(out["e"])).delete()
    db.commit()
    db.close()


def ask(client, path, **kw):
    return client.post(f"/api/klok/uren/{path}", json={**SPAN, **kw})


# keuze -> verwachte regels (nummers uit de fixture)
CASES = {
    "een medewerker": (lambda d: {"medewerkers": d["e"][:1]}, [0, 1, 2, 3]),
    "twee medewerkers": (lambda d: {"medewerkers": d["e"][1:]}, [4, 5, 6, 7]),
    "een klant": (lambda d: {"klanten": d["k"][:1]}, [0, 1, 3, 4, 6]),
    "twee klanten": (lambda d: {"klanten": d["k"]}, [0, 1, 2, 3, 4, 5, 6, 7]),
    "een object": (lambda d: {"objecten": d["l"][2:]}, [2, 5, 7]),
    "samen": (lambda d: {"medewerkers": [d["e"][0], d["e"][2]], "klanten": d["k"][:1]}, [0, 1, 3, 6]),
    "samen met status": (lambda d: {"medewerkers": d["e"], "klanten": d["k"][1:], "statussen": ["goedgekeurd", "ingediend"]}, [2, 7]),
    "aangevinkt": (lambda d: {"medewerkers": d["e"], "omvang": "selectie", "regels": [d["r"][0], d["r"][7]]}, [0, 7]),
}


@pytest.mark.parametrize("case", CASES)
def test_scherm_excel_en_pdf_zijn_gelijk(client, data, case, tmp_path):
    make, expect = CASES[case]
    c, ids = make(data), [data["r"][i] for i in expect]
    shown = ask(client, "overzicht", **{**c, "omvang": "gefilterd", "regels": []}).json()["regels"]
    if c.get("omvang") != "selectie":
        assert sorted(r["id"] for r in shown) == sorted(ids)
    t = ask(client, "totalen", **c).json()
    rows = [r for r in shown if r["id"] in ids]
    assert t["regels"] == len(ids) and t["uren"] == round(sum(r["uren"] for r in rows if r["status"] != "afgekeurd"), 2)
    for part in t["per"].values():
        assert round(sum(x["uren"] for x in part), 2) == t["uren"]

    for report in ("uitgebreid", "medewerker", "klant", "eenvoudig", "loon"):
        want = t["goedgekeurd"] if report == "loon" else t["uren"]
        r = ask(client, "export", **c, soort="xlsx", rapport=report)
        if report == "loon" and not t["goedgekeurd"]:
            assert r.status_code == 400
            continue
        assert r.status_code == 200, r.text
        wb = load_workbook(BytesIO(r.content), data_only=True)
        det = list(wb["Gedetailleerde uren"].values)
        col = {h: i for i, h in enumerate(det[0])}
        assert len(det) - 2 == len(ids)
        assert sorted((x[col["Medewerker"]], x[col["Klant"]], x[col["Object"]], x[col["Uren"]]) for x in det[1:-1]) == sorted((x["medewerker"], x["klant"], x["object"], x["uren"]) for x in rows)
        assert det[-1][col["Uren"]] == t["uren"] and isinstance(det[1][col["Datum"]], datetime)
        for name in ("Totaal per medewerker", "Totaal per klant", "Totaal per object"):
            s = list(wb[name].values)
            assert s[-1][s[0].index("Uren")] == t["uren"]
        assert next(v[1] for v in wb["Algemeen totaal"].values if v[0] == "Totaal uren") == t["uren"]
        if report != "uitgebreid":
            s = list(wb.worksheets[0].values)
            i = s[0].index("Goedgekeurde uren" if report == "loon" else "Uren")
            assert next(v[i] for v in s if v[0] == "Totaal") == want
        r = ask(client, "export", **c, soort="pdf", rapport=report)
        assert r.content.startswith(b"%PDF")
        if shutil.which("pdftotext"):
            text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=r.content, capture_output=True, check=True).stdout.decode()
            found = re.search(r"Totaal (?:goedgekeurde )?uren\s+([\d.,]+)", text)
            assert float(found[1].replace(".", "").replace(",", ".")) == want
            assert "Pagina 1 van" in text
            if case == "een medewerker":
                assert "Łucja" not in text and "Medewerkers (1)" in text


@pytest.mark.skipif(not shutil.which("soffice"), reason="LibreOffice niet aanwezig")
@pytest.mark.parametrize("report", ["uitgebreid", "medewerker", "loon"])
def test_excelformules_rekenen_echt(client, data, report, tmp_path):
    """Laat een echt rekenprogramma alles opnieuw uitrekenen en vergelijk elke cel met de opgeslagen uitkomst."""
    r = ask(client, "export", medewerkers=data["e"], soort="xlsx", rapport=report, apart="medewerker")
    wb = load_workbook(BytesIO(r.content))
    n = 0
    for ws in wb.worksheets:  # openpyxl bewaart geen uitkomsten, dus LibreOffice moet zelf rekenen
        n += sum(isinstance(c.value, str) and c.data_type == "f" for row in ws.iter_rows() for c in row)
    assert n > 40
    wb.save(tmp_path / "in.xlsx")
    subprocess.run(["soffice", "--headless", f"-env:UserInstallation=file://{tmp_path}/lo", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", str(tmp_path / "uit"), str(tmp_path / "in.xlsx")],
                   check=True, capture_output=True, timeout=110)
    a, b = load_workbook(BytesIO(r.content), data_only=True), load_workbook(tmp_path / "uit" / "in.xlsx", data_only=True)
    for ws in a.worksheets:
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, (int, float)):
                    assert b[ws.title][c.coordinate].value == pytest.approx(c.value, abs=0.001), (ws.title, c.coordinate)


def test_kolommen_apart_en_grenzen(client, data):
    base = {"medewerkers": data["e"]}
    r = ask(client, "export", **base, soort="xlsx", kolommen=["datum", "klant", "uren"])
    wb = load_workbook(BytesIO(r.content))
    # zonder de kolom Medewerker geen namen elders in het bestand; Status komt erbij vanwege een afgekeurde regel
    assert [c.value for c in wb["Gedetailleerde uren"][1]] == ["Datum", "Klant", "Uren", "Status"]
    assert "Totaal per medewerker" not in wb.sheetnames
    assert not any("Export" in str(c.value) and "Jan" in str(c.value) for ws in wb for row in ws.iter_rows() for c in row)
    z = ask(client, "export", **base, soort="pdf", apart="medewerker")
    assert z.headers["content-type"] == "application/zip" and len(ZipFile(BytesIO(z.content)).namelist()) == 3
    assert ask(client, "export", medewerkers=data["e"][:1], soort="pdf", apart="medewerker").content.startswith(b"%PDF")
    sheets = load_workbook(BytesIO(ask(client, "export", **base, soort="xlsx", apart="klant").content)).sheetnames
    assert len(sheets) == 5 + 2
    assert ask(client, "export", **base, soort="xlsx", kolommen=["uurloon"]).status_code == 400
    assert ask(client, "export", **base, soort="pdf", rapport="eenvoudig", kolommen=["uren"]).status_code == 200
    assert ask(client, "export", medewerkers=[10**6], soort="pdf").status_code == 400  # niets gevonden
    assert ask(client, "export", **base, soort="pdf", omvang="selectie", regels=[data["r"][0], 10**6]).status_code == 409
    assert ask(client, "export", start="2020-01-01", end="2026-01-01", soort="pdf").status_code == 400
    everything = ask(client, "totalen", omvang="alles", medewerkers=data["e"][:1]).json()
    assert everything["regels"] >= len(data["r"])
    wide = sum((list(x[1:][0]) + list(x[2]) for x in [hours_report.REPORTS["uitgebreid"]]), [])
    assert ask(client, "export", **base, soort="pdf", kolommen=wide).status_code == 200


def test_keuzes_en_afwijkingen(client, data, db):
    d = ask(client, "overzicht", klanten=data["k"][1:]).json()
    emp = {x["id"]: x for x in d["keuzes"]["medewerkers"]}
    assert emp[data["e"][0]]["regels"] == 1 and emp[data["e"][0]]["naam"] == f"Jan Export (nr. {data['e'][0]})"
    assert {x["klant_id"] for x in d["keuzes"]["objecten"] if x["id"] in data["l"]} == set(data["k"])
    rows = {r["id"]: r for r in ask(client, "overzicht", medewerkers=data["e"]).json()["regels"]}
    planned, clocked, own = (rows[data["r"][i]] for i in (0, 1, 4))
    assert planned["gepland"] == 3 and planned["afwijkingen"] == ["1,10 uur meer dan gepland"]
    assert clocked["geklokt"] == 3.5 and clocked["methode"] == "Geklokt met QR-code" and "3,50 uur, geregistreerd is 3,20" in clocked["afwijkingen"][0]
    assert own["afwijkingen"] == [] and own["methode"] == "Ingevuld door de medewerker"
    # Goedkeuren van de keuze raakt alleen die regels, en slaat signalen en afwijkingen over
    before = {i: db.get(TimeEntry, i).hours for i in data["r"]}
    n = client.post("/api/klok/uren/goedkeuren", params=SPAN, json={**SPAN, "medewerkers": data["e"][2:]}).json()["goedgekeurd"]
    db.expire_all()
    assert n == 1 and db.get(TimeEntry, data["r"][3]).status == "ingediend" and db.get(TimeEntry, data["r"][4]).status == "ingediend"
    assert before == {i: db.get(TimeEntry, i).hours for i in data["r"]}
    db.get(TimeEntry, data["r"][7]).status = "ingediend"
    db.commit()
    # Aanpassen door kantoor is zichtbaar als gecorrigeerde uren
    assert client.post(f"/api/klok/uren/{data['r'][3]}/aanpassen", json={"uren": 1.5, "reden": "Eerder weg"}).status_code == 200
    t = ask(client, "totalen", medewerkers=data["e"][:1]).json()
    assert t["gecorrigeerd"] == 1.5 and t["geklokt"] == 3.5 and t["gepland"] == 3
    client.post(f"/api/klok/uren/{data['r'][3]}/aanpassen", json={"uren": 1.7, "reden": "Toch niet"})


def test_boven_contract_en_weekend(data, db):
    rows = [r for r in clock.hours(db, date(2025, 12, 1), date(2026, 1, 31)) if r["employee_id"] == data["e"][0]]
    cols = ["medewerker", "uren", "boven_contract", "zaterdag", "zondag"]
    assert hours_report.summary(rows, cols, {data["e"][0]: 6}, True) == [[f"Jan Export (nr. {data['e'][0]})", 9.65, 3.65, 2.35, 0]]
    split = hours_report.summary(rows, [*cols, "klant"], {data["e"][0]: 6}, True)
    assert round(sum(x[2] for x in split), 2) == 3.65


def test_perioden():
    rows = [{"datum": x} for x in ("2025-12-29", "2026-01-01", "2026-12-31", "2027-01-04")]
    assert [n for n, *_ in hours_report.periods(rows, "week")] == ["Week 1 (2026)", "Week 53 (2026)", "Week 1 (2027)"]
    assert [n for n, *_ in hours_report.periods(rows, "maand")] == ["December 2025", "Januari 2026", "December 2026", "Januari 2027"]


def test_rechten(client, data, db):
    """De server controleert de rechten; een verborgen knop is niet genoeg."""
    want = {"planner": (200, 403), "hr": (200, 403), "administratie": (200, 200), "kantoor": (403, 403), "boekhouder": (403, 403), "medewerker": (403, 403)}
    try:
        for role, (view, export) in want.items():
            db.add(User(name=role, email=f"exp-{role}@example.nl", role=role, password_hash=hash_password("Test-Wachtwoord-9"), must_change_password=False,
                        employee_id=data["e"][0] if role == "medewerker" else None))
            db.commit()
            c = login(client, f"exp-{role}@example.nl", "Test-Wachtwoord-9")
            for path in ("overzicht", "totalen"):
                assert ask(c, path).status_code == view, (role, path)
            assert ask(c, "export", medewerkers=data["e"], soort="pdf").status_code == export, role
            assert c.get("/api/klok/export", params={**SPAN, "soort": "xlsx"}).status_code == export, role
            assert c.post("/api/klok/uren/goedkeuren", params=SPAN, json={**SPAN, "medewerkers": [10**6]}).status_code == export, role
        assert db.query(ActivityLog).filter_by(actor="exp-administratie@example.nl", action="uren_geexporteerd").count() == 2
    finally:
        db.rollback()
        db.query(User).filter(User.email.like("exp-%@example.nl")).delete()
        db.commit()
