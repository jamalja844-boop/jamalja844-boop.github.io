"""Testomgeving: aparte testdatabase (clean_ritten_test), tijdelijke datamap, geen planner, alleen fictieve gegevens.
Er worden geen echte locaties geregistreerd: GPS-punten zijn verzonnen coördinaten; foto's worden gegenereerd."""
import io
import os
import tempfile

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://clean_ritten:clean_ritten@localhost:5432/clean_ritten_test")
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="rittentest-")
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["ADMIN_PASSWORD"] = "Eigenaar-Test-123"
os.environ["ADMIN_EMAIL"] = "eigenaar@test.local"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

from app import models  # noqa: E402,F401
from app.core.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402

FONT = next((f for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "C:/Windows/Fonts/arialbd.ttf")
             if os.path.exists(f)), None)


def make_image(lines, dark=True, size=(900, 500), seed=0) -> bytes:
    """Gegenereerde testfoto (geen echte foto's). seed maakt de foto uniek (andere hash)."""
    im = Image.new("RGB", size, (10, 10, 20) if dark else (245, 245, 240))
    d = ImageDraw.Draw(im)
    y = 30
    for txt, fs in lines:
        font = ImageFont.truetype(FONT, fs) if FONT else ImageFont.load_default()
        d.text((40, y), txt, font=font, fill=(240, 240, 255) if dark else (20, 20, 20))
        y += fs + 30
    im.putpixel((size[0] - 1, size[1] - 1), (seed % 255, seed // 255 % 255, 7))
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


def dashboard_photo(km: int, trip: str = "12.3", speed: int = 0, rng: int = 0, seed: int = 0) -> bytes:
    lines = [(f"{speed} km/h", 70)] if speed else []
    lines += [(f"TRIP A {trip} km", 50), (f"ODO {km} km", 50)]
    if rng:
        lines.append((f"RANGE {rng} km", 40))
    return make_image(lines, seed=seed or km)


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
def make_driver(client, owner):
    def _make(name=None, own_car=False, personnel=""):
        _n[0] += 1
        n = _n[0]
        r = client.post("/api/drivers", headers=owner, json={"name": name or f"Fictieve Chauffeur {n}", "reimburse_own_car": own_car,
                                                              "personnel_number": personnel})
        assert r.status_code == 200, r.text
        d = r.json()
        email = f"chauffeur{n}@test.local"
        r = client.post("/api/admin/users", headers=owner, json={"email": email, "name": d["name"], "role": "chauffeur",
                                                                 "password": "Chauffeur-Test-1", "person_id": d["id"]})
        assert r.status_code == 200, r.text
        return d, H(login(client, email, "Chauffeur-Test-1")["token"])
    return _make


_p = [0]


@pytest.fixture
def make_vehicle(client, owner):
    def _make(start_km=10000, ownership="eigendom", **kw):
        _p[0] += 1
        plate = f"T{_p[0]:02d}XZB"[:6] if _p[0] < 100 else f"{_p[0]:03d}XZB"[:6]
        r = client.post("/api/vehicles", headers=owner, json={"plate": plate, "brand": "Testmerk", "model": "Proef",
                                                              "start_km": start_km, "ownership": ownership,
                                                              "available_from": "2024-01-01", **kw})
        assert r.status_code == 200, r.text
        return r.json()
    return _make
