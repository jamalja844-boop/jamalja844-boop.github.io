import pytest
from fastapi import HTTPException

from app.security import decrypt, encrypt, hash_password, validate_password_strength, verify_password
from tests.conftest import PASSWORD, login, make_user


def test_password_hashing():
    h = hash_password("Geheim-123x")
    assert h.startswith("$argon2id$")
    assert verify_password("Geheim-123x", h)
    assert not verify_password("fout", h)
    assert not verify_password("x", "geen-hash")


def test_password_strength():
    with pytest.raises(HTTPException):
        validate_password_strength("kort")
    with pytest.raises(HTTPException):
        validate_password_strength("alleenkleineletters1")
    validate_password_strength("Voldoende-Sterk1")


def test_encryption_roundtrip():
    enc = encrypt("sk-geheim")
    assert "sk-geheim" not in enc
    assert decrypt(enc) == "sk-geheim"


def test_login_logout_and_me(client):
    login(client)
    me = client.get("/api/auth/me").json()
    assert me["role"] == "admin" and "password_hash" not in me
    client.post("/api/auth/logout")
    client.cookies.clear()
    assert client.get("/api/auth/me").status_code == 401


def test_wrong_password_and_rate_limit(client):
    make_user()
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": "admin@example.com", "password": "fout"}).status_code == 401
    r = client.post("/api/auth/login", json={"email": "admin@example.com", "password": PASSWORD})
    assert r.status_code == 429


def test_roles_enforced(client):
    login(client, "viewer@example.com", "viewer")
    assert client.get("/api/channels").status_code == 200
    assert client.post("/api/channels", json={"name": "x"}).status_code == 403
    assert client.get("/api/users").status_code == 403
    assert client.put("/api/providers/credentials", json={"name": "openai_api_key", "value": "x"}).status_code == 403


def test_csrf_origin_blocked(client):
    login(client)
    r = client.post("/api/channels", json={"name": "x"}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    r = client.post("/api/channels", json={"name": "x"}, headers={"Origin": "http://localhost:3000"})
    assert r.status_code == 201


def test_security_headers(client):
    r = client.get("/api/health")
    assert r.headers["X-Frame-Options"] == "DENY"
    assert r.headers["X-Content-Type-Options"] == "nosniff"


def test_admin_user_management_and_audit(client):
    login(client)
    r = client.post("/api/users", json={"email": "ed@example.com", "password": "Editor-Pass1", "role": "editor"})
    assert r.status_code == 201
    assert client.post("/api/users", json={"email": "ed@example.com", "password": "Editor-Pass1"}).status_code == 409
    me = client.get("/api/auth/me").json()
    assert client.patch(f"/api/users/{me['id']}", json={"role": "viewer"}).status_code == 400
    actions = [a["action"] for a in client.get("/api/audit").json()]
    assert "user_created" in actions and "login" in actions


def test_credentials_encrypted_and_never_returned(client):
    login(client)
    r = client.put("/api/providers/credentials", json={"name": "openai_api_key", "value": "sk-test-123"})
    assert r.json()["source"] == "dashboard"
    from app.db import SessionLocal
    from app.models import ProviderCredential
    with SessionLocal() as db:
        row = db.query(ProviderCredential).first()
        assert "sk-test-123" not in row.secret_enc
    body = client.get("/api/providers").text
    assert "sk-test-123" not in body
    openai = next(p for p in client.get("/api/providers").json() if p["name"] == "openai")
    assert openai["configured"] is True
    assert client.put("/api/providers/credentials", json={"name": "evil", "value": "x"}).status_code == 400
