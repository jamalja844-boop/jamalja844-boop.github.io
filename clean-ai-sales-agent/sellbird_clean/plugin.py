"""Clean AI Sales Agent as a Sellbird extension (sellbird.extensions).

Dashboard routes under /api/clean/, a once-a-day back-up and report in the
heartbeat, and the commands `sellbird backup | rapport | grondslag | briefing
| excel | opschonen | vergeet`. The coding agent may read the report and the
quote requests; everything that changes data is yours (sellbird.agent_policy).
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, PlainTextResponse, Response

from sellbird_clean import ops

router = APIRouter(prefix="/api/clean")
MAX_UPLOAD = 10 * 1024 * 1024
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _home():
    from sellbird.workspace_home import current_home
    return current_home()


def _state():
    from sellbird.state import StateManager
    return StateManager(db_path=str(_home().db_path))


def _refuse(message: str, code: int = 400):
    return JSONResponse({"success": False, "message": message}, status_code=code)


def _xlsx(data: bytes, filename: str) -> Response:
    return Response(data, media_type=XLSX,
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/rapport")
async def rapport(uren: int = 24):
    return await ops.daily_report(str(_home().db_path), max(1, min(uren, 24 * 31)))


@router.get("/rapport.md")
async def rapport_md(uren: int = 24):
    report = await ops.daily_report(str(_home().db_path), max(1, min(uren, 24 * 31)))
    return PlainTextResponse(ops.report_markdown(report), media_type="text/markdown",
                             headers={"Content-Disposition": 'attachment; filename="dagrapport.md"'})


@router.get("/offerteaanvragen")
async def offerteaanvragen():
    return await ops.quote_requests(str(_home().db_path))


@router.get("/export/prospects.xlsx")
async def export_prospects(all: bool = False):
    from sellbird.export import export_prospects_csv
    state = _state()
    await state.init_db()
    _, text = await export_prospects_csv(state, include_all=all)
    return _xlsx(ops.csv_text_to_xlsx(text, "Contactpersonen"), "contactpersonen.xlsx")


@router.get("/export/companies.xlsx")
async def export_companies():
    from sellbird.config import load_config
    from sellbird.dashboard import query_db
    from sellbird.register import build_register, to_csv
    text = to_csv(await build_register(query_db, load_config()))
    return _xlsx(ops.csv_text_to_xlsx(text, "Bedrijven"), "bedrijven.xlsx")


@router.post("/import")
async def import_file(request: Request, filename: str = "lijst.csv", check: bool = True):
    """Body: the raw .csv or .xlsx file. Nobody is emailed."""
    from sellbird import importer
    from sellbird.config import load_env
    from sellbird.integrations.email_finder import verify_published_address
    data = await request.body()
    if not data:
        return _refuse("Het bestand is leeg.")
    if len(data) > MAX_UPLOAD:
        return _refuse("Het bestand is groter dan 10 MB.")
    try:
        if filename.lower().endswith((".xlsx", ".xlsm")):
            text = ops.xlsx_to_csv_text(data)
        else:
            text = data.decode("utf-8-sig", errors="replace")
    except Exception as e:
        return _refuse(f"Dit bestand kan niet worden gelezen ({type(e).__name__}).")
    people, problems = importer.read_rows(text)
    if not people:
        return _refuse("; ".join(problems[:3]) or "Geen contactpersonen gevonden.")
    state = _state()
    await state.init_db()
    env = load_env()

    async def verify(email: str) -> str:
        return await verify_published_address(email, env)

    counts = await importer.import_people(state, people, check=verify if check else None)
    return {"success": True, "rows": len(people), "problems": problems[:20], **counts}


@router.get("/backups")
async def backups():
    folder = _home().data_dir / "backups"
    files = sorted(folder.glob("clean-sales-backup-*.zip"), reverse=True) if folder.is_dir() else []
    return [{"name": f.name, "bytes": f.stat().st_size} for f in files]


@router.post("/backup")
async def make_backup():
    home = _home()
    path = await asyncio.to_thread(ops.backup, home.root, home.db_path)
    return {"success": True, "name": path.name}


@router.get("/briefing/{prospect_id}")
async def briefing(prospect_id: str):
    try:
        return PlainTextResponse(await ops.meeting_brief(str(_home().db_path), prospect_id),
                                 media_type="text/markdown")
    except LookupError as e:
        return _refuse(str(e), 404)


@router.get("/grondslag-nodig")
async def grondslag_nodig():
    """Emails the Dutch rules hold, newest first, with who they're for."""
    from sellbird.nl_compliance import BASES, NL_PREFIX
    rows = await ops._rows(
        str(_home().db_path),
        "SELECT o.id, o.prospect_id, o.to_email, o.subject, o.error, p.first_name, p.last_name, p.company "
        "FROM outbox o LEFT JOIN prospects p ON p.id = o.prospect_id "
        "WHERE o.status = 'pending_review' AND o.error LIKE ? ORDER BY o.created_at DESC LIMIT 200",
        (NL_PREFIX + "%",))
    return {"items": rows, "bases": BASES}


@router.post("/grondslag/{prospect_id}")
async def grondslag(prospect_id: str, request: Request):
    from sellbird.nl_compliance import record_basis
    body = await request.json()
    state = _state()
    await state.init_db()
    if await state.get_prospect(prospect_id) is None:
        return _refuse("Onbekende contactpersoon.", 404)
    try:
        await record_basis(state, prospect_id, str(body.get("basis", "")))
    except ValueError as e:
        return _refuse(str(e))
    return {"success": True}


@router.post("/opschonen")
async def opschonen(request: Request):
    body = await request.json() if request.headers.get("content-type", "").startswith("application/json") else {}
    count = await ops.cleanup_invalid(str(_home().db_path), dry_run=bool(body.get("dry_run")))
    return {"success": True, "removed" if not body.get("dry_run") else "would_remove": count}


@router.post("/vergeet")
async def vergeet(request: Request):
    body = await request.json()
    state = _state()
    await state.init_db()
    try:
        n = await ops.forget_person(state, str(body.get("email", "")))
    except ValueError as e:
        return _refuse(str(e))
    return {"success": True, "removed": n}


async def daily_step(ctx) -> None:
    home = _home()
    await ops.daily_tasks(ctx.state, home.root, home.data_dir)


# ── CLI ──

def _run(coro):
    return asyncio.run(coro)


async def _ready_state():
    state = _state()
    await state.init_db()
    return state


def _cmd_backup(parser: argparse.ArgumentParser):
    parser.add_argument("--herstel", metavar="ZIP", help="Zet deze back-up terug (huidige stand wordt eerst bewaard)")

    def run(args):
        home = _home()
        if args.herstel:
            restored = ops.restore(Path(args.herstel), home.root, home.db_path)
            print(f"\n  Teruggezet: {len(restored)} bestanden. Start Sellbird opnieuw.\n")
            return
        print(f"\n  Back-up gemaakt: {ops.backup(home.root, home.db_path)}\n")
    return run


def _cmd_rapport(parser: argparse.ArgumentParser):
    parser.add_argument("--uren", type=int, default=24)

    def run(args):
        report = _run(ops.daily_report(str(_home().db_path), args.uren))
        print(ops.report_markdown(report))
        print(f"  Opgeslagen: {ops.write_report(report, _home().data_dir)}\n")
    return run


def _cmd_grondslag(parser: argparse.ArgumentParser):
    from sellbird.nl_compliance import BASES
    parser.add_argument("email")
    parser.add_argument("basis", choices=sorted(BASES))

    def run(args):
        from sellbird.nl_compliance import record_basis

        async def go():
            state = await _ready_state()
            rows = await ops._rows(state.db_path, "SELECT id FROM prospects WHERE lower(email) = ?",
                                   (args.email.strip().lower(),))
            if not rows:
                print("\n  Geen contactpersoon met dit adres.\n")
                sys.exit(1)
            await record_basis(state, rows[0]["id"], args.basis)
            print(f"\n  Grondslag vastgelegd: {BASES[args.basis]}. Keur de e-mail daarna opnieuw goed.\n")
        _run(go())
    return run


def _cmd_briefing(parser: argparse.ArgumentParser):
    parser.add_argument("email")

    def run(args):
        async def go():
            state = await _ready_state()
            rows = await ops._rows(state.db_path, "SELECT id FROM prospects WHERE lower(email) = ?",
                                   (args.email.strip().lower(),))
            if not rows:
                print("\n  Geen contactpersoon met dit adres.\n")
                sys.exit(1)
            print(await ops.meeting_brief(state.db_path, rows[0]["id"]))
        _run(go())
    return run


def _cmd_excel(parser: argparse.ArgumentParser):
    sub = parser.add_subparsers(dest="richting", required=True)
    imp = sub.add_parser("import", help="Contactpersonen inlezen uit .xlsx of .csv (mailt niemand)")
    imp.add_argument("bestand")
    imp.add_argument("--geen-controle", action="store_true", help="Adressen niet controleren")
    exp = sub.add_parser("export", help="Contactpersonen of bedrijven naar .xlsx")
    exp.add_argument("--wat", choices=("contactpersonen", "bedrijven"), default="contactpersonen")
    exp.add_argument("--alles", action="store_true", help="Ook niet-verifieerde adressen")
    exp.add_argument("--uit", default="")

    def run(args):
        from sellbird import importer
        from sellbird.config import load_config, load_env
        if args.richting == "import":
            path = Path(args.bestand).expanduser()
            if not path.is_file():
                print(f"\n  Bestand niet gevonden: {path}\n")
                sys.exit(1)
            people, problems = importer.read_rows(ops.read_people_file(path))
            for line in problems[:20]:
                print(f"  {line}")
            if not people:
                print("\n  Niets om in te lezen.\n")
                sys.exit(1)

            async def go():
                from sellbird.integrations.email_finder import verify_published_address
                state = await _ready_state()
                env = load_env()

                async def verify(email):
                    return await verify_published_address(email, env)
                return await importer.import_people(state, people, check=None if args.geen_controle else verify)
            counts = _run(go())
            print(f"\n  {counts['added']} van {len(people)} toegevoegd; {counts['already_here']} stonden er al, "
                  f"{counts['never_email']} op de nooit-mailen-lijst, {counts['invalid']} ongeldig.")
            print("  Niemand is gemaild.\n")
            return

        async def collect():
            state = await _ready_state()
            if args.wat == "bedrijven":
                from sellbird.register import build_register, to_csv

                async def q(sql, params=()):
                    return await ops._rows(state.db_path, sql, params)
                return to_csv(await build_register(q, load_config()))
            from sellbird.export import export_prospects_csv
            return (await export_prospects_csv(state, include_all=args.alles))[1]
        out = Path(args.uit or f"{args.wat}.xlsx")
        out.write_bytes(ops.csv_text_to_xlsx(_run(collect()), args.wat.capitalize()))
        print(f"\n  Geëxporteerd naar {out}\n")
    return run


def _cmd_opschonen(parser: argparse.ArgumentParser):
    parser.add_argument("--proef", action="store_true", help="Alleen tellen, niets verwijderen")

    def run(args):
        n = _run(ops.cleanup_invalid(str(_home().db_path), dry_run=args.proef))
        print(f"\n  {'Zou verwijderen' if args.proef else 'Verwijderd'}: {n} ongeldige, nooit gemailde contacten.\n")
    return run


def _cmd_vergeet(parser: argparse.ArgumentParser):
    parser.add_argument("email")

    def run(args):
        async def go():
            return await ops.forget_person(await _ready_state(), args.email)
        n = _run(go())
        print(f"\n  {n} contactpersoon/-personen gewist; het adres staat op de nooit-mailen-lijst.\n")
    return run


def install(registry) -> None:
    registry.add_router(router)
    registry.add_tick_step("clean.daily", daily_step)
    registry.add_agent_route("GET", r"/api/clean/rapport")
    registry.add_agent_route("GET", r"/api/clean/offerteaanvragen")
    for name, configure, help_text in (
        ("backup", _cmd_backup, "Back-up maken of terugzetten (database, configuratie, prompts)"),
        ("rapport", _cmd_rapport, "Dagrapport tonen en opslaan"),
        ("grondslag", _cmd_grondslag, "Grondslag vastleggen voor koude e-mail (NL-regels)"),
        ("briefing", _cmd_briefing, "Voorbereiding voor een afspraak met een contactpersoon"),
        ("excel", _cmd_excel, "Excel-import en -export"),
        ("opschonen", _cmd_opschonen, "Ongeldige, nooit gemailde contacten verwijderen"),
        ("vergeet", _cmd_vergeet, "AVG-verwijderverzoek: persoon wissen en blokkeren"),
    ):
        registry.add_cli_command(name, configure, help=help_text)
