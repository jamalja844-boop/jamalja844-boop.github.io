"""Testomgeving: aparte testdatabase (clean_tijd_test), tijdelijke datamap, geen planner, alleen fictieve gegevens."""
import os
import tempfile

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://clean_tijd:clean_tijd@localhost:5432/clean_tijd_test")
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="tijdtest-")
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["ADMIN_PASSWORD"] = "Eigenaar-Test-123"
os.environ["ADMIN_EMAIL"] = "eigenaar@test.local"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import models  # noqa: E402,F401
from app.core.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:
        yield c
    engine.dispose()


def login(client, email, password, **kw):
    r = client.post("/api/auth/login", json={"email": email, "password": password, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def H(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def owner(client):
    return H(login(client, "eigenaar@test.local", "Eigenaar-Test-123")["token"])


_n = [0]


@pytest.fixture
def make_employee(client, owner):
    """Maakt een fictieve medewerker met gebruikersaccount en geeft (employee, headers) terug."""
    def _make(name=None, wage=15.0, contract=0, travel_km=0.0, role="medewerker"):
        _n[0] += 1
        n = _n[0]
        name = name or f"Test Medewerker {n}"
        r = client.post("/api/employees", headers=owner, json={"personnel_number": f"T{n:04d}", "name": name,
                        "hourly_wage": wage, "contract_hours_week": contract, "travel_km_single": travel_km,
                        "travel_allowance": travel_km > 0})
        assert r.status_code == 200, r.text
        emp = r.json()
        email = f"mw{n}@test.local"
        r = client.post("/api/admin/users", headers=owner, json={"email": email, "name": name, "role": role,
                        "password": "Medewerker-Test-1", "person_id": emp["id"]})
        assert r.status_code == 200, r.text
        tok = login(client, email, "Medewerker-Test-1")["token"]
        return emp, H(tok), email
    return _make


@pytest.fixture
def location(client, owner):
    def _make(name="Kantoor Testlaan", lat=52.09, lon=5.23, checklist=None):
        c = client.post("/api/customers", headers=owner, json={"name": f"Testklant {name}"}).json()
        loc = client.post("/api/locations", headers=owner, json={"customer_id": c["id"], "name": name, "address": "Testlaan 1",
                          "city": "Teststad", "lat": lat, "lon": lon, "checklist": checklist or []}).json()
        from app.core.db import SessionLocal
        from app.models import Location
        with SessionLocal() as db:
            loc["qr_token"] = db.get(Location, loc["id"]).qr_token
        return loc
    return _make
