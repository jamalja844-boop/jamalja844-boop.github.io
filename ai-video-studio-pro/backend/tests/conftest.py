import os
import tempfile

os.environ.setdefault("AVS_DATABASE_URL", "postgresql+psycopg://avs:avs@localhost:5432/avs_test")
os.environ["AVS_DATA_DIR"] = tempfile.mkdtemp(prefix="avs-test-")
os.environ["AVS_SECRET_KEY"] = "test-secret-key-0123456789abcdef"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app import bootstrap  # noqa: E402
from app.db import get_engine, session_factory  # noqa: E402

TABLES = ["job_logs", "jobs", "scenes", "projects", "ai_models", "providers", "gpu_targets", "mcp_servers",
          "api_tokens", "licenses", "audit_logs", "settings", "secrets", "users"]


@pytest.fixture(scope="session", autouse=True)
def _migrate():
    bootstrap.migrate()
    yield


@pytest.fixture(autouse=True)
def _clean():
    with get_engine().begin() as c:
        c.execute(text("TRUNCATE " + ", ".join(TABLES) + " CASCADE"))
    bootstrap._initialized = False
    with session_factory()() as db:
        bootstrap.ensure_builtin_providers(db)
    yield


@pytest.fixture
def db():
    with session_factory()() as s:
        yield s


@pytest.fixture
def client():
    from app.main import api

    with TestClient(api) as c:
        yield c


@pytest.fixture
def admin(client):
    r = client.post("/api/auth/setup", json={"email": "admin@example.com", "password": "Sterk-Wachtwoord1"})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    client.headers["Authorization"] = f"Bearer {token}"
    return r.json()["user"]


def run_jobs(max_jobs: int = 10):
    """Run queued jobs synchronously (what the worker process does)."""
    import asyncio

    from app.worker import run_one

    n = 0
    while n < max_jobs and asyncio.run(run_one("test-worker")):
        n += 1
    return n
