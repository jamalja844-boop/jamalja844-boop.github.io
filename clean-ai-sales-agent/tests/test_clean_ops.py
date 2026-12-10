"""sellbird_clean: Excel, back-ups, the daily report, erasure and its dashboard routes."""

import asyncio
import io
import zipfile

import openpyxl
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from sellbird.models.prospect import Prospect
from sellbird.state import StateManager
from sellbird.workspace_home import Home, use_home
from sellbird_clean import ops, plugin


def _run(coro):
    return asyncio.run(coro)


@pytest.fixture
def home(tmp_path):
    h = Home.for_root(tmp_path)
    h.data_dir.mkdir()
    state = StateManager(db_path=str(h.db_path))
    _run(state.init_db())
    with use_home(h):
        yield h


def _state(home):
    return StateManager(db_path=str(home.db_path))


def _xlsx(rows):
    wb = openpyxl.Workbook()
    for r in rows:
        wb.active.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_excel_round_trip_and_formula_guard():
    text = ops.xlsx_to_csv_text(_xlsx([["E-mailadres", "Voornaam"], ["a@kantoor.example", "Anna"]]))
    assert "a@kantoor.example" in text and "Anna" in text
    data = ops.csv_text_to_xlsx("email,naam\nb@kantoor.example,=HYPERLINK(1)\n")
    ws = openpyxl.load_workbook(io.BytesIO(data)).active
    assert ws["A1"].value == "email"
    assert not str(ws["B2"].value).startswith("=")


def test_dutch_headers_are_read():
    from sellbird.importer import read_rows
    people, problems = read_rows(ops.xlsx_to_csv_text(_xlsx([
        ["E-mailadres", "Voornaam", "Achternaam", "Bedrijfsnaam", "Functie", "Telefoon"],
        ["a@kantoor.example", "Anna", "Jansen", "Kantoor B.V.", "Officemanager", "030-0000000"],
        ["geen-adres", "X", "", "", "", ""]])))
    assert people[0]["company"] == "Kantoor B.V." and people[0]["title"] == "Officemanager"
    assert people[0]["last_name"] == "Jansen" and len(problems) == 1


def test_backup_and_restore(home):
    (home.root / "sellbird.local.yaml").write_text("a: 1\n")
    (home.root / ".env").write_text("SECRET=x\n")
    z = ops.backup(home.root, home.db_path)
    names = zipfile.ZipFile(z).namelist()
    assert "data/sellbird.db" in names and "sellbird.local.yaml" in names and ".env" not in names
    (home.root / "sellbird.local.yaml").write_text("a: 2\n")
    restored = ops.restore(z, home.root, home.db_path)
    assert "sellbird.local.yaml" in restored
    assert (home.root / "sellbird.local.yaml").read_text() == "a: 1\n"


def test_restore_refuses_a_foreign_zip(home, tmp_path):
    bad = tmp_path / "x.zip"
    with zipfile.ZipFile(bad, "w") as z:
        z.writestr("../evil.yaml", "x")
    with pytest.raises(ValueError):
        ops.restore(bad, home.root, home.db_path)


def test_backups_are_pruned(home):
    dest = home.data_dir / "backups"
    dest.mkdir()
    for i in range(5):
        (dest / f"clean-sales-backup-2000-01-0{i + 1}_000000.zip").write_bytes(b"")
    ops.backup(home.root, home.db_path, keep=3)
    assert len(list(dest.glob("clean-sales-backup-*.zip"))) == 3


def test_report_counts_and_quote_requests(home):
    state = _state(home)
    _run(state.add_prospect(Prospect(first_name="Anna", email="a@kantoor.example", company="Kantoor B.V.")))
    _run(state.log_action("quote_request", "handler", {"email": "a@kantoor.example",
                                                         "company": "Kantoor B.V.", "text": "Offerte graag"}))
    report = _run(ops.daily_report(str(home.db_path)))
    md = ops.report_markdown(report)
    assert "Kantoor B.V." in md
    assert _run(ops.quote_requests(str(home.db_path)))[0]["company"] == "Kantoor B.V."
    path = ops.write_report(report, home.data_dir)
    assert path.exists() and path.name.startswith("dagrapport-")


def test_forget_person_erases_everything(home):
    state = _state(home)
    pid = _run(state.add_prospect(Prospect(first_name="Anna", email="a@kantoor.example")))
    _run(state.log_action("quote_request", "handler", {"email": "a@kantoor.example", "text": "x"}))
    assert _run(ops.forget_person(state, "A@Kantoor.example")) == 1
    assert _run(state.get_prospect_by_email("a@kantoor.example")) is None
    assert _run(ops.quote_requests(str(home.db_path))) == []
    assert "a@kantoor.example" in _run(state.suppressed_among(["a@kantoor.example"]))
    assert pid


def test_cleanup_removes_only_uncontacted_invalid(home):
    state = _state(home)
    _run(state.add_prospect(Prospect(email="weg@kantoor.example", email_status="invalid")))
    _run(state.add_prospect(Prospect(email="blijft@kantoor.example", email_status="verified")))
    assert _run(ops.cleanup_invalid(str(home.db_path), dry_run=True)) == 1
    assert _run(ops.cleanup_invalid(str(home.db_path))) == 1
    assert _run(state.get_prospect_by_email("blijft@kantoor.example")) is not None


def test_daily_tasks_run_once_a_day(home):
    state = _state(home)
    first = _run(ops.daily_tasks(state, home.root, home.data_dir))
    assert first and _run(ops.daily_tasks(state, home.root, home.data_dir)) == {}


@pytest.fixture
def client(home):
    app = FastAPI()
    app.include_router(plugin.router)
    return TestClient(app)


def test_routes(client, home):
    data = _xlsx([["E-mailadres", "Voornaam", "Bedrijf"], ["a@kantoor.example", "Anna", "Kantoor B.V."]])
    r = client.post("/api/clean/import?filename=lijst.xlsx&check=false", content=data)
    assert r.status_code == 200 and r.json()["added"] == 1
    r = client.get("/api/clean/export/prospects.xlsx?all=true")
    ws = openpyxl.load_workbook(io.BytesIO(r.content)).active
    assert ws["A2"].value == "a@kantoor.example" and ws["D2"].value == "Kantoor B.V."
    assert client.get("/api/clean/rapport").json()["cijfers"]["contacten_gevonden"] >= 1
    assert client.post("/api/clean/import", content=b"").status_code == 400
    assert client.post("/api/clean/backup").json()["success"]
    assert len(client.get("/api/clean/backups").json()) == 1
    pid = _run(_state(home).get_prospect_by_email("a@kantoor.example")).id
    assert "Anna" in client.get(f"/api/clean/briefing/{pid}").text
    assert client.post(f"/api/clean/grondslag/{pid}", json={"basis": "onzin"}).status_code == 400
    assert client.post(f"/api/clean/grondslag/{pid}", json={"basis": "rechtspersoon"}).json()["success"]
    assert client.post("/api/clean/vergeet", json={"email": "a@kantoor.example"}).json()["success"]
