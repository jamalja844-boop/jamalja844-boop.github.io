"""Detecteert welke AI-software op deze pc staat en of die is aangemeld.

Alleen via de officiële opdrachten van die software zelf ('codex login status', 'claude auth status',
de Ollama-API op localhost). Er worden geen bestanden met inloggegevens van andere apps gelezen.
"""
import glob
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import httpx

from . import MCP_NAME

NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0  # CREATE_NO_WINDOW


def run(cmd: list[str], timeout: float = 20, stdin: str | None = None, env: dict | None = None) -> tuple[int, str]:
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, input=stdin, env=env,
                           encoding="utf-8", errors="replace", creationflags=NO_WINDOW)
        return p.returncode, (p.stdout + ("\n" + p.stderr if p.stderr else "")).strip()
    except FileNotFoundError:
        return 127, "niet gevonden"
    except subprocess.TimeoutExpired:
        return 124, "time-out"


def find_codex() -> str | None:
    """Pad naar de echte codex-binary. Bij een npm-installatie (codex.cmd) het meegeleverde codex.exe,
    zodat argumenten niet via cmd.exe hoeven (veiliger en betrouwbaarder op Windows)."""
    p = shutil.which("codex")
    if not p:
        return None
    if p.lower().endswith((".cmd", ".bat", ".ps1")) or (sys.platform != "win32" and os.path.islink(p)):
        name = "codex.exe" if sys.platform == "win32" else "codex"
        base = Path(p).resolve().parent
        for anc in [base, *base.parents][:6]:
            root = anc if anc.name == "node_modules" else anc / "node_modules"
            hits = [h for h in glob.glob(str(root / "@openai" / "codex*" / "vendor" / "**" / name), recursive=True)
                    if os.path.isfile(h)]
            if hits:
                return hits[0]
    return p


def find_claude() -> str | None:
    return shutil.which("claude")


def claude_desktop_config() -> Path | None:
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming")) / "Claude"
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support" / "Claude"
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "Claude"
    return base / "claude_desktop_config.json" if base.is_dir() else None


def codex_login_kind(codex: str) -> tuple[str, str]:
    """('chatgpt'|'api_key'|'none'|'onbekend', tekst). API-sleutel-aanmelding wordt geweigerd."""
    rc, out = run([codex, "login", "status"])
    out = "\n".join(l for l in out.splitlines() if not l.startswith("WARNING:")).strip()
    low = out.lower()
    if "not logged in" in low or (rc != 0 and "logged in" not in low):
        return "none", out[:300]
    if "chatgpt" in low:
        return "chatgpt", out[:300]
    if "api key" in low or "api-key" in low or "apikey" in low:
        return "api_key", out[:300]
    return "onbekend", out[:300]


def detect_codex() -> dict:
    exe = find_codex()
    if not exe:
        return {"installed": False, "melding": "Codex CLI niet gevonden. Installeer de officiële Codex CLI van OpenAI."}
    _, ver = run([exe, "--version"])
    kind, txt = codex_login_kind(exe)
    rc, mcp = run([exe, "mcp", "get", MCP_NAME])
    return {"installed": True, "path": exe, "version": ver.splitlines()[0][:80] if ver else "", "login": kind,
            "login_tekst": txt, "mcp_ingesteld": rc == 0,
            "bruikbaar": kind == "chatgpt",
            "melding": {"chatgpt": "Aangemeld met ChatGPT-account.",
                        "api_key": "Codex is aangemeld met een API-sleutel. Dat gebruikt betaald API-tegoed en wordt hier niet gebruikt. "
                                   "Meld af ('codex logout') en meld aan met uw ChatGPT-account.",
                        "none": "Niet aangemeld. Klik op 'Verbinden met Codex' om aan te melden met uw ChatGPT-account.",
                        "onbekend": "Aanmeldstatus onduidelijk; controleer met 'codex login status'."}[kind]}


def detect_claude_code() -> dict:
    exe = find_claude()
    if not exe:
        return {"installed": False, "melding": "Claude Code niet gevonden (optioneel)."}
    _, ver = run([exe, "--version"])
    rc, out = run([exe, "auth", "status"])
    logged = None
    method = None
    try:
        d = json.loads(out)
        logged, method = d.get("loggedIn"), d.get("authMethod")
    except ValueError:
        logged = rc == 0
    rc2, _ = run([exe, "mcp", "get", MCP_NAME])
    return {"installed": True, "path": exe, "version": ver.splitlines()[0][:80] if ver else "", "logged_in": logged,
            "auth_method": method, "mcp_ingesteld": rc2 == 0,
            "melding": "Claude Code kan de Clean Business-functies gebruiken via MCP wanneer u zelf met Claude Code werkt. "
                       "CLEAN BUSINESS PRO start Claude niet automatisch (niet toegestaan met een Claude-abonnement)."}


def detect_claude_desktop() -> dict:
    cfg = claude_desktop_config()
    if not cfg:
        return {"installed": False, "melding": "Claude Desktop niet gevonden (optioneel)."}
    entry = False
    if cfg.exists():
        try:
            entry = MCP_NAME in (json.loads(cfg.read_text(encoding="utf-8") or "{}").get("mcpServers") or {})
        except (OSError, ValueError):
            entry = False
    return {"installed": True, "config": str(cfg), "mcp_ingesteld": entry,
            "melding": "Gebruik de Clean Business-functies in de officiële Claude Desktop-app (na herstart)."}


def detect_ollama(url: str = "http://localhost:11434") -> dict:
    try:
        r = httpx.get(url.rstrip("/") + "/api/tags", timeout=3)
        r.raise_for_status()
        models = [m.get("name") for m in r.json().get("models", [])]
        return {"installed": True, "url": url, "models": models, "bruikbaar": bool(models),
                "melding": "Ollama draait lokaal." if models else "Ollama draait, maar er is nog geen model (bijv. 'ollama pull qwen3')."}
    except Exception:  # noqa: BLE001
        return {"installed": bool(shutil.which("ollama")), "url": url, "models": [], "bruikbaar": False,
                "melding": "Ollama niet bereikbaar op deze pc (optioneel)."}


def detect_all(ollama_url: str = "http://localhost:11434") -> dict:
    return {"codex": detect_codex(), "claude_code": detect_claude_code(), "claude_desktop": detect_claude_desktop(),
            "ollama": detect_ollama(ollama_url)}


def providers(det: dict) -> list[str]:
    out = []
    if det.get("codex", {}).get("bruikbaar"):
        out.append("codex")
    if det.get("ollama", {}).get("bruikbaar"):
        out.append("ollama")
    return out
