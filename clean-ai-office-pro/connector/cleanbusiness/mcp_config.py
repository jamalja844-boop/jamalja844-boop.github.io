"""MCP-configuratie toevoegen aan / verwijderen uit Codex, Claude Code en Claude Desktop.

Regels:
- Alleen na toestemming (CLI: bevestiging of --yes; dashboard: de knop die de directeur aanklikt).
- Alleen ons eigen item 'clean_business'; andere servers en instellingen blijven ongemoeid.
- Bestaat er al een ANDER item met dezelfde naam, dan wordt geweigerd.
- Codex en Claude Code via hun eigen officiële opdracht ('codex mcp add', 'claude mcp add');
  Claude Desktop via het JSON-bestand, met reservekopie.
- De koppelsleutel komt NIET in deze configuratie: de MCP-server haalt hem uit de beveiligde opslag.
"""
import json
import shutil
import sys
import time
from pathlib import Path

from . import MCP_NAME, TEST
from .detect import claude_desktop_config, find_claude, find_codex, run

TARGETS = ("codex", "claude-code", "claude-desktop")


def server_command() -> list[str]:
    """Hoe Codex/Claude onze MCP-server starten."""
    args = [*(["--test"] if TEST else []), "mcp", "serve"]
    if getattr(sys, "frozen", False):  # CleanAIConnector.exe (PyInstaller)
        return [sys.executable, *args]
    return [sys.executable, "-m", "cleanbusiness", *args]


def plan(target: str) -> dict:
    cmd = server_command()
    if target == "codex":
        exe = find_codex()
        if not exe:
            return {"ok": False, "melding": "Codex CLI niet gevonden"}
        return {"ok": True, "doel": "Codex (CLI, IDE-extensie en Codex-app delen ~/.codex/config.toml)",
                "opdracht": [exe, "mcp", "add", MCP_NAME, "--", *cmd],
                "wijziging": f"[mcp_servers.{MCP_NAME}] command = {cmd[0]!r}, args = {cmd[1:]!r}"}
    if target == "claude-code":
        exe = find_claude()
        if not exe:
            return {"ok": False, "melding": "Claude Code niet gevonden"}
        return {"ok": True, "doel": "Claude Code (gebruikersniveau)",
                "opdracht": [exe, "mcp", "add", "-s", "user", MCP_NAME, "--", *cmd],
                "wijziging": f"MCP-server '{MCP_NAME}' (scope user) -> {' '.join(cmd)}"}
    if target == "claude-desktop":
        cfg = claude_desktop_config()
        if not cfg:
            return {"ok": False, "melding": "Claude Desktop niet gevonden"}
        return {"ok": True, "doel": f"Claude Desktop ({cfg})", "bestand": str(cfg),
                "wijziging": json.dumps({"mcpServers": {MCP_NAME: {"command": cmd[0], "args": cmd[1:]}}}, indent=1)}
    return {"ok": False, "melding": f"Onbekend doel {target}"}


def _same_cmd(entry: dict, cmd: list[str]) -> bool:
    return entry.get("command") == cmd[0] and list(entry.get("args") or []) == cmd[1:]


def install(target: str) -> dict:
    p = plan(target)
    if not p["ok"]:
        return p
    cmd = server_command()
    if target in ("codex", "claude-code"):
        exe = p["opdracht"][0]
        rc, existing = run([exe, "mcp", "get", MCP_NAME])
        if rc == 0:
            if " ".join(cmd[1:]) in existing and cmd[0] in existing:
                return {**p, "gewijzigd": False, "melding": "Al ingesteld; niets gewijzigd."}
            return {**p, "ok": False, "gewijzigd": False,
                    "melding": f"Er bestaat al een andere MCP-server met de naam '{MCP_NAME}'. Niets gewijzigd. "
                               f"Verwijder die eerst zelf als u hem wilt vervangen."}
        rc, out = run(p["opdracht"], timeout=60)
        return {**p, "ok": rc == 0, "gewijzigd": rc == 0, "uitvoer": out[-1000:],
                "melding": "Toegevoegd. Start Codex/Claude Code opnieuw om de functies te zien." if rc == 0 else "Toevoegen mislukt"}
    cfg = Path(p["bestand"])
    data = {}
    if cfg.exists():
        raw = cfg.read_text(encoding="utf-8")
        try:
            data = json.loads(raw) if raw.strip() else {}
        except ValueError:
            return {**p, "ok": False, "gewijzigd": False,
                    "melding": "claude_desktop_config.json is geen geldige JSON. Niets gewijzigd; herstel het bestand eerst."}
    servers = data.setdefault("mcpServers", {})
    if MCP_NAME in servers:
        if _same_cmd(servers[MCP_NAME], cmd):
            return {**p, "gewijzigd": False, "melding": "Al ingesteld; niets gewijzigd."}
        return {**p, "ok": False, "gewijzigd": False,
                "melding": f"Er bestaat al een ander item '{MCP_NAME}' in Claude Desktop. Niets gewijzigd."}
    backup = None
    if cfg.exists():
        backup = cfg.with_name(f"{cfg.name}.backup-{time.strftime('%Y%m%d-%H%M%S')}")
        shutil.copy2(cfg, backup)
    servers[MCP_NAME] = {"command": cmd[0], "args": cmd[1:]}
    tmp = cfg.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(cfg)
    return {**p, "gewijzigd": True, "reservekopie": str(backup) if backup else None,
            "melding": "Toegevoegd. Sluit Claude Desktop volledig af en start opnieuw."}


def uninstall(target: str) -> dict:
    cmd = server_command()
    if target in ("codex", "claude-code"):
        exe = find_codex() if target == "codex" else find_claude()
        if not exe:
            return {"ok": False, "melding": "Programma niet gevonden"}
        rc, existing = run([exe, "mcp", "get", MCP_NAME])
        if rc != 0:
            return {"ok": True, "gewijzigd": False, "melding": "Niet ingesteld; niets gewijzigd."}
        if cmd[0] not in existing:
            return {"ok": False, "gewijzigd": False, "melding": f"'{MCP_NAME}' is niet door CleanAIConnector gemaakt; niets gewijzigd."}
        args = [exe, "mcp", "remove", MCP_NAME] + (["-s", "user"] if target == "claude-code" else [])
        rc, out = run(args, timeout=60)
        return {"ok": rc == 0, "gewijzigd": rc == 0, "uitvoer": out[-500:], "melding": "Verwijderd." if rc == 0 else "Verwijderen mislukt"}
    cfg = claude_desktop_config()
    if not cfg or not cfg.exists():
        return {"ok": True, "gewijzigd": False, "melding": "Niet ingesteld; niets gewijzigd."}
    try:
        data = json.loads(cfg.read_text(encoding="utf-8") or "{}")
    except ValueError:
        return {"ok": False, "gewijzigd": False, "melding": "claude_desktop_config.json is geen geldige JSON; niets gewijzigd."}
    entry = (data.get("mcpServers") or {}).get(MCP_NAME)
    if not entry:
        return {"ok": True, "gewijzigd": False, "melding": "Niet ingesteld; niets gewijzigd."}
    if not _same_cmd(entry, cmd):
        return {"ok": False, "gewijzigd": False, "melding": f"'{MCP_NAME}' is niet door CleanAIConnector gemaakt; niets gewijzigd."}
    backup = cfg.with_name(f"{cfg.name}.backup-{time.strftime('%Y%m%d-%H%M%S')}")
    shutil.copy2(cfg, backup)
    del data["mcpServers"][MCP_NAME]
    tmp = cfg.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(cfg)
    return {"ok": True, "gewijzigd": True, "reservekopie": str(backup), "melding": "Verwijderd. Start Claude Desktop opnieuw."}
