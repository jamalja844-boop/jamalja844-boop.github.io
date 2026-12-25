"""Bouwt de leverbare bestanden van een of alle applicaties.

    python CleanSuite_Common/build_release.py [CleanTijdregistratie_PRO ...] [--version x.y.z] [--no-web]

Per applicatie in dist/:
  - <App>.zip                  bron + gebouwde webinterface + installatiescripts + handleidingen (zonder .env/data)
  - <App>_Setup.exe            Windows-installatieprogramma (alleen als makensis beschikbaar is)
  - database/schema.sql        wordt vooraf opnieuw gegenereerd uit de modellen
En CleanSoftwareSuite_PRO_compleet.zip met alle applicaties en CleanSuite_Common.
Er wordt niets geüpload of verzonden.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
DIST = REPO / "dist"
BUILD = REPO / "build"
SKIP_DIRS = {"node_modules", ".venv", "__pycache__", "data", "build", "dist", ".gradle", "Pods", ".pytest_cache"}
SKIP_FILES = {".env", "secret.key", "jwt.secret"}


def run(cmd, cwd=None, env=None):
    print("$", " ".join(map(str, cmd)))
    subprocess.run(cmd, cwd=cwd, env=env, check=True)


def npm():
    return shutil.which("npm") or shutil.which("npm.cmd") or "npm"


def schema_sql(proj: Path):
    env = {**os.environ, "DATA_DIR": str(BUILD / "schema-data")}
    out = subprocess.run([sys.executable, "-m", "app.manage", "schema-sql"], cwd=proj / "backend", env=env,
                         check=True, capture_output=True, text=True).stdout
    head = (f"-- {proj.name}: alle tabellen en indexen (PostgreSQL 14+). Gegenereerd door build_release.py.\n"
            f"-- Normaal maakt 'python -m app.manage init-db' deze tabellen zelf aan; dit script is voor handmatige installatie.\n\n")
    (proj / "database" / "schema.sql").write_text(head + out, encoding="utf-8")


def copy_clean(src: Path, dst: Path):
    def ignore(d, names):
        return [n for n in names if n in SKIP_DIRS or n in SKIP_FILES or n.endswith(".pyc")]
    shutil.copytree(src, dst, ignore=ignore, dirs_exist_ok=True)


def zip_dir(src: Path, zpath: Path, prefix: str):
    zpath.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for f in sorted(src.rglob("*")):
            if f.is_file():
                z.write(f, f"{prefix}/{f.relative_to(src).as_posix()}")
    print("gemaakt:", zpath, f"{zpath.stat().st_size / 1e6:.1f} MB")


def build_app(name: str, version: str, web: bool):
    proj = REPO / name
    if web and (proj / "web" / "package.json").exists():
        if not (proj / "web" / "node_modules").exists():
            run([npm(), "ci", "--no-audit", "--no-fund"], cwd=proj / "web")
        run([npm(), "run", "build"], cwd=proj / "web")
    if not (proj / "backend" / "web" / "index.html").exists():
        sys.exit(f"{name}: backend/web ontbreekt; bouw eerst de webinterface (zonder --no-web).")
    schema_sql(proj)
    stage = BUILD / name / "app"
    if stage.exists():
        shutil.rmtree(stage)
    copy_clean(proj, stage)
    shutil.rmtree(stage / "web" / "android", ignore_errors=True)
    shutil.rmtree(stage / "web" / "ios", ignore_errors=True)
    shutil.rmtree(stage / "installer", ignore_errors=True)
    (stage / "VERSIE.txt").write_text(f"{name} {version}\n", encoding="utf-8")
    zip_dir(stage, DIST / f"{name}.zip", name)
    nsi = next((proj / "installer").glob("*_Setup.nsi"), None)
    makensis = shutil.which("makensis")
    if nsi and makensis:
        out = DIST / (nsi.stem + ".exe")
        run([makensis, "-V2", f"-DVERSION={version}", f"-DSRC={stage}", f"-DOUTFILE={out}", str(nsi)])
        print("gemaakt:", out, f"{out.stat().st_size / 1e6:.1f} MB")
    elif nsi:
        print("makensis niet gevonden: Setup.exe overgeslagen (installeer NSIS).")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("apps", nargs="*")
    ap.add_argument("--version", help="standaard: de versie van de app zelf")
    ap.add_argument("--no-web", action="store_true")
    ap.add_argument("--no-complete", action="store_true")
    a = ap.parse_args()
    apps = a.apps or [p for p in ("CleanSMTP_PRO", "CleanTijdregistratie_PRO", "CleanRittenregistratie_PRO") if (REPO / p).exists()]
    DIST.mkdir(exist_ok=True)
    for name in apps:
        build_app(name, a.version or json.loads((REPO / name / "web" / "package.json").read_text())["version"], not a.no_web)
    if not a.no_complete:
        stage = BUILD / "compleet"
        if stage.exists():
            shutil.rmtree(stage)
        for name in apps:
            shutil.copytree(BUILD / name / "app", stage / name)
        copy_clean(ROOT, stage / "CleanSuite_Common")
        for f in ("TESTRAPPORT.md", "LEESMIJ_SUITE.md", "TESTPLAN_PROEFRIT.md"):
            if (REPO / "docs-suite" / f).exists():
                shutil.copy(REPO / "docs-suite" / f, stage / f)
        zip_dir(stage, DIST / "CleanSoftwareSuite_PRO_compleet.zip", "CleanSoftwareSuite_PRO")


if __name__ == "__main__":
    main()
