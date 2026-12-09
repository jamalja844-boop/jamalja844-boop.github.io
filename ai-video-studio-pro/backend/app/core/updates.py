"""Software update management.

The API never runs Docker itself (that would require root on the host). Instead an admin *requests* an
update or rollback; the request is written to ``data/updates/request.json`` and the host-side updater
(``scripts/updater.sh``, run by a systemd timer or cron) pulls the image tag from GHCR, restarts the
stack, runs a health check and automatically rolls back on failure. Its result is written to
``data/updates/status.json`` and shown in the admin dashboard.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

import httpx

from app.config import get_settings
from app.version import __version__


def updates_dir():
    d = get_settings().data_dir / "updates"
    d.mkdir(parents=True, exist_ok=True)
    return d


async def latest_releases(limit: int = 10) -> list[dict]:
    s = get_settings()
    headers = {"Accept": "application/vnd.github+json"}
    if s.github_token:
        headers["Authorization"] = f"Bearer {s.github_token}"
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(f"https://api.github.com/repos/{s.update_repo}/releases", params={"per_page": limit},
                        headers=headers)
    if r.status_code >= 400:
        raise RuntimeError(f"GitHub releases: HTTP {r.status_code}")
    return [{"tag": x["tag_name"], "name": x.get("name"), "published_at": x.get("published_at"),
             "prerelease": x.get("prerelease"), "notes": (x.get("body") or "")[:4000], "url": x.get("html_url")}
            for x in r.json() if not x.get("draft")]


def status() -> dict:
    d = updates_dir()
    st = json.loads((d / "status.json").read_text()) if (d / "status.json").exists() else {}
    req = json.loads((d / "request.json").read_text()) if (d / "request.json").exists() else None
    history = json.loads((d / "history.json").read_text()) if (d / "history.json").exists() else []
    return {"current_version": __version__, "updater": st, "pending_request": req, "history": history[-20:]}


def request(action: str, version: str, user_email: str) -> dict:
    if action not in ("update", "rollback"):
        raise ValueError("action moet update of rollback zijn")
    if not version or any(c not in "0123456789abcdefghijklmnopqrstuvwxyz.-v" for c in version.lower()):
        raise ValueError("Ongeldige versie")
    req = {"action": action, "version": version, "requested_by": user_email,
           "requested_at": datetime.now(UTC).isoformat()}
    (updates_dir() / "request.json").write_text(json.dumps(req, indent=2))
    return req
