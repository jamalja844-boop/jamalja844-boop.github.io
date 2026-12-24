"""Test het hulpprogramma met een echt Windows-programma (Kladblok) via Wine of op Windows.
Uitvoeren: python -m pytest test_agent.py   (Linux: wine, xvfb, x11vnc en openbox nodig)"""
import io
import os
import platform
import shutil
import socket
import subprocess
import sys
import time
import zipfile
from pathlib import Path

import httpx
import pytest
from websockets.sync.client import connect

WINDOWS = platform.system() == "Windows"
pytestmark = pytest.mark.skipif(not WINDOWS and not shutil.which("wine"), reason="Wine ontbreekt")


class Agent:
    def __init__(self, data: Path):
        self.data = data
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        self.env = {**os.environ, "WINAPPS_DATA": str(data), "WINAPPS_DISPLAY": ":78", **({} if WINDOWS else {"WINAPPS_VNC_PORT": "5978"}), "WINAPPS_BACKUPS_BEWAREN": "2"}
        self.start()

    def start(self):
        self.p = subprocess.Popen([sys.executable, str(Path(__file__).with_name("agent.py")), "--port", str(self.port)], env=self.env)
        for _ in range(100):
            try:
                httpx.get(f"http://127.0.0.1:{self.port}/status")
                break
            except httpx.HTTPError:
                time.sleep(0.2)
        self.token = (self.data / "token.txt").read_text()
        self.c = httpx.Client(base_url=f"http://127.0.0.1:{self.port}", headers={"X-Agent-Token": self.token}, timeout=90)

    def stop(self):
        self.p.terminate()
        self.p.wait(15)


def wait(fn, sec=60):
    end = time.time() + sec
    while time.time() < end:
        if v := fn():
            return v
        time.sleep(0.5)
    raise AssertionError("Duurt te lang")


@pytest.fixture(scope="module")
def agent(tmp_path_factory):
    a = Agent(tmp_path_factory.mktemp("winapps"))
    if not WINDOWS:
        wait(lambda: (a.data / "wine/system.reg").exists() and (a.data / "wine/user.reg").exists())
    yield a
    for p in a.c.get("/status").json()["programmas"]:
        a.c.post(f"/programs/{p['id']}/stop")
    a.stop()
    if not WINDOWS:
        subprocess.run(["wineserver", "-k"], env={"PATH": os.environ["PATH"], "HOME": str(Path.home()), "WINEPREFIX": str(a.data / "wine")})


@pytest.fixture(scope="module")
def exe(agent):
    return r"C:\Windows\System32\notepad.exe" if WINDOWS else str(agent.data / "wine/drive_c/windows/system32/notepad.exe")


def test_sleutel_verplicht(agent):
    for h in ({}, {"X-Agent-Token": "fout"}):
        for m, u in (("GET", "/status"), ("GET", "/files"), ("POST", "/install"), ("GET", "/screen-info"), ("PUT", "/files/x.exe")):
            assert httpx.request(m, f"http://127.0.0.1:{agent.port}{u}", headers=h).status_code == 401
    with pytest.raises(Exception):
        connect(f"ws://127.0.0.1:{agent.port}/screen")
    r = subprocess.run([sys.executable, str(Path(__file__).with_name("agent.py")), "--host", "0.0.0.0"], env=agent.env, capture_output=True, text=True, timeout=20)
    assert r.returncode != 0 and "niet toegestaan" in r.stderr


def test_bestanden(agent):
    c = agent.c
    assert c.put("/files/lijst.txt", content=b"abc").json()["grootte"] == 3
    assert c.put("/files/lijst.txt", content=b"anders").status_code == 409           # nooit overschrijven
    assert c.get("/files/lijst.txt").content == b"abc"
    for bad in ("..%2Ftoken.txt", "..", ".verborgen", "a%5Cb.txt", "%2Fetc%2Fpasswd"):
        assert c.put(f"/files/{bad}", content=b"x").status_code in (400, 404, 405)
        assert c.get(f"/files/{bad}").status_code in (400, 404, 405)
    assert c.post("/install", json={"naam": "lijst.txt"}).status_code == 400          # alleen exe en msi
    assert c.post("/programs", json={"naam": "x", "pad": "/bin/sh"}).status_code == 400
    assert c.delete("/files/lijst.txt").status_code == 200 and c.get("/files").json() == []


def test_starten_stoppen_herstarten_en_autostart(agent, exe, tmp_path):
    c = agent.c
    gegevens = tmp_path / "gegevens"
    gegevens.mkdir()
    (gegevens / "belangrijk.txt").write_text("bewaren")
    p = c.post("/programs", json={"naam": "Kladblok", "pad": exe, "autostart": True, "datamappen": [str(gegevens)]}).json()
    assert c.post("/programs", json={"naam": "Nog eens", "pad": exe}).status_code == 409
    actief = lambda: next(x for x in agent.c.get("/status").json()["programmas"] if x["id"] == p["id"])
    assert not actief()["actief"]
    assert c.post(f"/programs/{p['id']}/start").json()["actief"] and actief()["geheugen"] > 0
    assert c.post(f"/programs/{p['id']}/restart").json()["actief"]
    assert not c.post(f"/programs/{p['id']}/stop").json()["actief"] and not actief()["actief"]
    agent.stop()                                                                       # zoals na een herstart van de VPS
    agent.start()
    wait(lambda: actief()["actief"])
    b = agent.c.post("/backups").json()
    z = zipfile.ZipFile(io.BytesIO(agent.c.get(f"/backups/{b['naam']}").content))
    naam = next(n for n in z.namelist() if n.endswith("belangrijk.txt"))
    assert z.read(naam) == b"bewaren" and "programmas.json" in z.namelist()
    (gegevens / "belangrijk.txt").write_text("nieuwer")
    m = agent.c.post(f"/backups/{b['naam']}/restore").json()["map"]
    assert (Path(m) / naam).read_text() == "bewaren" and (gegevens / "belangrijk.txt").read_text() == "nieuwer"
    for _ in range(2):
        time.sleep(1.1)
        agent.c.post("/backups")
    assert len(agent.c.get("/backups").json()) == 2                                    # oudste opgeruimd


def test_scherm(agent):
    r = agent.c.get("/screen-info")
    if r.status_code == 503:
        pytest.skip("Geen VNC-server op deze machine")
    assert len(r.json()["wachtwoord"]) == 8
    with connect(f"ws://127.0.0.1:{agent.port}/screen", additional_headers={"X-Agent-Token": agent.token}) as ws:
        assert ws.recv(timeout=10).startswith(b"RFB 003.")
