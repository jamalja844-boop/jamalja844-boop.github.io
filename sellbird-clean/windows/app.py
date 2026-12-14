"""Clean Sales — Windows-programma rond Sellbird voor Clean Schoonmaakbedrijf B.V.

Eén .exe die:
  * de gebruikersmap %LOCALAPPDATA%\\CleanSales vult met de configuratie van Clean
    (alleen bestanden die nog ontbreken; uw wijzigingen blijven altijd staan);
  * Sellbird's server start, alleen bereikbaar op deze computer (127.0.0.1, met token);
  * het Nederlandstalige dashboard toont in een eigen venster (Edge WebView2),
    zonder terminal of browser.

Dezelfde .exe dient ook als Sellbird-commando voor achtergrondprocessen:
  "Clean Sales.exe" -m sellbird run      (heartbeat, gestart vanuit het dashboard)
  "Clean Sales.exe" -P -m sellbird mcp   (koppeling met Claude Code)
  "Clean Sales.exe" --sellbird <cmd>     (handmatig, bijv. --sellbird status)
  "Clean Sales.exe" --selftest           (bouwcontrole: start server, test de API, stopt)
"""
from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

APP_NAME = "Clean Sales"
HOME_DIRNAME = "CleanSales"


# ---------------------------------------------------------------- paden
def bundle_dir() -> Path:
    """Waar de meegeleverde bestanden staan (PyInstaller: _MEIPASS)."""
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))


def home_dir() -> Path:
    if override := os.environ.get("CLEAN_SALES_HOME"):
        return Path(override)
    if os.name == "nt":
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(base) / HOME_DIRNAME
    return Path.home() / ".clean-sales"


def prepare_environment() -> Path:
    """Gebruikersmap klaarzetten en Sellbird erheen wijzen. Vóór elke sellbird-import."""
    home = home_dir()
    (home / "data").mkdir(parents=True, exist_ok=True)

    # Een venster-exe heeft geen console: schrijf uitvoer naar een logbestand.
    if sys.stdout is None or sys.stderr is None:
        log = open(home / "data" / "clean-sales.log", "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stdout or log
        sys.stderr = sys.stderr or log

    defaults = bundle_dir() / "defaults"
    if defaults.is_dir():
        for src in defaults.rglob("*"):
            if src.is_file():
                dest = home / src.relative_to(defaults)
                if not dest.exists():  # nooit overschrijven: dit zijn uw bestanden
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(src, dest)
    env = home / ".env"
    if not env.exists() and (home / ".env.example").exists():
        shutil.copyfile(home / ".env.example", env)
    try:
        os.chmod(env, 0o600)
    except OSError:
        pass

    os.environ["SELLBIRD_HOME"] = str(home)
    os.environ.setdefault("PYTHONIOENCODING", "utf-8")
    # Claude Code (Windows-installer) staat meestal in %USERPROFILE%\.local\bin
    extra = [Path.home() / ".local" / "bin", Path(os.environ.get("APPDATA", "")) / "npm"]
    os.environ["PATH"] = os.pathsep.join(
        [str(p) for p in extra if p.is_dir()] + [os.environ.get("PATH", "")])
    return home


# ---------------------------------------------------------------- sellbird-cli
def run_sellbird_cli(args: list[str]) -> int:
    prepare_environment()
    from sellbird.cli import main as sellbird_main
    sys.argv = ["sellbird", *args]
    try:
        result = sellbird_main()
    except SystemExit as e:  # argparse/sys.exit
        return int(e.code or 0) if not isinstance(e.code, str) else 1
    return int(result or 0)


# ---------------------------------------------------------------- server
def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def build_router():
    from fastapi import APIRouter
    from fastapi.responses import HTMLResponse, JSONResponse

    from sellbird import dashboard

    router = APIRouter()
    nl_html = bundle_dir() / "nl" / "index.html"

    @router.get("/", response_class=HTMLResponse)
    async def root(view: str = ""):
        # "/" is de enige publieke pagina (bevat geen gegevens); alle data gaat via
        # de API met het token. ?view=sellbird toont Sellbird's eigen (Engelse) scherm.
        if view == "sellbird":
            return (dashboard.WEB_DIR / "index.html").read_text(encoding="utf-8")
        return nl_html.read_text(encoding="utf-8")

    @router.get("/api/nl/app")
    async def app_info():
        claude = shutil.which("claude")
        version = ""
        if claude:
            try:
                version = subprocess.run([claude, "--version"], capture_output=True, text=True,
                                         timeout=15, creationflags=_NO_WINDOW).stdout.strip()
            except Exception:
                version = "gevonden"
        return {"app": APP_NAME, "home": str(home_dir()), "claude": bool(claude),
                "claude_version": version, "windows": os.name == "nt",
                "codex": bool(shutil.which("codex"))}

    @router.post("/api/nl/open-folder")
    async def open_folder():
        if os.name == "nt":
            os.startfile(str(home_dir()))  # noqa: S606 - eigen map van de gebruiker
            return {"success": True}
        return JSONResponse({"success": False, "message": "Alleen op Windows"}, status_code=400)

    return router


_NO_WINDOW = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW


def start_server(port: int):
    import uvicorn

    from sellbird import dashboard, dashboard_instance

    app = dashboard.build_app(routers=[build_router()])
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning",
                            proxy_headers=False, server_header=False, date_header=False,
                            log_config=None)
    server = uvicorn.Server(config)
    dashboard_instance.write(dashboard.DB_PATH.parent, host="127.0.0.1", port=port,
                             instance=dashboard.INSTANCE_ID)
    thread = threading.Thread(target=server.run, daemon=True, name="sellbird-server")
    thread.start()
    for _ in range(200):
        if server.started:
            break
        time.sleep(0.05)
    if not server.started:
        raise RuntimeError("De Sellbird-server is niet gestart. Zie data/clean-sales.log.")
    return server, dashboard.dashboard_url("127.0.0.1", port)


def stop_server(server):
    from sellbird import dashboard, dashboard_instance
    server.should_exit = True
    try:
        dashboard_instance.remove(dashboard.DB_PATH.parent, instance=dashboard.INSTANCE_ID)
    except Exception:
        pass


# ---------------------------------------------------------------- zelftest
def selftest() -> int:
    home = prepare_environment()
    if out := os.environ.get("CLEAN_SALES_SELFTEST_OUT"):
        sys.stdout = open(out, "w", encoding="utf-8", buffering=1)
    first_run(home)
    port = free_port()
    server, url = start_server(port)
    token = url.split("#token=", 1)[1]
    base = f"http://127.0.0.1:{port}"
    ok = True

    def get(path, auth=True):
        req = urllib.request.Request(base + path)
        if auth:
            req.add_header("Authorization", f"Bearer {token}")
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, r.read().decode("utf-8")

    for path, auth, expect in [("/", False, "Clean Sales"), ("/?view=sellbird", False, "<html"),
                               ("/api/stats", True, "prospects"), ("/api/nl/app", True, "Clean Sales"),
                               ("/api/outbox", True, "pending")]:
        try:
            status, body = get(path, auth)
            good = status == 200 and expect.lower() in body.lower()
        except Exception as e:  # noqa: BLE001
            good, status = False, repr(e)
        ok &= good
        print(f"[{'OK' if good else 'FOUT'}] {path} -> {status}")
    try:
        get("/api/stats", auth=False)
        print("[FOUT] API zonder token was bereikbaar"); ok = False
    except urllib.error.HTTPError as e:
        print(f"[OK] API zonder token geweigerd ({e.code})")
    # Achtergrondproces via dezelfde exe
    exe = [sys.executable] if getattr(sys, "frozen", False) else [sys.executable, __file__]
    r = subprocess.run([*exe, "-m", "sellbird", "status"], capture_output=True, text=True,
                       timeout=120, env=os.environ.copy(), creationflags=_NO_WINDOW)
    good = r.returncode == 0 and "Pipeline" in ((r.stdout or "") + (r.stderr or "") + _read_log(home))
    print(f"[{'OK' if good else 'FOUT'}] subproces 'sellbird status' (code {r.returncode})")
    ok &= good
    good = (home / "data" / ".clean-sales-first-run").exists()
    print(f"[{'OK' if good else 'FOUT'}] eerste start: gratis signalen bevestigd")
    ok &= good
    stop_server(server)
    print("ZELFTEST GESLAAGD" if ok else "ZELFTEST MISLUKT")
    return 0 if ok else 1


def _read_log(home: Path) -> str:
    try:
        return (home / "data" / "clean-sales.log").read_text(encoding="utf-8")[-4000:]
    except OSError:
        return ""


# ---------------------------------------------------------------- venster
def first_run(home: Path) -> None:
    """Eenmalig bij de eerste start: de gratis signalen bevestigen (geen kosten, geen e-mail)."""
    marker = home / "data" / ".clean-sales-first-run"
    if marker.exists():
        return
    exe = [sys.executable] if getattr(sys, "frozen", False) else [sys.executable, __file__]
    try:
        subprocess.run([*exe, "-m", "sellbird", "signals", "--confirm", "free"], timeout=180,
                       env=os.environ.copy(), creationflags=_NO_WINDOW,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        marker.write_text(time.strftime("%Y-%m-%d %H:%M"), encoding="utf-8")
    except Exception:  # noqa: BLE001 - volgende start opnieuw proberen
        pass


def run_window() -> int:
    home = prepare_environment()
    first_run(home)
    port = free_port()
    server, url = start_server(port)
    if out := os.environ.get("CLEAN_SALES_URL_OUT"):  # alleen voor automatische tests
        Path(out).write_text(url, encoding="utf-8")
    try:
        import webview
    except ImportError:
        import webbrowser
        webbrowser.open(url)
        while True:
            time.sleep(3600)
    window = webview.create_window(APP_NAME, url, width=1440, height=920, min_size=(980, 640),
                                   background_color="#F4F6F8", text_select=True)

    def on_closed():
        stop_server(server)

    window.events.closed += on_closed
    webview.start(private_mode=False, storage_path=str(home_dir() / "data" / "webview"))
    return 0


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "-P"]
    if args[:2] == ["-m", "sellbird"]:
        return run_sellbird_cli(args[2:])
    if args[:1] == ["--sellbird"]:
        return run_sellbird_cli(args[1:])
    if args[:1] == ["--selftest"]:
        return selftest()
    return run_window()


if __name__ == "__main__":
    # multiprocessing-ondersteuning voor bevroren Windows-programma's
    import multiprocessing
    multiprocessing.freeze_support()
    sys.exit(main())
