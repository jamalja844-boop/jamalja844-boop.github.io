"""Windows-programma's op de VPS. Alleen voor de directeur met tweestapsverificatie. Alle verzoeken gaan naar het
hulpprogramma (windows-agent) dat op de server met de programma's draait; de browser praat daar nooit rechtstreeks mee."""
import asyncio
import contextlib
import secrets
import time
from urllib.parse import quote, urlparse

import httpx
import websockets
from fastapi import APIRouter, Depends, HTTPException, Request, WebSocket
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from starlette.background import BackgroundTask

from ..config import settings
from ..core import get_setting, log, put_setting
from ..db import SessionLocal, get_db
from ..models import User
from ..security import delete_secret, get_secret, require_director_mfa, set_secret
from .bookkeeping import clean_url

router = APIRouter(prefix="/api/winapps", tags=["windows"])
_tickets: dict[str, tuple[float, str]] = {}  # eenmalige toegang tot het scherm, 30 seconden geldig


def target(db: Session) -> tuple[str, dict]:
    url, token = get_setting(db, "winapps")["url"], get_secret(db, "winapps_token")
    if not url or not token:
        raise HTTPException(409, "Koppel eerst de server met uw Windows-programma's")
    return url, {"X-Agent-Token": token}


def call(db: Session, method: str, path: str, timeout: float = 90, **kw):
    url, headers = target(db)
    try:
        r = httpx.request(method, f"{url}/{path}", headers=headers, timeout=timeout, **kw)
    except httpx.HTTPError:
        raise HTTPException(502, "De server met uw Windows-programma's is niet bereikbaar")
    return checked(r)


def checked(r: httpx.Response):
    if r.status_code == 401:  # niet doorgeven als 401: dan zou het dashboard de gebruiker uitloggen
        raise HTTPException(502, "De sleutel van de Windows-server klopt niet")
    try:
        body = r.json()
    except ValueError:
        raise HTTPException(502, "Onverwacht antwoord van de Windows-server")
    if r.status_code >= 400:
        raise HTTPException(r.status_code if r.status_code < 500 else 502, body.get("detail") if isinstance(body.get("detail"), str) else "Niet gelukt")
    return body


class ConnectIn(BaseModel):
    url: str
    token: str = ""


@router.get("/settings")
def settings_get(_: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    return {"url": get_setting(db, "winapps")["url"], "sleutel_ingesteld": bool(get_secret(db, "winapps_token"))}


@router.put("/settings")
def settings_put(body: ConnectIn, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    host = urlparse(body.url.strip()).hostname
    url = body.url.strip().rstrip("/") if host == "host.docker.internal" else clean_url(body.url)
    if get_setting(db, "winapps")["url"] != url and not body.token:
        delete_secret(db, "winapps_token")  # sleutel nooit naar een nieuw adres sturen
    put_setting(db, "winapps", {"url": url})
    if body.token:
        set_secret(db, "winapps_token", body.token.strip())
    log(db, u.email, "windows_server_gekoppeld", details={"adres": url})
    return call(db, "GET", "status") if url else {"ok": True}


@router.get("/status")
def status(_: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    return call(db, "GET", "status")


@router.get("/files")
def files(_: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    return call(db, "GET", "files")


@router.put("/files/{name}")
async def upload(name: str, request: Request, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    url, headers = target(db)
    if request.headers.get("content-length"):
        headers["Content-Length"] = request.headers["content-length"]
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(60, read=600)) as c:
            r = await c.put(f"{url}/files/{quote(name, safe='')}", content=request.stream(), headers=headers)
    except httpx.HTTPError:
        raise HTTPException(502, "Uploaden naar de Windows-server is niet gelukt")
    res = checked(r)
    log(db, u.email, "windows_bestand_geplaatst", details=res)
    return res


@router.delete("/files/{name}")
def delete_file(name: str, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    res = call(db, "DELETE", f"files/{quote(name, safe='')}")
    log(db, u.email, "windows_bestand_verwijderd", details={"naam": name})
    return res


@router.get("/{kind}/{name}/download")
async def download(kind: str, name: str, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    if kind not in ("files", "backups"):
        raise HTTPException(404)
    url, headers = target(db)
    client = httpx.AsyncClient(timeout=httpx.Timeout(60, read=600))
    try:
        r = await client.send(client.build_request("GET", f"{url}/{kind}/{quote(name, safe='')}", headers=headers), stream=True)
    except httpx.HTTPError:
        await client.aclose()
        raise HTTPException(502, "De server met uw Windows-programma's is niet bereikbaar")

    async def close():
        await r.aclose()
        await client.aclose()
    if r.status_code != 200:
        await r.aread()
        await close()
        checked(r)
    log(db, u.email, "windows_bestand_gedownload", details={"naam": name})
    return StreamingResponse(r.aiter_raw(), media_type="application/octet-stream", background=BackgroundTask(close),
                             headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}", "Content-Length": r.headers["content-length"]})


@router.get("/discover")
def discover(_: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    return call(db, "GET", "discover")


@router.post("/install")
def install(body: dict, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    res = call(db, "POST", "install", json=body)
    log(db, u.email, "windows_installatie_gestart", details={"naam": body.get("naam")})
    return res


@router.post("/programs")
def add_program(body: dict, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    res = call(db, "POST", "programs", json=body)
    log(db, u.email, "windows_programma_toegevoegd", details={"naam": res["naam"]})
    return res


@router.put("/programs/{pid}")
def edit_program(pid: str, body: dict, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    res = call(db, "PUT", f"programs/{quote(pid, safe='')}", json=body)
    log(db, u.email, "windows_programma_gewijzigd", details={"naam": res["naam"]})
    return res


@router.delete("/programs/{pid}")
def delete_program(pid: str, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    log(db, u.email, "windows_programma_uit_lijst", details={"id": pid})
    return call(db, "DELETE", f"programs/{quote(pid, safe='')}")


@router.post("/programs/{pid}/{action}")
def control(pid: str, action: str, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    if action not in ("start", "stop", "restart"):
        raise HTTPException(404)
    res = call(db, "POST", f"programs/{quote(pid, safe='')}/{action}")
    log(db, u.email, f"windows_programma_{action}", details={"id": pid})
    return res


@router.get("/backups")
def backups(_: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    return call(db, "GET", "backups")


@router.post("/backups")
def make_backup(u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    res = call(db, "POST", "backups", timeout=3600)
    log(db, u.email, "windows_backup_gemaakt", details={"naam": res["naam"]})
    return res


@router.post("/backups/{name}/restore")
def restore(name: str, u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    res = call(db, "POST", f"backups/{quote(name, safe='')}/restore", timeout=3600)
    log(db, u.email, "windows_backup_hersteld", details={"naam": name})
    return res


@router.put("/backup-settings")
def backup_settings(body: dict, _: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    return call(db, "PUT", "backup-settings", json=body)


@router.get("/log")
def agent_log(_: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    return call(db, "GET", "log")


# ------------------------------------------------------------------ scherm
@router.post("/screen-ticket")
def screen_ticket(u: User = Depends(require_director_mfa), db: Session = Depends(get_db)):
    info = call(db, "GET", "screen-info")
    now = time.time()
    for k in [k for k, v in _tickets.items() if v[0] < now]:
        _tickets.pop(k, None)
    t = secrets.token_urlsafe(32)
    _tickets[t] = (now + 30, u.email)
    log(db, u.email, "windows_scherm_geopend")
    return {"ticket": t, "wachtwoord": info["wachtwoord"]}


@router.websocket("/screen")
async def screen(ws: WebSocket, ticket: str = ""):
    exp, _ = _tickets.pop(ticket, (0, ""))
    origin = urlparse(ws.headers.get("origin", "")).netloc
    allowed = {urlparse(o).netloc for o in [settings.public_url, *settings.cors_origins.split(",")]}
    if exp < time.time() or origin not in allowed:
        await ws.close(4401)
        return
    with SessionLocal() as db:
        url, headers = target(db)
    try:
        up = await websockets.connect(url.replace("http", "ws", 1) + "/screen", additional_headers=headers, max_size=None, compression=None, proxy=None)
    except (OSError, websockets.WebSocketException):
        await ws.close(4503)
        return
    await ws.accept(subprotocol="binary" if "binary" in ws.scope.get("subprotocols", []) else None)

    async def to_agent():
        while True:
            m = await ws.receive()
            if m["type"] == "websocket.disconnect":
                return
            if m.get("bytes"):
                await up.send(m["bytes"])

    async def to_browser():
        async for data in up:
            await ws.send_bytes(data)
    tasks = [asyncio.create_task(to_agent()), asyncio.create_task(to_browser())]
    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    for t in tasks:
        t.cancel()
    await up.close()
    with contextlib.suppress(Exception):
        await ws.close()
