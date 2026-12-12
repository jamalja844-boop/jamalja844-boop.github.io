"""Testopstelling: echte PostgreSQL-testdatabase (of SQLite via TEST_DATABASE_URL), synchrone orchestrator."""
import os
import tempfile

from cryptography.fernet import Fernet

os.environ.update({
    "DATABASE_URL": os.environ.get("TEST_DATABASE_URL",
                                   "postgresql+psycopg://studio:studio@localhost:5432/studio_test"),
    "JWT_SECRET": "test-secret-" + "x" * 40,
    "ENCRYPTION_KEY": Fernet.generate_key().decode(),
    "MEDIA_DIR": tempfile.mkdtemp(prefix="studio-test-media-"),
    "REDIS_URL": "redis://localhost:1/0",  # bewust onbereikbaar: in-memory fallback testen
    "RUN_JOBS_INLINE": "true",
    "RETRY_BASE_DELAY_SECONDS": "0",
    "MONTHLY_BUDGET_USD": "10",
    "ADMIN_EMAIL": "", "ADMIN_PASSWORD": "",
})
for k in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "ELEVENLABS_API_KEY", "OLLAMA_BASE_URL",
          "YOUTUBE_API_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"):
    os.environ.pop(k, None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import models  # noqa: E402,F401
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.models import User  # noqa: E402
from app.security import hash_password  # noqa: E402

PASSWORD = "Sterk-Wachtwoord-1"


@pytest.fixture(autouse=True)
def clean_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    from app.api import auth
    auth._memory_attempts.clear()
    yield


@pytest.fixture
def sync_queue(monkeypatch):
    """Voer runs direct (synchroon) uit in plaats van via Redis/threads."""
    from app.api import admin, projects
    from app.orchestrator.engine import run_pipeline
    calls = []

    def fake_enqueue(run_id):
        calls.append(run_id)
        return run_pipeline(run_id)
    monkeypatch.setattr(projects, "enqueue_run", fake_enqueue)
    monkeypatch.setattr(admin, "enqueue_run", fake_enqueue)
    return calls


def make_user(email="admin@example.com", role="admin"):
    with SessionLocal() as db:
        u = User(email=email, password_hash=hash_password(PASSWORD), role=role)
        db.add(u)
        db.commit()
        return u.id


@pytest.fixture
def client():
    from app.main import app
    with TestClient(app) as c:
        yield c


def login(client, email="admin@example.com", role="admin"):
    make_user(email, role)
    r = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return client
