# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Automatische back-ups en herstel: pg_dump (custom-formaat) + versleutelde bestanden in één zip.

De sleutel data/secret.key zit er bewust NIET in (anders is een gelekte back-up direct leesbaar).
Bewaar die sleutel apart (bijvoorbeeld in een wachtwoordkluis); de beheerpagina laat zien hoe.
"""
import os
import shutil
import subprocess
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

from ..config import APP, settings
from .crypto import data_dir, files_dir


def libpq_url() -> str:
    return settings.database_url.replace("postgresql+psycopg://", "postgresql://").replace("postgresql+psycopg2://", "postgresql://")


def backups_dir() -> Path:
    d = data_dir() / "backups"
    d.mkdir(parents=True, exist_ok=True)
    return d


def find_tool(name: str) -> str:
    p = shutil.which(name)
    if p:
        return p
    for base in ("/usr/lib/postgresql", r"C:\Program Files\PostgreSQL"):
        if os.path.isdir(base):
            for v in sorted(os.listdir(base), reverse=True):
                for cand in (Path(base) / v / "bin" / name, Path(base) / v / "bin" / f"{name}.exe"):
                    if cand.exists():
                        return str(cand)
    raise RuntimeError(f"{name} niet gevonden; installeer de PostgreSQL client-tools")


def create_backup(label: str = "auto") -> Path:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = backups_dir() / f"{APP['key']}-{stamp}-{label}.zip"
    with tempfile.TemporaryDirectory() as tmp:
        dump = Path(tmp) / "database.dump"
        subprocess.run([find_tool("pg_dump"), "-Fc", "--no-owner", "-f", str(dump), libpq_url()], check=True,
                       capture_output=True, timeout=600)
        with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(dump, "database.dump")
            for f in files_dir().glob("*.bin"):
                z.write(f, f"files/{f.name}")
            z.writestr("INFO.txt", f"{APP['name']} back-up {stamp}\nHerstel via Beheer > Back-ups of 'python -m app.manage restore <zip>'.\n"
                                   "De sleutel secret.key is niet inbegrepen.\n")
    prune()
    return target


def prune():
    keep = settings.backup_keep
    autos = sorted(backups_dir().glob(f"{APP['key']}-*-auto.zip"))
    for old in autos[:-keep] if keep > 0 else []:
        old.unlink(missing_ok=True)


def list_backups() -> list[dict]:
    return [{"naam": p.name, "grootte": p.stat().st_size, "datum": datetime.fromtimestamp(p.stat().st_mtime).isoformat()}
            for p in sorted(backups_dir().glob("*.zip"), reverse=True)]


def restore_backup(path: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(path) as z:
        names = z.namelist()
        if "database.dump" not in names:
            raise ValueError("Geen geldige back-up (database.dump ontbreekt)")
        for n in names:
            if n.startswith("/") or ".." in Path(n).parts:
                raise ValueError("Onveilige bestandsnaam in back-up")
        z.extractall(tmp)
        subprocess.run([find_tool("pg_restore"), "--clean", "--if-exists", "--no-owner", "-d", libpq_url(),
                        str(Path(tmp) / "database.dump")], check=True, capture_output=True, timeout=900)
        src = Path(tmp) / "files"
        if src.exists():
            for f in src.glob("*.bin"):
                shutil.copy2(f, files_dir() / f.name)
