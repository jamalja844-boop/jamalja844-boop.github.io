"""AI IT-medewerker: systeemcontrole, foutsignalering, back-ups, koppelingen en websitecontrole."""
import json
import shutil
import subprocess
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from ..config import settings
from ..core import get_setting, log, notify
from ..db import Base, engine
from ..models import ActivityLog, Backup, Integration


def backup(db: Session, actor: str = "it") -> Backup:
    settings.backups_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    kind, path, msg = "json", settings.backups_dir / f"backup-{stamp}.json", ""
    url = settings.database_url
    pg_dump = shutil.which("pg_dump")
    if url.startswith("postgresql") and pg_dump:
        dump_path = settings.backups_dir / f"backup-{stamp}.dump"
        libpq_url = url.replace("+psycopg", "")
        try:
            subprocess.run([pg_dump, "--format=custom", f"--file={dump_path}", libpq_url], check=True,
                           capture_output=True, timeout=600)
            kind, path = "pg_dump", dump_path
        except Exception as e:
            msg = f"pg_dump mislukt ({str(e)[:120]}), JSON-back-up gemaakt. "
    if kind == "json":
        data = {}
        with engine.connect() as conn:
            for table in Base.metadata.sorted_tables:
                rows = conn.execute(table.select()).mappings().all()
                data[table.name] = [{k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in r.items()} for r in rows]
        path.write_text(json.dumps(data, ensure_ascii=False, default=str), encoding="utf-8")
    b = Backup(path=str(path), kind=kind, size=path.stat().st_size, status="ok", message=msg + "Back-up gemaakt.")
    db.add(b)
    db.commit()
    # Bewaar de laatste 30 back-ups
    files = sorted(settings.backups_dir.glob("backup-*"), key=lambda p: p.stat().st_mtime)
    for old in files[:-30]:
        old.unlink(missing_ok=True)
    log(db, actor, "backup_gemaakt", "backup", b.id, {"type": kind, "grootte": b.size})
    return b


def check_website(db: Session) -> dict:
    url = get_setting(db, "website")["url"]
    t0 = time.monotonic()
    try:
        r = httpx.get(url, timeout=20, follow_redirects=True, headers={"User-Agent": "CleanAIOffice-monitor/1.0"})
        ms = int((time.monotonic() - t0) * 1000)
        ok = r.status_code < 400
        res = {"url": url, "ok": ok, "status": r.status_code, "responstijd_ms": ms, "eind_url": str(r.url),
               "https": str(r.url).startswith("https"), "titel_aanwezig": "<title" in r.text.lower()}
    except Exception as e:
        res = {"url": url, "ok": False, "fout": str(e)[:200]}
    return res


def health(db: Session, include_website: bool = True) -> dict:
    checks = []
    try:
        db.execute(text("SELECT 1"))
        tables = inspect(engine).get_table_names()
        checks.append({"naam": "Database", "ok": True, "detail": f"{engine.dialect.name}, {len(tables)} tabellen"})
    except Exception as e:
        checks.append({"naam": "Database", "ok": False, "detail": str(e)[:200]})
    du = shutil.disk_usage(settings.data_dir)
    free_gb = du.free / 1e9
    checks.append({"naam": "Schijfruimte", "ok": free_gb > 2, "detail": f"{free_gb:.1f} GB vrij"})
    last = db.query(Backup).order_by(Backup.ts.desc()).first()
    if last:
        ts = last.ts if last.ts.tzinfo else last.ts.replace(tzinfo=timezone.utc)
        age_h = (datetime.now(timezone.utc) - ts).total_seconds() / 3600
        exists = Path(last.path).exists()
        checks.append({"naam": "Back-up", "ok": age_h < 26 and exists,
                       "detail": f"laatste {age_h:.0f} uur geleden ({last.kind})" + ("" if exists else ", bestand ontbreekt")})
    else:
        checks.append({"naam": "Back-up", "ok": False, "detail": "nog geen back-up gemaakt"})
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    errors = db.query(ActivityLog).filter(ActivityLog.level == "fout", ActivityLog.ts >= since).count()
    checks.append({"naam": "Foutmeldingen 24u", "ok": errors < 5, "detail": f"{errors} fout(en)"})
    from ..scheduler import scheduler_running
    checks.append({"naam": "Taakplanner", "ok": scheduler_running() or not settings.enable_scheduler,
                   "detail": "actief" if scheduler_running() else "niet actief"})
    integ = db.query(Integration).filter_by(enabled=True).all()
    bad = [i.name for i in integ if i.status == "fout"]
    checks.append({"naam": "Koppelingen", "ok": not bad,
                   "detail": f"{len(integ)} actief" + (f", fout: {', '.join(bad)}" if bad else "")})
    if include_website:
        w = check_website(db)
        checks.append({"naam": "Website", "ok": w.get("ok", False),
                       "detail": f"HTTP {w.get('status')} in {w.get('responstijd_ms')} ms" if w.get("ok") else w.get("fout", f"HTTP {w.get('status')}")})
    ok = all(c["ok"] for c in checks)
    if not ok:
        notify(db, "IT-controle: aandachtspunten", "; ".join(f"{c['naam']}: {c['detail']}" for c in checks if not c["ok"]),
               "waarschuwing", "/systeem", "it")
    return {"ok": ok, "checks": checks, "tijd": datetime.now(timezone.utc).isoformat(), "dry_run": settings.dry_run}
