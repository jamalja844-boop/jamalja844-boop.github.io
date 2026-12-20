"""Tests draaien tegen een aparte database (TEST_DATABASE_URL, standaard PostgreSQL cleanoffice_test)
met fictieve gegevens. Er worden nooit externe acties uitgevoerd (DRY_RUN)."""
import os
import shutil
import tempfile

os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://cleanoffice:cleanoffice@localhost:5432/cleanoffice_test")
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="cleanoffice-test-")
os.environ["ADMIN_PASSWORD"] = "Test-Wachtwoord-123"
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["DRY_RUN"] = "true"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, engine  # noqa: E402


@pytest.fixture(scope="session")
def client():
    Base.metadata.drop_all(engine)
    from app.main import app
    with TestClient(app) as c:
        r = c.post("/api/auth/login", data={"username": "directeur@cleanschoonmaakbedrijf.nl", "password": "Test-Wachtwoord-123"})
        assert r.status_code == 200, r.text
        c.headers["Authorization"] = "Bearer " + r.json()["access_token"]
        yield c
    shutil.rmtree(os.environ["DATA_DIR"], ignore_errors=True)


@pytest.fixture()
def db():
    from app.db import SessionLocal
    s = SessionLocal()
    yield s
    s.close()
