"""Uitvoeren van een opdracht uit de wachtrij met de AI op deze pc.

Codex: de officiële Codex CLI ('codex exec') met het eigen ChatGPT-abonnement van de gebruiker.
- Alleen als 'codex login status' een ChatGPT-aanmelding meldt; met API-sleutel wordt geweigerd
  (geen betaalde API-fallback). OPENAI_API_KEY/CODEX_API_KEY worden uit de omgeving gehaald.
- Geïsoleerd: --ignore-user-config (geen andere MCP-servers/plug-ins), --ephemeral, alleen-lezen
  sandbox in een lege tijdelijke map, en alleen de Clean Business-functies die deze AI-medewerker mag.
- Inloggegevens van Codex worden door Codex zelf beheerd; deze connector leest ze niet.

Ollama: lokaal model via http://localhost:11434 met dezelfde functies (tool calling).
"""
import json
import os
import sys
import tempfile
from pathlib import Path

import httpx

from . import MCP_NAME
from .api import ApiError, Client
from .detect import codex_login_kind, find_codex, run
from .mcp_config import server_command
from .storage import config_dir

CODEX_TIMEOUT = 600


class RunError(RuntimeError):
    pass


def toml_str(s: str) -> str:
    return json.dumps(str(s))  # JSON-string is een geldige TOML basic string


def toml_list(items: list[str]) -> str:
    return "[" + ",".join(toml_str(i) for i in items) + "]"


def codex_args(exe: str, cmd: dict, workdir: str, out_file: str) -> list[str]:
    srv = server_command()
    env = {"CLEAN_COMMAND_ID": str(cmd["id"]), "CLEAN_CONFIG_DIR": str(config_dir())}
    env_toml = "{" + ",".join(f"{k}={toml_str(v)}" for k, v in env.items()) + "}"
    pre = f"mcp_servers.{MCP_NAME}"
    args = [exe, "exec", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--sandbox", "read-only",
            "-C", workdir, "--output-last-message", out_file,
            "-c", f"{pre}.command={toml_str(srv[0])}",
            "-c", f"{pre}.args={toml_list(srv[1:])}",
            "-c", f"{pre}.env={env_toml}",
            "-c", f"{pre}.enabled_tools={toml_list(cmd['tools'])}",
            # Onze functies kunnen niets versturen/definitief maken (afgedwongen op de server); daarom mogen ze zonder
            # extra vraag draaien. De echte controle zit in het Goedkeuringscentrum.
            "-c", f'{pre}.default_tools_approval_mode="approve"',
            "-c", f"{pre}.startup_timeout_sec=30",
            "-c", f"{pre}.tool_timeout_sec=180"]
    if cmd.get("model"):
        args += ["-m", cmd["model"]]
    return args + ["-"]


def prompt_for(cmd: dict) -> str:
    return (f"{cmd['instructions']}\n\nBeschikbare functies (MCP-server '{MCP_NAME}'): {', '.join(cmd['tools']) or 'geen'}.\n"
            "Gebruik geen shell-opdrachten en lees geen bestanden; werk alleen met deze functies.\n\n"
            f"Opdracht van de gebruiker:\n{cmd['text']}")


def run_codex(cmd: dict) -> str:
    exe = find_codex()
    if not exe:
        raise RunError("Codex CLI niet gevonden op deze pc")
    kind, txt = codex_login_kind(exe)
    if kind != "chatgpt":
        raise RunError("Codex is niet aangemeld met een ChatGPT-account (" + txt[:120] + "). "
                       "Er wordt geen API-sleutel of betaalde API gebruikt.")
    env = {k: v for k, v in os.environ.items() if k not in ("OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL")}
    with tempfile.TemporaryDirectory(prefix="cleanbusiness-") as tmp:
        out = str(Path(tmp) / "antwoord.txt")
        work = Path(tmp) / "werk"
        work.mkdir()
        rc, log = run(codex_args(exe, cmd, str(work), out), timeout=CODEX_TIMEOUT, stdin=prompt_for(cmd), env=env)
        answer = Path(out).read_text(encoding="utf-8").strip() if Path(out).exists() else ""
    if rc == 124:
        raise RunError("Codex reageerde niet binnen 10 minuten")
    if rc != 0 and not answer:
        low = log.lower()
        if "usage limit" in low or "rate limit" in low or "limit reached" in low:
            raise RunError("Gebruikslimiet van uw ChatGPT-abonnement bereikt; probeer later opnieuw. " + log[-300:])
        raise RunError(f"Codex gaf een fout (code {rc}): {log[-600:]}")
    return answer or "(Codex gaf geen antwoord)"


def run_ollama(cmd: dict, client: Client, url: str = "http://localhost:11434", default_model: str = "") -> tuple[str, list]:
    model = cmd.get("model") or default_model
    if not model:
        tags = httpx.get(url + "/api/tags", timeout=5).json().get("models", [])
        if not tags:
            raise RunError("Geen Ollama-model geïnstalleerd")
        model = tags[0]["name"]
    tools = client.tools(cmd["id"])["tools"]
    spec = [{"type": "function", "function": {"name": t["name"], "description": t["description"],
                                              "parameters": t["input_schema"]}} for t in tools]
    messages = [{"role": "system", "content": cmd["instructions"]}, {"role": "user", "content": cmd["text"]}]
    calls = []
    for _ in range(10):
        r = httpx.post(url + "/api/chat", timeout=300,
                       json={"model": model, "messages": messages, "tools": spec, "stream": False})
        if r.status_code >= 400:
            raise RunError(f"Ollama-fout: {r.text[:300]}")
        msg = r.json().get("message", {})
        messages.append(msg)
        tcs = msg.get("tool_calls") or []
        if not tcs:
            return (msg.get("content") or "").strip() or "(geen antwoord)", calls
        for tc in tcs:
            fn = tc.get("function", {})
            name, args = fn.get("name"), fn.get("arguments") or {}
            if isinstance(args, str):
                try:
                    args = json.loads(args)
                except ValueError:
                    args = {}
            try:
                res = client.call(name, args, cmd["id"])
                content = json.dumps(res, ensure_ascii=False, default=str)[:12000]
            except ApiError as e:
                content = f"FOUT {e.status}: {e.detail}"
            calls.append(name)
            messages.append({"role": "tool", "tool_name": name, "content": content})
    return "Gestopt na 10 stappen zonder eindantwoord.", calls


def connect_codex() -> dict:
    """Start de officiële aanmelding van Codex (browser, ChatGPT-account). Nooit met API-sleutel."""
    exe = find_codex()
    if not exe:
        return {"ok": False, "melding": "Codex CLI niet gevonden. Installeer eerst de officiële Codex CLI."}
    kind, txt = codex_login_kind(exe)
    if kind == "chatgpt":
        return {"ok": True, "melding": "Codex is al aangemeld met een ChatGPT-account.", "status": txt}
    if kind == "api_key":
        return {"ok": False, "melding": "Codex is aangemeld met een API-sleutel. Meld eerst af met 'codex logout' en klik opnieuw.",
                "status": txt}
    flags = 0x00000010 if sys.platform == "win32" else 0  # CREATE_NEW_CONSOLE: zichtbaar venster
    import subprocess
    try:
        subprocess.run([exe, "login"], timeout=300, creationflags=flags)
    except subprocess.TimeoutExpired:
        pass
    kind, txt = codex_login_kind(exe)
    return {"ok": kind == "chatgpt", "status": txt,
            "melding": "Aangemeld met ChatGPT-account." if kind == "chatgpt" else "Aanmelding niet voltooid. Probeer opnieuw."}
