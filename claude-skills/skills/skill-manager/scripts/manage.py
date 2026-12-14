#!/usr/bin/env python3
"""manage.py — beheer van Claude Code-skills (lijst, updates, afhankelijkheden, tests, reparatie, back-ups).

Veilig ontwerp:
  * Alles wat iets wijzigt (update, repair, restore, install-official) is standaard een DRY-RUN.
    Pas met --confirm wordt er iets gedaan, en altijd eerst een back-up in ~/.claude/skills-backup/<tijd>/.
  * Officiële skills worden vastgepind op een gecontroleerde commit/tag (manifest.json). Een update toont eerst
    de wijzigingen en verdachte patronen (netwerk, child_process, curl|sh) zodat de gebruiker kan beoordelen.
  * Netwerk wordt alleen gebruikt voor check-updates en update/install-official (git, npm view, pypi.org).
  * ~/.claude/settings.json en hooks worden nooit aangepast.

Gebruik:
  manage.py list [--json]
  manage.py check-updates [--json]
  manage.py deps
  manage.py validate
  manage.py test [skill ...] [--all] [--quick]
  manage.py backup [skill ...]
  manage.py backups
  manage.py restore <tijdstempel> [skill ...] [--confirm]
  manage.py repair <skill> [--source <repo/claude-skills>] [--confirm]
  manage.py update <skill|groep> [--to <ref>] [--source <repo/claude-skills>] [--confirm]
  manage.py install-official <groep> [--confirm]       groep = unslop-anything | hyperframes | remotion
Exitcode: 0 = in orde, 1 = probleem gevonden of actie mislukt, 2 = gebruiksfout.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANIFEST = json.loads((HERE.parent / "manifest.json").read_text())
SKILLS = Path(os.environ.get("CLAUDE_SKILLS_DIR", Path.home() / ".claude" / "skills"))
BACKUPS = Path(os.environ.get("CLAUDE_SKILLS_BACKUP", Path.home() / ".claude" / "skills-backup"))
STUDIO = Path(os.environ.get("STUDIO_HOME", Path.home() / ".claude" / "studio"))
SUSPICIOUS = [
    (r"curl[^\n|]*\|\s*(ba)?sh", "curl | sh"),
    (r"child_process|subprocess\.|execSync|spawnSync|os\.system", "start processen"),
    (r"https?://(?!github\.com|docs\.|www\.remotion|remotion\.dev|hyperframes)[a-z0-9.-]+\.[a-z]{2,}/", "externe URL"),
    (r"settings\.json", "raakt settings.json"),
    (r"(api[_-]?key|secret|token)\s*[:=]", "sleutel/geheim"),
]


def say(msg: str) -> None:
    print(msg, flush=True)


def frontmatter(skill_dir: Path) -> dict:
    f = skill_dir / "SKILL.md"
    if not f.is_file():
        return {}
    txt = f.read_text(encoding="utf-8", errors="replace")
    m = re.match(r"^---\n(.*?)\n---", txt, re.S)
    if not m:
        return {}
    out = {}
    for line in m.group(1).splitlines():
        mm = re.match(r"^([A-Za-z_-]+):\s*(.*)$", line)
        if mm:
            out[mm.group(1)] = mm.group(2).strip().strip('"')
    if "version" not in out:
        v = re.search(r"^\s+version:\s*([\w.-]+)", m.group(1), re.M)
        if v:
            out["version"] = v.group(1)
    return out


def origin(name: str) -> tuple[str, str]:
    for group, meta in MANIFEST["official"].items():
        if name in meta["skills"] or name in meta.get("optional_skills", []):
            return "officieel", group
    if name in MANIFEST["custom"]["skills"]:
        return "eigen", "claude-skills"
    return "overig", "-"


def installed() -> list[Path]:
    if not SKILLS.is_dir():
        return []
    return sorted(p for p in SKILLS.iterdir() if p.is_dir() and not p.name.startswith("."))


def run(cmd, **kw) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, text=True, capture_output=True, **kw)


# ---------------------------------------------------------------- list / validate / deps
def cmd_list(a) -> int:
    rows = []
    for d in installed():
        fm = frontmatter(d)
        kind, group = origin(d.name)
        ver = fm.get("version") or (MANIFEST["official"][group]["version"] if kind == "officieel" else "")
        rows.append({"skill": d.name, "herkomst": kind, "groep": group, "versie": ver,
                     "geldig": bool(fm.get("name") and fm.get("description")),
                     "test": (d / "tests" / "test.sh").is_file()})
    if a.json:
        print(json.dumps(rows, indent=2, ensure_ascii=False))
        return 0
    say(f"{'skill':28} {'herkomst':10} {'groep':16} {'versie':10} geldig test")
    for r in rows:
        say(f"{r['skill']:28} {r['herkomst']:10} {r['groep']:16} {r['versie']:10} {'ja' if r['geldig'] else 'NEE':6} {'ja' if r['test'] else '-'}")
    missing = [s for s in MANIFEST["custom"]["skills"] if not (SKILLS / s).is_dir()]
    for g, meta in MANIFEST["official"].items():
        missing += [s for s in meta["skills"] if not (SKILLS / s).is_dir()]
    say(f"\n{len(rows)} skills in {SKILLS}" + (f"; ontbreekt: {', '.join(missing)}" if missing else "; niets ontbreekt"))
    return 0


def cmd_validate(a) -> int:
    bad = 0
    for d in installed():
        fm = frontmatter(d)
        problems = []
        if not (d / "SKILL.md").is_file():
            problems.append("SKILL.md ontbreekt")
        else:
            if not fm.get("name"):
                problems.append("name ontbreekt")
            elif fm["name"] != d.name:
                problems.append(f"name '{fm['name']}' ≠ map '{d.name}'")
            if not fm.get("description"):
                problems.append("description ontbreekt")
            elif len(fm["description"]) > 1024:
                problems.append("description > 1024 tekens")
            body = (d / "SKILL.md").read_text(encoding="utf-8", errors="replace")
            for ref in re.findall(r"`(scripts/[\w./-]+\.(?:py|mjs|sh|js))`", body):
                if not (d / ref).exists():
                    problems.append(f"verwijst naar ontbrekend {ref}")
        if problems and origin(d.name)[0] == "overig":
            say(f"  ! {d.name} (niet door deze set beheerd, niet aangepast): {'; '.join(problems)}")
        elif problems:
            bad += 1
            say(f"  ✘ {d.name}: {'; '.join(problems)}")
    say(f"beheerde skills: {bad} met problemen")
    return 1 if bad else 0


def _has_py(mod: str) -> bool:
    py = STUDIO / ".venv" / "bin" / "python"
    if not py.exists():
        py = Path(sys.executable)
    return run([str(py), "-c", f"import {mod}"]).returncode == 0


def _has_node(pkg: str) -> bool:
    return (STUDIO / "node_modules" / pkg / "package.json").is_file() or run(["node", "-e", f"require.resolve('{pkg}')"]).returncode == 0


def cmd_deps(a) -> int:
    deps = MANIFEST["deps"]
    miss = 0
    for skill in sorted({*deps["commands"], *deps["python"], *deps["node"]}):
        if not (SKILLS / skill).is_dir():
            continue
        need = [(c, shutil.which(c) is not None, "commando") for c in deps["commands"].get(skill, [])]
        need += [(m, _has_py(m), "python") for m in deps["python"].get(skill, [])]
        need += [(p, _has_node(p), "node") for p in deps["node"].get(skill, [])]
        gaps = [f"{n} ({k})" for n, okk, k in need if not okk]
        miss += bool(gaps)
        say(f"  {'✘' if gaps else '✔'} {skill:22} {'ontbreekt: ' + ', '.join(gaps) if gaps else 'alle afhankelijkheden aanwezig'}")
    if miss:
        say("Herstel: ./install.sh (studio-venv en node_modules) of zie system-check voor systeempakketten.")
    return 1 if miss else 0


# ---------------------------------------------------------------- updates
def _latest_tag(repo: str) -> str | None:
    r = run(["git", "ls-remote", "--tags", "--refs", "--sort=-v:refname", repo], timeout=60)
    if r.returncode != 0:
        return None
    tags = [l.split("refs/tags/")[1] for l in r.stdout.splitlines() if "refs/tags/" in l]
    tags = [t for t in tags if re.match(r"^v?\d+\.\d+\.\d+$", t)]
    return tags[0] if tags else None


def _head(repo: str) -> str | None:
    r = run(["git", "ls-remote", repo, "HEAD"], timeout=60)
    return r.stdout.split()[0] if r.returncode == 0 and r.stdout else None


def _npm_latest(pkg: str) -> str | None:
    r = run(["npm", "view", pkg, "version"], timeout=60)
    return r.stdout.strip() or None if r.returncode == 0 else None


def _pypi_latest(pkg: str) -> str | None:
    try:
        with urllib.request.urlopen(f"https://pypi.org/pypi/{pkg}/json", timeout=30) as f:
            return json.load(f)["info"]["version"]
    except Exception:
        return None


def _installed_py(pkg: str) -> str | None:
    py = STUDIO / ".venv" / "bin" / "python"
    if not py.exists():
        return None
    r = run([str(py), "-c", f"import importlib.metadata as m; print(m.version('{pkg}'))"])
    return r.stdout.strip() if r.returncode == 0 else None


def _installed_npm(pkg: str) -> str | None:
    f = STUDIO / "node_modules" / pkg / "package.json"
    return json.loads(f.read_text())["version"] if f.is_file() else None


def cmd_check_updates(a) -> int:
    report = {"official": [], "npm": [], "pypi": []}
    say("Officiële skills (vastgepind):")
    for g, meta in MANIFEST["official"].items():
        tag = _latest_tag(meta["repo"])
        head = _head(meta["repo"])
        pinned = meta["ref"]
        if pinned.startswith("v"):
            latest, newer = tag, bool(tag and tag != pinned)
        else:
            latest, newer = (head or "?")[:12], bool(head and head != pinned)
        report["official"].append({"group": g, "pinned": pinned, "latest": latest, "update": newer})
        state = "?" if latest in (None, "?") else ("update beschikbaar" if newer else "actueel")
        say(f"  {g:16} vast: {pinned[:12]:12} nieuwste: {str(latest)[:12]:12} → {state}")
    say("npm-pakketten (studio):")
    for p in MANIFEST["packages"]["npm"]:
        lat, cur = _npm_latest(p), _installed_npm(p)
        report["npm"].append({"package": p, "installed": cur, "latest": lat})
        say(f"  {p:22} geïnstalleerd: {cur or '- (per project)':16} nieuwste: {lat or '?'}")
    say("PyPI-pakketten (studio-venv):")
    for p in MANIFEST["packages"]["pypi"]:
        lat, cur = _pypi_latest(p), _installed_py(p)
        report["pypi"].append({"package": p, "installed": cur, "latest": lat})
        say(f"  {p:22} geïnstalleerd: {cur or '-':16} nieuwste: {lat or '?'}")
    say("Er is niets bijgewerkt. Bijwerken: manage.py update <groep> (toont eerst de wijzigingen, daarna --confirm).")
    if a.json:
        Path(a.json).write_text(json.dumps(report, indent=2))
    return 0


# ---------------------------------------------------------------- tests
def cmd_test(a) -> int:
    names = a.skills or ([d.name for d in installed()] if a.all else [])
    if not names:
        say("Geef skill-namen of --all")
        return 2
    fails = 0
    for n in names:
        d = SKILLS / n
        if not d.is_dir():
            say(f"  ✘ {n}: niet geïnstalleerd")
            fails += 1
            continue
        fm = frontmatter(d)
        if not (fm.get("name") and fm.get("description")):
            say(f"  ✘ {n}: ongeldige SKILL.md-frontmatter")
            fails += 1
            continue
        kind, group = origin(n)
        t = d / "tests" / "test.sh"
        if t.is_file() and not a.quick:
            r = subprocess.run(["bash", str(t)], text=True, capture_output=True)
            last = (r.stdout.strip().splitlines() or ["(geen uitvoer)"])[-1]
            say(f"  {'✔' if r.returncode == 0 else '✘'} {n}: {last}")
            fails += r.returncode != 0
        elif kind == "officieel" and MANIFEST["official"][group].get("test") and n == MANIFEST["official"][group]["skills"][0]:
            cmd = [c.replace("{skills}", str(SKILLS)) for c in MANIFEST["official"][group]["test"]]
            r = run(cmd)
            say(f"  {'✔' if r.returncode == 0 else '✘'} {n}: {' '.join(cmd[:2])} … (exit {r.returncode})")
            fails += r.returncode != 0
        else:
            say(f"  ✔ {n}: frontmatter geldig ({'snelle controle' if a.quick else 'geen eigen test'})")
    say(f"{len(names) - fails}/{len(names)} geslaagd")
    return 1 if fails else 0


# ---------------------------------------------------------------- back-ups
def backup(names: list[str], tag: str = "") -> Path | None:
    names = [n for n in names if (SKILLS / n).exists()]
    if not names:
        return None
    dst = BACKUPS / (time.strftime("%Y%m%d-%H%M%S") + (f"-{tag}" if tag else ""))
    dst.mkdir(parents=True, exist_ok=True)
    for n in names:
        shutil.copytree(SKILLS / n, dst / n, symlinks=True, ignore=shutil.ignore_patterns("node_modules"))
    say(f"  ↺ back-up van {len(names)} skill(s): {dst}")
    return dst


def cmd_backup(a) -> int:
    names = a.skills or [d.name for d in installed()]
    return 0 if backup(names, "handmatig") else 1


def cmd_backups(a) -> int:
    if not BACKUPS.is_dir():
        say("Nog geen back-ups.")
        return 0
    for b in sorted(BACKUPS.iterdir()):
        if b.is_dir():
            say(f"  {b.name:28} {', '.join(sorted(p.name for p in b.iterdir() if p.is_dir()))}")
    return 0


def cmd_restore(a) -> int:
    src = BACKUPS / a.stamp
    if not src.is_dir():
        say(f"Back-up {a.stamp} niet gevonden (zie: manage.py backups)")
        return 2
    names = a.skills or sorted(p.name for p in src.iterdir() if p.is_dir())
    missing = [n for n in names if not (src / n).is_dir()]
    if missing:
        say(f"Niet in deze back-up: {', '.join(missing)}")
        return 2
    say(f"Herstel uit {src}: {', '.join(names)}")
    if not a.confirm:
        say("DRY-RUN: er is niets gewijzigd. Voer opnieuw uit met --confirm na toestemming van de gebruiker.")
        return 0
    backup(names, "voor-herstel")
    for n in names:
        if (SKILLS / n).exists():
            shutil.rmtree(SKILLS / n)
        shutil.copytree(src / n, SKILLS / n, symlinks=True)
        say(f"  ✔ {n} hersteld")
    return 0


# ---------------------------------------------------------------- repair / update / install
def _scan(path: Path) -> list[str]:
    hits = []
    for f in path.rglob("*"):
        if f.is_file() and f.suffix in {".js", ".mjs", ".cjs", ".ts", ".py", ".sh", ".ps1"} and "node_modules" not in f.parts:
            txt = f.read_text(encoding="utf-8", errors="replace")
            for rx, label in SUSPICIOUS:
                if re.search(rx, txt, re.I):
                    hits.append(f"{f.relative_to(path)}: {label}")
    return hits


def _custom_source(a) -> Path | None:
    cands = [Path(a.source)] if getattr(a, "source", None) else []
    cands += [HERE.parents[2], Path.cwd() / "claude-skills", Path.cwd()]
    for c in cands:
        if (c / "skills" / "creative-director" / "SKILL.md").is_file():
            return c / "skills"
    return None


def _diff_summary(old: Path, new: Path) -> str:
    """Verschillen tussen twee mappen (pure Python, werkt ook op Windows zonder diff)."""
    import filecmp
    lines: list[str] = []

    def walk(c: filecmp.dircmp, rel: str = "") -> None:
        lines.extend(f"alleen geïnstalleerd: {rel}{n}" for n in c.left_only if n != "node_modules")
        lines.extend(f"nieuw: {rel}{n}" for n in c.right_only if n != "node_modules")
        lines.extend(f"gewijzigd: {rel}{n}" for n in c.diff_files)
        for n, sub in c.subdirs.items():
            if n != "node_modules":
                walk(sub, f"{rel}{n}/")

    walk(filecmp.dircmp(str(old), str(new), ignore=["node_modules", "__pycache__", ".git"]))
    if not lines:
        return "    (geen verschillen)"
    return "\n".join("    " + l for l in lines[:30]) + (f"\n    … en {len(lines) - 30} meer" if len(lines) > 30 else "")


def cmd_repair(a) -> int:
    n = a.skill
    d = SKILLS / n
    fm = frontmatter(d) if d.is_dir() else {}
    problems = []
    if not d.is_dir():
        problems.append("map ontbreekt")
    elif not (fm.get("name") and fm.get("description")):
        problems.append("SKILL.md ontbreekt of heeft ongeldige frontmatter")
    else:
        for ref in re.findall(r"`(scripts/[\w./-]+\.(?:py|mjs|sh|js))`", (d / "SKILL.md").read_text(errors="replace")):
            if not (d / ref).exists():
                problems.append(f"{ref} ontbreekt")
        t = d / "tests" / "test.sh"
        if t.is_file() and not problems:
            r = subprocess.run(["bash", str(t)], text=True, capture_output=True)
            if r.returncode:
                problems.append("zelftest mislukt: " + (r.stdout.strip().splitlines() or [""])[-1])
    if not problems:
        say(f"✔ {n}: geen problemen gevonden")
        return 0
    say(f"✘ {n}: " + "; ".join(problems))
    kind, group = origin(n)
    if kind == "eigen":
        src = _custom_source(a)
        if not src or not (src / n).is_dir():
            say("Bron niet gevonden: geef --source <pad naar claude-skills>")
            return 1
        say(f"Plan: {n} opnieuw kopiëren uit {src / n} (na back-up).")
        if d.is_dir():
            say(_diff_summary(d, src / n))
        if not a.confirm:
            say("DRY-RUN: niets gewijzigd. Bevestig met --confirm na toestemming.")
            return 1
        backup([n], "voor-reparatie")
        if d.exists():
            shutil.rmtree(d)
        shutil.copytree(src / n, d, ignore=shutil.ignore_patterns("node_modules", "out", "dist", "__pycache__"))
        say(f"✔ {n} hersteld uit de bron")
        return 0
    if kind == "officieel":
        say(f"Plan: groep '{group}' opnieuw installeren op de vastgepinde versie {MANIFEST['official'][group]['ref'][:12]}.")
        a.target, a.to = group, None
        return cmd_install_official(a)
    backups = sorted((b for b in BACKUPS.glob("*") if (b / n).is_dir()), reverse=True) if BACKUPS.is_dir() else []
    if backups:
        say(f"Herstelbaar uit back-up: manage.py restore {backups[0].name} {n} --confirm")
    else:
        say("Geen bron of back-up bekend voor deze skill; niets gewijzigd.")
    return 1


def _fetch(repo: str, ref: str, dst: Path) -> bool:
    r = run(["git", "clone", "--quiet", "--filter=blob:none", "--no-checkout", repo, str(dst)], timeout=600)
    if r.returncode:
        say(r.stderr.strip())
        return False
    r = run(["git", "-C", str(dst), "checkout", "--quiet", ref], timeout=600)
    if r.returncode:
        say(r.stderr.strip())
    return r.returncode == 0


def cmd_install_official(a) -> int:
    g = a.target
    if g not in MANIFEST["official"]:
        say(f"Onbekende groep '{g}'. Kies uit: {', '.join(MANIFEST['official'])}")
        return 2
    meta = MANIFEST["official"][g]
    ref = a.to or meta["ref"]
    say(f"{g}: {meta['repo']} @ {ref} (licentie: {meta['license']})")
    say(f"  skills: {', '.join(meta['skills'])}")
    if meta.get("notes"):
        say(f"  let op: {meta['notes']}")
    with tempfile.TemporaryDirectory(prefix=f"skill-{g}-") as tmp:
        repo = Path(tmp) / "repo"
        if not _fetch(meta["repo"], ref, repo):
            return 1
        say(f"  commit: {run(['git', '-C', str(repo), 'rev-parse', 'HEAD']).stdout.strip()}")
        skill_root = repo / "skills" if (repo / "skills").is_dir() else repo
        for s in meta["skills"]:
            new = skill_root / s
            if g == "unslop-anything":
                new = repo / "skills" / s if (repo / "skills" / s).is_dir() else repo
            if (SKILLS / s).is_dir() and new.is_dir():
                say(f"  wijzigingen in {s}:\n{_diff_summary(SKILLS / s, new)}")
        hits = _scan(skill_root if g != "unslop-anything" else repo / "cli")
        say("  review (patronen om te beoordelen):" + ("".join(f"\n    - {h}" for h in hits[:25]) or " geen"))
        if not a.confirm:
            say("DRY-RUN: niets geïnstalleerd. Beoordeel bovenstaande en voer uit met --confirm na toestemming.")
            return 0
        backup(meta["skills"], f"voor-{g}-{ref[:12]}")
        cmd = []
        for c in meta["install"]:
            if c == "{skills}":  # skills-CLI: herhaalde --skill <naam>
                cmd.pop()
                cmd += [x for s in meta["skills"] for x in ("--skill", s)]
            else:
                cmd.append(c)
        env = {**os.environ, **meta.get("env", {})}
        say("  $ " + " ".join(cmd))
        cmd[0] = shutil.which(cmd[0]) or cmd[0]  # npx.cmd / node.exe op Windows
        r = subprocess.run(cmd, cwd=repo, env=env, text=True)
        if r.returncode:
            say(f"✘ installatie mislukt (exit {r.returncode}); herstel met: manage.py backups / restore")
            return 1
    bad = [s for s in meta["skills"] if not frontmatter(SKILLS / s).get("name")]
    say("✔ geïnstalleerd en gevalideerd" if not bad else f"✘ ongeldig na installatie: {', '.join(bad)}")
    if a.to and a.to != meta["ref"]:
        say(f"Werk manifest.json bij naar ref {a.to} als de test slaagt (manage.py test {meta['skills'][0]}).")
    return 1 if bad else 0


def cmd_update(a) -> int:
    t = a.target
    if t in MANIFEST["official"]:
        if not a.to:
            meta = MANIFEST["official"][t]
            a.to = (_latest_tag(meta["repo"]) if meta["ref"].startswith("v") else _head(meta["repo"])) or meta["ref"]
            say(f"Nieuwste versie: {a.to}")
        return cmd_install_official(a)
    kind, group = origin(t)
    if kind == "officieel":
        say(f"{t} hoort bij groep '{group}': manage.py update {group}")
        return 2
    if kind == "eigen":
        src = _custom_source(a)
        if not src:
            say("Bron niet gevonden: geef --source <pad naar claude-skills> (git pull daar eerst)")
            return 1
        say(f"Plan: {t} bijwerken uit {src / t}")
        if (SKILLS / t).is_dir():
            say(_diff_summary(SKILLS / t, src / t))
        if not a.confirm:
            say("DRY-RUN: niets gewijzigd. Voer uit met --confirm na toestemming.")
            return 0
        backup([t], "voor-update")
        if (SKILLS / t).exists():
            shutil.rmtree(SKILLS / t)
        shutil.copytree(src / t, SKILLS / t, ignore=shutil.ignore_patterns("node_modules", "out", "dist", "__pycache__"))
        say(f"✔ {t} bijgewerkt. Test: manage.py test {t}")
        return 0
    say(f"Onbekende skill/groep: {t}")
    return 2


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("list"); s.add_argument("--json", action="store_true"); s.set_defaults(f=cmd_list)
    s = sub.add_parser("check-updates"); s.add_argument("--json"); s.set_defaults(f=cmd_check_updates)
    sub.add_parser("deps").set_defaults(f=cmd_deps)
    sub.add_parser("validate").set_defaults(f=cmd_validate)
    s = sub.add_parser("test"); s.add_argument("skills", nargs="*"); s.add_argument("--all", action="store_true"); s.add_argument("--quick", action="store_true"); s.set_defaults(f=cmd_test)
    s = sub.add_parser("backup"); s.add_argument("skills", nargs="*"); s.set_defaults(f=cmd_backup)
    sub.add_parser("backups").set_defaults(f=cmd_backups)
    s = sub.add_parser("restore"); s.add_argument("stamp"); s.add_argument("skills", nargs="*"); s.add_argument("--confirm", action="store_true"); s.set_defaults(f=cmd_restore)
    s = sub.add_parser("repair"); s.add_argument("skill"); s.add_argument("--source"); s.add_argument("--confirm", action="store_true"); s.set_defaults(f=cmd_repair)
    s = sub.add_parser("update"); s.add_argument("target"); s.add_argument("--to"); s.add_argument("--source"); s.add_argument("--confirm", action="store_true"); s.set_defaults(f=cmd_update)
    s = sub.add_parser("install-official"); s.add_argument("target"); s.add_argument("--to"); s.add_argument("--confirm", action="store_true"); s.set_defaults(f=cmd_install_official)
    a = p.parse_args()
    return a.f(a)


if __name__ == "__main__":
    sys.exit(main())
