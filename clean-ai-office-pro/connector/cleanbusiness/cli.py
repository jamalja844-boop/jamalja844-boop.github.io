"""CleanAIConnector opdrachtregel.

  CleanAIConnector pair --server https://office.example.nl --code ABCD-EFGH
  CleanAIConnector run                      (dienst: hartslag + wachtrij)
  CleanAIConnector status                   (wat is er geïnstalleerd / aangemeld)
  CleanAIConnector connect codex            (officiële ChatGPT-aanmelding van Codex)
  CleanAIConnector mcp install codex|claude-code|claude-desktop [--yes] [--print]
  CleanAIConnector mcp uninstall codex|claude-code|claude-desktop [--yes]
  CleanAIConnector mcp serve                (wordt door Codex/Claude gestart)
  CleanAIConnector unpair                   (sleutel van deze pc verwijderen)
"""
import argparse
import json
import logging
import platform
import socket
import sys

from . import VERSION, mcp_config, storage
from .api import ApiError, pair
from .detect import detect_all, providers


def _ask(question: str, yes: bool) -> bool:
    if yes:
        return True
    if not sys.stdin or not sys.stdin.isatty():
        print("Geen bevestiging mogelijk; gebruik --yes om toestemming te geven.")
        return False
    return input(f"{question} [j/N] ").strip().lower() in ("j", "ja", "y", "yes")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="CleanAIConnector", description="Koppelt CLEAN BUSINESS PRO aan de AI op deze pc.")
    ap.add_argument("--version", action="version", version=VERSION)
    ap.add_argument("--test", action="store_true", help="Koppeling met de testomgeving (los van de gewone koppeling)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("pair", help="Koppel deze pc met een koppelcode uit AI-instellingen")
    p.add_argument("--server", required=True)
    p.add_argument("--code", required=True)
    sub.add_parser("run", help="Start de connectordienst")
    sub.add_parser("status", help="Toon wat er op deze pc beschikbaar is")
    sub.add_parser("unpair", help="Verwijder de koppelsleutel van deze pc")
    c = sub.add_parser("connect", help="Meld een AI-programma aan via de officiële procedure")
    c.add_argument("target", choices=["codex"])
    m = sub.add_parser("mcp", help="Clean Business MCP Server")
    msub = m.add_subparsers(dest="mcmd", required=True)
    msub.add_parser("serve")
    for name in ("install", "uninstall"):
        x = msub.add_parser(name)
        x.add_argument("target", choices=mcp_config.TARGETS)
        x.add_argument("--yes", action="store_true", help="Toestemming geven zonder vraag")
        x.add_argument("--print", action="store_true", help="Alleen tonen wat er zou veranderen")
    a = ap.parse_args(argv)

    if a.cmd == "mcp" and a.mcmd == "serve":
        logging.basicConfig(level=logging.WARNING, stream=sys.stderr)
        from .mcp_server import serve
        serve()
        return 0

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if a.cmd == "pair":
        try:
            d = pair(a.server, a.code, socket.gethostname(), platform.platform())
        except (ApiError, ValueError) as e:
            print(f"Koppelen mislukt: {e}")
            return 1
        where = storage.save_token(d["token"])
        storage.save_config({"server_url": a.server.rstrip("/"), "connector_id": d["connector_id"]})
        print(f"Gekoppeld (connector {d['connector_id']}). Sleutel opgeslagen in {where}.")
        return 0
    if a.cmd == "unpair":
        storage.delete_token()
        storage.save_config({"connector_id": None})
        print("Koppelsleutel verwijderd van deze pc. Trek de sleutel ook in via AI-instellingen als de pc kwijt is.")
        return 0
    if a.cmd == "status":
        det = detect_all(storage.load_config().get("ollama_url") or "http://localhost:11434")
        print(json.dumps({"server": storage.load_config().get("server_url"), "gekoppeld": bool(storage.get_token()),
                          "providers": providers(det), "detectie": det}, indent=2, ensure_ascii=False))
        return 0
    if a.cmd == "connect":
        from .runners import connect_codex
        r = connect_codex()
        print(r["melding"])
        return 0 if r["ok"] else 1
    if a.cmd == "run":
        from .service import Service
        Service().run_forever()
        return 0
    if a.cmd == "mcp":
        pl = mcp_config.plan(a.target)
        if not pl["ok"]:
            print(pl["melding"])
            return 1
        print(f"Doel: {pl['doel']}\nWijziging ({a.mcmd}):\n{pl['wijziging']}")
        if a.print:
            return 0
        if not _ask("Wilt u deze wijziging uitvoeren?", a.yes):
            print("Niets gewijzigd.")
            return 1
        r = (mcp_config.install if a.mcmd == "install" else mcp_config.uninstall)(a.target)
        print(r["melding"])
        return 0 if r["ok"] else 1
    return 1
