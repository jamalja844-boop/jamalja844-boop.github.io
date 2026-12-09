def test_setup_login_and_lockout(client):
    assert client.get("/api/auth/status").json()["needs_setup"] is True
    weak = client.post("/api/auth/setup", json={"email": "a@example.com", "password": "short"})
    assert weak.status_code == 400
    r = client.post("/api/auth/setup", json={"email": "a@example.com", "password": "Sterk-Wachtwoord1"})
    assert r.status_code == 200 and r.json()["user"]["role"] == "admin"
    assert client.post("/api/auth/setup", json={"email": "b@example.com", "password": "Sterk-Wachtwoord1"}).status_code == 409
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "Sterk-Wachtwoord1"}).status_code == 200
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "fout"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "Sterk-Wachtwoord1"}).status_code == 429


def test_requires_auth(client):
    assert client.get("/api/projects").status_code == 401
    assert client.get("/api/projects", headers={"Authorization": "Bearer nonsense"}).status_code == 401


def test_api_tokens_and_roles(client, admin):
    r = client.post("/api/auth/tokens", json={"name": "ci"})
    raw = r.json()["token"]
    assert raw.startswith("avs_")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {raw}"}).json()["email"] == "admin@example.com"
    # viewer cannot create projects or reach admin endpoints
    client.post("/api/admin/users", json={"email": "v@example.com", "password": "Sterk-Wachtwoord1", "role": "viewer"})
    tok = client.post("/api/auth/login", json={"email": "v@example.com", "password": "Sterk-Wachtwoord1"}).json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}
    assert client.get("/api/admin/users", headers=h).status_code == 403
    assert client.post("/api/projects", json={"topic": "x"}, headers=h).status_code == 403
    client.delete(f"/api/auth/tokens/{r.json()['id']}")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {raw}"}).status_code == 401


def test_secrets_are_encrypted(client, admin, db):
    from app.models import Secret

    client.post("/api/admin/secrets", json={"name": "replicate", "value": "r8_supersecretvalue1234"})
    listed = client.get("/api/admin/secrets").json()
    assert listed[0]["last4"] == "1234" and "value" not in listed[0]
    row = db.query(Secret).filter_by(name="replicate").one()
    assert "supersecret" not in row.ciphertext
