"""Beheert Windows-programma's (EXE/MSI) op de VPS voor het dashboard van Clean Business Pro.

Draait rechtstreeks op Windows Server, of op Linux met Wine. Luistert standaard alleen op 127.0.0.1 en accepteert alleen
verzoeken met de geheime sleutel uit het bestand token.txt. Het scherm loopt via een lokale VNC-server die nooit open op internet staat."""
import argparse
import asyncio
import contextlib
import hashlib
import json
import os
import platform
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import threading
import time
import zipfile
from datetime import datetime
from pathlib import Path, PureWindowsPath

import psutil
import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException, Request, WebSocket
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

WINDOWS = platform.system() == "Windows"
DATA = Path(os.environ.get("WINAPPS_DATA") or (r"C:\CleanWinApps" if WINDOWS else Path.home() / "winapps"))
FILES, BACKUPS, STATE = DATA / "bestanden", DATA / "backups", DATA / "programmas.json"
PREFIX = Path(os.environ.get("WINEPREFIX") or DATA / "wine")
DISPLAY = os.environ.get("WINAPPS_DISPLAY", ":77")
VNC_PORT = int(os.environ.get("WINAPPS_VNC_PORT", "5900" if WINDOWS else "5977"))
SIZE = os.environ.get("WINAPPS_SCHERM", "1440x900")
KEEP = int(os.environ.get("WINAPPS_BACKUPS_BEWAREN", "14"))
MAX_FILE = 4 * 1024 ** 3
_state_lock, _backup_lock = threading.RLock(), threading.Lock()
_children: list[subprocess.Popen] = []


# ------------------------------------------------------------------ opslag
def secret_file(name: str, make) -> str:
    f = DATA / name
    if not f.exists():
        f.touch(mode=0o600)
        f.write_text(make())
    return f.read_text().strip()


def load() -> dict:
    with _state_lock:
        return json.loads(STATE.read_text("utf-8")) if STATE.exists() else {"programmas": [], "backup_uur": 3, "laatste_backup": None}


def save(state: dict) -> None:
    with _state_lock:
        tmp = STATE.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, ensure_ascii=False, indent=1), "utf-8")
        tmp.replace(STATE)


def event(msg: str) -> None:
    with (DATA / "logboek.txt").open("a", encoding="utf-8") as f:
        f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S}  {msg}\n")


def safe(root: Path, name: str) -> Path:
    """Alleen paden binnen de eigen map; geen .. of koppelingen naar buiten."""
    p = (root / name).resolve()
    if p == root.resolve() or root.resolve() not in p.parents:
        raise HTTPException(400, "Ongeldige bestandsnaam")
    return p


# ------------------------------------------------------------------ programma's starten en stoppen
def env() -> dict:
    if WINDOWS:
        return dict(os.environ)
    # Kale omgeving: programma's zien geen geheimen van de server, en Wine loopt vast op een grote omgeving
    return {"HOME": str(Path.home()), "PATH": os.environ.get("PATH", "/usr/bin:/bin"), "LANG": "C.UTF-8", "DISPLAY": DISPLAY,
            "WINEPREFIX": str(PREFIX), "WINEDEBUG": "-all", "WINEDLLOVERRIDES": "winemenubuilder.exe=d"}


def launch(path: Path, args: str = "") -> subprocess.Popen:
    if path.suffix.lower() not in (".exe", ".msi"):
        raise HTTPException(400, "Alleen .exe- en .msi-bestanden kunnen worden gestart")
    if not path.is_file():
        raise HTTPException(404, "Het programma staat niet meer op deze plek")
    extra = args if WINDOWS else shlex.split(args.replace("\\", "\\\\"))
    if WINDOWS:  # Windows verwacht één opdrachtregel; geen shell, dus geen verborgen opdrachten
        base = f'msiexec /i "{path}"' if path.suffix.lower() == ".msi" else f'"{path}"'
        cmd, opts = f"{base} {extra}".strip(), {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
    else:
        cmd, opts = (["wine", "msiexec", "/i", str(path)] if path.suffix.lower() == ".msi" else ["wine", str(path)]) + extra, {"start_new_session": True}
    try:
        p = subprocess.Popen(cmd, cwd=path.parent, env=env(), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **opts)
    except OSError as e:
        raise HTTPException(400, f"Starten lukt niet: {e.strerror or e}")
    _children.append(p)
    return p


def reap() -> None:
    _children[:] = [p for p in _children if p.poll() is None]


def names(path: Path) -> set[str]:
    """Hoe dit programma in de proceslijst staat (op Windows het pad; Wine toont het Linux- of het Windows-pad)."""
    if WINDOWS:
        return {os.path.normcase(str(path))}
    out = {str(path).lower(), ("Z:" + str(path).replace("/", "\\")).lower()}
    with contextlib.suppress(ValueError):
        out.add(("C:\\" + str(path.relative_to(PREFIX / "drive_c")).replace("/", "\\")).lower())
    return out


def running() -> list[tuple[str, psutil.Process]]:
    out = []
    for p in psutil.process_iter(["exe", "cmdline"]):
        exe = p.info["exe"] if WINDOWS else (p.info["cmdline"] or [""])[0]
        if exe:
            out.append((os.path.normcase(exe) if WINDOWS else exe.lower(), p))
    return out


def processes(path: Path, table=None) -> list[psutil.Process]:
    want, found = names(path), {}
    for exe, p in table if table is not None else running():
        if exe in want:
            with contextlib.suppress(psutil.Error):
                for q in [p, *p.children(recursive=True)]:
                    found[q.pid] = q
    return list(found.values())


def start(prog: dict) -> None:
    if processes(Path(prog["pad"])):
        return
    launch(Path(prog["pad"]), prog.get("argumenten", ""))
    event(f"{prog['naam']} gestart")


def stop(prog: dict) -> None:
    """Eerst netjes sluiten (zodat het programma kan opslaan), na 10 seconden afdwingen."""
    ps = processes(Path(prog["pad"]))
    for p in ps:
        if WINDOWS:
            subprocess.run(["taskkill", "/PID", str(p.pid)], capture_output=True)
        else:
            with contextlib.suppress(psutil.Error):
                p.terminate()
    _, alive = psutil.wait_procs(ps, timeout=10)
    for p in alive:
        with contextlib.suppress(psutil.Error):
            p.kill()
    psutil.wait_procs(alive, timeout=5)
    if ps:
        event(f"{prog['naam']} gestopt")


def get_prog(pid: str) -> dict:
    prog = next((p for p in load()["programmas"] if p["id"] == pid), None)
    if not prog:
        raise HTTPException(404, "Programma niet gevonden")
    return prog


# ------------------------------------------------------------------ scherm (alleen Linux; op Windows draait TightVNC als dienst)
def port_open(port: int) -> bool:
    import socket
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port)) == 0


_desktop: dict[str, subprocess.Popen] = {}


def ensure_desktop() -> None:
    if WINDOWS:
        return
    if not (PREFIX / "system.reg").exists() and shutil.which("wineboot") and "wine" not in _desktop:
        PREFIX.mkdir(parents=True, exist_ok=True)  # eerste keer: Windows-omgeving aanmaken
        _desktop["wine"] = subprocess.Popen(["wineboot", "-i"], env=env(), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    pw = DATA / "vnc.txt"
    parts = [("scherm", ["Xvfb", DISPLAY, "-screen", "0", f"{SIZE}x24", "-nolisten", "tcp"]),
             ("vensters", ["openbox"]),
             ("vnc", ["x11vnc", "-display", DISPLAY, "-localhost", "-rfbport", str(VNC_PORT), "-passwdfile", str(pw), "-forever", "-shared", "-noxdamage", "-quiet"])]
    for name, cmd in parts:
        p = _desktop.get(name)
        if p and p.poll() is None:
            continue
        if not shutil.which(cmd[0]):
            continue
        _desktop[name] = subprocess.Popen(cmd, env=env(), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if name == "scherm":
            sock = Path(f"/tmp/.X11-unix/X{DISPLAY.lstrip(':')}")
            for _ in range(50):
                if sock.exists():
                    break
                time.sleep(0.1)


# ------------------------------------------------------------------ back-ups
def backup() -> dict:
    if not _backup_lock.acquire(blocking=False):
        raise HTTPException(409, "Er wordt al een back-up gemaakt")
    try:
        state, skipped, n = load(), [], 0
        out = BACKUPS / f"backup-{datetime.now():%Y%m%d-%H%M%S}.zip"
        tmp = out.with_suffix(".bezig")
        roots = [("bestanden", FILES)] + [(f"programma-{p['naam']}/{i}-{Path(d).name}", Path(d)) for p in state["programmas"] for i, d in enumerate(p.get("datamappen", []), 1)]
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, allowZip64=True, strict_timestamps=False) as z:
            z.write(STATE, "programmas.json") if STATE.exists() else None
            for label, root in roots:
                if not root.is_dir():
                    skipped.append(f"{root}: map bestaat niet")
                    continue
                for f in root.rglob("*"):
                    if f.is_symlink() or not f.is_file() or BACKUPS in f.parents:
                        continue
                    try:
                        z.write(f, f"{label}/{f.relative_to(root)}")
                        n += 1
                    except OSError as e:  # bijvoorbeeld in gebruik door het programma
                        skipped.append(f"{f}: {e.strerror}")
        tmp.replace(out)
        old = sorted(BACKUPS.glob("backup-*.zip"))[:-KEEP]
        for f in old:
            f.unlink(missing_ok=True)
        with _state_lock:
            state = load()
            state["laatste_backup"] = {"tijd": datetime.now().isoformat(timespec="seconds"), "bestanden": n, "overgeslagen": skipped[:50]}
            save(state)
        event(f"Back-up gemaakt: {out.name}, {n} bestanden, {len(skipped)} overgeslagen")
        return {"naam": out.name, "grootte": out.stat().st_size, "bestanden": n, "overgeslagen": skipped[:50]}
    finally:
        for f in BACKUPS.glob("*.bezig"):
            f.unlink(missing_ok=True)
        _backup_lock.release()


def background(stop_flag: threading.Event) -> None:
    """Scherm bewaken en elke nacht een back-up maken."""
    while not stop_flag.wait(20):
        try:
            ensure_desktop()
            reap()
            s, t = load(), datetime.now()
            last = (s.get("laatste_backup") or {}).get("tijd", "")
            if s["backup_uur"] is not None and t.hour == s["backup_uur"] and not last.startswith(f"{t:%Y-%m-%dT%H}"):
                backup()
        except Exception as e:  # de bewaking mag nooit stilvallen
            event(f"Fout in achtergrondtaak: {e}")


# ------------------------------------------------------------------ API
@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    for d in (FILES, BACKUPS):
        d.mkdir(parents=True, exist_ok=True)
    secret_file("token.txt", lambda: secrets.token_urlsafe(32))
    secret_file("vnc.txt", lambda: secrets.token_hex(4))  # VNC gebruikt maximaal 8 tekens
    ensure_desktop()
    for prog in load()["programmas"]:
        if prog.get("autostart"):
            try:
                start(prog)
            except HTTPException as e:
                event(f"{prog['naam']} kon niet automatisch starten: {e.detail}")
    flag = threading.Event()
    threading.Thread(target=background, args=(flag,), daemon=True).start()
    yield
    flag.set()
    for p in reversed(_desktop.values()):
        p.terminate()


def auth(x_agent_token: str = Header("")) -> None:
    if not secrets.compare_digest(x_agent_token.encode(), (DATA / "token.txt").read_bytes().strip()):
        raise HTTPException(401, "Ongeldige sleutel")


app = FastAPI(title="Clean WinApps", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
secured = [Depends(auth)]


@app.get("/status", dependencies=secured)
def status():
    d, m = psutil.disk_usage(str(DATA)), psutil.virtual_memory()
    table, s = running(), load()
    progs = []
    for p in s["programmas"]:
        ps, mem = processes(Path(p["pad"]), table), 0
        for q in ps:
            with contextlib.suppress(psutil.Error):
                mem += q.memory_info().rss
        progs.append({**p, "actief": bool(ps), "geheugen": mem, "aanwezig": Path(p["pad"]).is_file()})
    return {"systeem": f"{platform.system()} {platform.release()}", "modus": "windows" if WINDOWS else "wine", "cpu": psutil.cpu_percent(interval=0.3), "cpu_aantal": psutil.cpu_count(),
            "ram_gebruikt": m.total - m.available, "ram_totaal": m.total, "schijf_gebruikt": d.used, "schijf_totaal": d.used + d.free, "sinds": psutil.boot_time(),
            "scherm": port_open(VNC_PORT), "programmas": progs, "backup_uur": s["backup_uur"], "laatste_backup": s["laatste_backup"]}


@app.get("/files", dependencies=secured)
def files():
    return sorted(({"naam": f.name, "grootte": f.stat().st_size, "gewijzigd": f.stat().st_mtime} for f in FILES.iterdir() if f.is_file()), key=lambda f: -f["gewijzigd"])


@app.put("/files/{name}", dependencies=secured)
async def upload(name: str, request: Request):
    if not re.fullmatch(r"[\w\-. ()+]{1,150}", name) or name.startswith("."):
        raise HTTPException(400, "Gebruik in de bestandsnaam alleen letters, cijfers, spaties en - _ . ( )")
    dest = safe(FILES, name)
    if dest.exists():
        raise HTTPException(409, "Er staat al een bestand met deze naam")
    tmp, h, size = dest.with_name(f".{secrets.token_hex(6)}.deel"), hashlib.sha256(), 0
    try:
        with tmp.open("wb") as f:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_FILE or shutil.disk_usage(FILES).free < 500 * 1024 ** 2:
                    raise HTTPException(413, "Het bestand is te groot of de schijf is bijna vol")
                h.update(chunk)
                f.write(chunk)
        expected = request.headers.get("content-length")
        if expected and int(expected) != size:
            raise HTTPException(400, "Uploaden is onderbroken")
        tmp.replace(dest)
    finally:
        tmp.unlink(missing_ok=True)
    event(f"Bestand geplaatst: {name} ({size} bytes, sha256 {h.hexdigest()})")
    return {"naam": name, "grootte": size, "sha256": h.hexdigest()}


@app.get("/files/{name}", dependencies=secured)
def download(name: str):
    f = safe(FILES, name)
    if not f.is_file():
        raise HTTPException(404, "Bestand niet gevonden")
    return FileResponse(f, filename=f.name)


@app.delete("/files/{name}", dependencies=secured)
def remove(name: str):
    f = safe(FILES, name)
    if not f.is_file():
        raise HTTPException(404, "Bestand niet gevonden")
    f.unlink()
    event(f"Bestand verwijderd: {name}")
    return {"ok": True}


class RunIn(BaseModel):
    naam: str
    argumenten: str = Field("", max_length=500)


@app.post("/install", dependencies=secured)
def install(body: RunIn):
    f = safe(FILES, body.naam)
    ensure_desktop()
    launch(f, body.argumenten)
    event(f"Installatie gestart: {body.naam}")
    return {"ok": True}


@app.get("/discover", dependencies=secured)
def discover():
    """Geïnstalleerde programma's die nog niet in het dashboard staan."""
    if WINDOWS:
        roots = [Path(os.environ.get(k, "")) for k in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA") if os.environ.get(k)]
    else:
        c = PREFIX / "drive_c"
        roots = [c / "Program Files", c / "Program Files (x86)", *(c / "users").glob("*/AppData/Local/Programs")]
    known, out = {p["pad"] for p in load()["programmas"]}, []
    skip = re.compile(r"unins|setup|update|crash|helper|install", re.I)
    base = {"Common Files", "Internet Explorer", "Windows Media Player", "Windows NT", "WindowsApps", "Microsoft", "Packages", "Temp"}
    for root in roots:
        for top in (d for d in (root.iterdir() if root.is_dir() else []) if d.name not in base):
            exes = [top] if top.suffix.lower() == ".exe" else [f for pat in ("*.exe", "*/*.exe", "*/*/*.exe") for f in top.glob(pat)]
            out += [{"naam": f.stem, "map": top.name, "pad": str(f)} for f in exes if str(f) not in known and not skip.search(f.name)]
    out += [{"naam": f.stem, "map": "Geüploade bestanden", "pad": str(f)} for f in FILES.glob("*.exe") if str(f) not in known]
    return out[:300]


class ProgramIn(BaseModel):
    naam: str = Field(min_length=1, max_length=80)
    pad: str
    argumenten: str = Field("", max_length=500)
    autostart: bool = False
    datamappen: list[str] = Field([], max_length=20)


def check(body: ProgramIn) -> dict:
    p = Path(body.pad)
    if not p.is_absolute() or p.suffix.lower() != ".exe" or not p.is_file():
        raise HTTPException(400, "Kies een bestaand .exe-programma")
    dirs = []
    for d in filter(None, (x.strip() for x in body.datamappen)):
        w = PureWindowsPath(d)
        q = PREFIX / "drive_c" / Path(*w.parts[1:]) if not WINDOWS and w.drive.upper() == "C:" else Path(d)
        if not q.is_absolute() or not q.is_dir():
            raise HTTPException(400, f"De gegevensmap {d} bestaat niet")
        dirs.append(str(q))
    return {**body.model_dump(), "naam": re.sub(r'[\\/:*?"<>|]', " ", body.naam).strip() or "Programma", "datamappen": dirs}


@app.post("/programs", dependencies=secured)
def add_program(body: ProgramIn):
    prog = {"id": secrets.token_hex(6), **check(body)}
    with _state_lock:
        s = load()
        if any(p["pad"] == prog["pad"] for p in s["programmas"]):
            raise HTTPException(409, "Dit programma staat al in de lijst")
        s["programmas"].append(prog)
        save(s)
    return prog


@app.put("/programs/{pid}", dependencies=secured)
def edit_program(pid: str, body: ProgramIn):
    new = check(body)
    with _state_lock:
        s = load()
        prog = next((p for p in s["programmas"] if p["id"] == pid), None) or get_prog(pid)
        prog.update(new)
        save(s)
    return prog


@app.delete("/programs/{pid}", dependencies=secured)
def remove_program(pid: str):
    """Haalt het programma alleen uit het dashboard; de installatie en gegevens blijven staan."""
    prog = get_prog(pid)
    with _state_lock:
        s = load()
        s["programmas"] = [p for p in s["programmas"] if p["id"] != prog["id"]]
        save(s)
    return {"ok": True}


@app.post("/programs/{pid}/{action}", dependencies=secured)
def control(pid: str, action: str):
    prog = get_prog(pid)
    if action not in ("start", "stop", "restart"):
        raise HTTPException(404)
    ensure_desktop()
    if action != "start":
        stop(prog)
    if action != "stop":
        start(prog)
        for _ in range(40):  # Wine heeft de eerste keer even nodig
            if processes(Path(prog["pad"])):
                break
            time.sleep(0.5)
    return {"actief": bool(processes(Path(prog["pad"])))}


class BackupSettings(BaseModel):
    uur: int | None = Field(None, ge=0, le=23)


@app.put("/backup-settings", dependencies=secured)
def backup_settings(body: BackupSettings):
    with _state_lock:
        s = load()
        s["backup_uur"] = body.uur
        save(s)
    return {"ok": True}


@app.get("/backups", dependencies=secured)
def backups():
    return [{"naam": f.name, "grootte": f.stat().st_size, "gewijzigd": f.stat().st_mtime} for f in sorted(BACKUPS.glob("backup-*.zip"), reverse=True)]


@app.post("/backups", dependencies=secured)
def make_backup():
    return backup()


@app.get("/backups/{name}", dependencies=secured)
def get_backup(name: str):
    f = safe(BACKUPS, name)
    if not f.is_file():
        raise HTTPException(404, "Back-up niet gevonden")
    return FileResponse(f, filename=f.name)


@app.post("/backups/{name}/restore", dependencies=secured)
def restore(name: str):
    """Zet een back-up terug in een nieuwe map. Overschrijft nooit huidige gegevens."""
    f = safe(BACKUPS, name)
    if not f.is_file():
        raise HTTPException(404, "Back-up niet gevonden")
    out = DATA / "hersteld" / f"{f.stem}-{datetime.now():%H%M%S}"
    out.mkdir(parents=True)
    with zipfile.ZipFile(f) as z:
        z.extractall(out)  # zipfile haalt absolute paden en .. zelf weg
    event(f"Back-up {name} hersteld naar {out}")
    return {"map": str(out)}


@app.get("/log", dependencies=secured)
def read_log():
    f = DATA / "logboek.txt"
    return {"regels": f.read_text("utf-8").splitlines()[-200:][::-1] if f.exists() else []}


@app.get("/screen-info", dependencies=secured)
def screen_info():
    ensure_desktop()
    if not port_open(VNC_PORT):
        raise HTTPException(503, "Het scherm is niet beschikbaar. Controleer of de schermdienst (VNC) draait.")
    return {"wachtwoord": (DATA / "vnc.txt").read_text().strip()}


@app.websocket("/screen")
async def screen(ws: WebSocket):
    try:
        auth(ws.headers.get("x-agent-token", ""))
    except HTTPException:
        await ws.close(4401)
        return
    try:
        reader, writer = await asyncio.open_connection("127.0.0.1", VNC_PORT)
    except OSError:
        await ws.close(4503)
        return
    await ws.accept()

    async def up():
        while True:
            m = await ws.receive()
            if m["type"] == "websocket.disconnect":
                return
            writer.write(m.get("bytes") or b"")
            await writer.drain()

    async def down():
        while data := await reader.read(65536):
            await ws.send_bytes(data)
    tasks = [asyncio.create_task(up()), asyncio.create_task(down())]
    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    for t in tasks:
        t.cancel()
    writer.close()
    with contextlib.suppress(Exception):
        await ws.close()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8770)
    a = ap.parse_args()
    if a.host in ("0.0.0.0", "::"):
        sys.exit("Luisteren op alle netwerken is niet toegestaan. Gebruik 127.0.0.1 met een https-proxy, zie docs/WINDOWS-PROGRAMMAS.md.")
    DATA.mkdir(parents=True, exist_ok=True)
    if sys.stdout is None:  # pythonw heeft geen venster; zonder dit stopt uvicorn meteen
        sys.stdout = sys.stderr = (DATA / "fouten.txt").open("a", encoding="utf-8", buffering=1)
    uvicorn.run(app, host=a.host, port=a.port, log_level="warning", ws_max_size=16 * 1024 * 1024)
