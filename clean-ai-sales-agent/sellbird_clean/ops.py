"""Clean AI Sales Agent: the work Sellbird itself doesn't ship.

Excel import/export, back-ups, the daily report, meeting briefs, cleaning up
invalid contacts and the AVG erasure request. No model calls, no network:
everything here reads and writes the local database and files, so it is safe
to run every cycle.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import sqlite3
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import aiosqlite

logger = logging.getLogger("sellbird_clean")

KEEP_BACKUPS = 30
DAILY_KEY = "clean:daily_done"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _since(hours: int) -> str:
    return (_now() - timedelta(hours=hours)).strftime("%Y-%m-%d %H:%M:%S")


# ── Excel ──

def xlsx_to_csv_text(data: bytes) -> str:
    """The first sheet of an .xlsx as CSV text, for the CSV importer."""
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    ws = wb.worksheets[0]
    buf = io.StringIO()
    writer = csv.writer(buf)
    for row in ws.iter_rows(values_only=True):
        if row is None or all(v in (None, "") for v in row):
            continue
        writer.writerow(["" if v is None else str(v).strip() for v in row])
    wb.close()
    return buf.getvalue()


def csv_text_to_xlsx(text: str, title: str = "Export") -> bytes:
    """CSV text as an .xlsx workbook: bold header, frozen first row, filters."""
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.utils import get_column_letter
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]
    rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
    for row in rows:
        # A cell starting with = + - @ would run as a formula in Excel.
        ws.append([("'" + v) if v[:1] in ("=", "+", "-", "@") else v for v in row])
    if rows:
        for cell in ws[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="13517C")
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        for i, header in enumerate(rows[0], start=1):
            width = max([len(header)] + [len(r[i - 1]) for r in rows[1:200] if len(r) >= i])
            ws.column_dimensions[get_column_letter(i)].width = min(max(width + 2, 10), 60)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def read_people_file(path: Path) -> str:
    """CSV text from a .csv or .xlsx file."""
    if path.suffix.lower() in (".xlsx", ".xlsm"):
        return xlsx_to_csv_text(path.read_bytes())
    from sellbird.textio import read_user_text
    return read_user_text(path)


# ── Back-ups ──

def backup(root: Path, db_path: Path, dest: Path | None = None, keep: int = KEEP_BACKUPS) -> Path:
    """A zip with a consistent copy of the database (SQLite's online backup,
    safe while Sellbird runs) and the editable config, prompts and skills.
    .env is left out: secrets stay where they are (keychain and .env)."""
    dest = dest or db_path.parent / "backups"
    dest.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H%M%S_%f")
    target = dest / f"clean-sales-backup-{stamp}.zip"
    snapshot = dest / f".snapshot-{stamp}.db"
    try:
        if db_path.exists():
            src = sqlite3.connect(str(db_path))
            dst = sqlite3.connect(str(snapshot))
            with dst:
                src.backup(dst)
            src.close()
            dst.close()
        with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
            if snapshot.exists():
                z.write(snapshot, "data/sellbird.db")
            for name in ("sellbird.local.yaml", "sellbird.yaml"):
                if (root / name).exists():
                    z.write(root / name, name)
            for folder in ("prompts", "skills"):
                for f in sorted((root / folder).glob("*.md")) if (root / folder).is_dir() else []:
                    z.write(f, f"{folder}/{f.name}")
    finally:
        snapshot.unlink(missing_ok=True)
    old = sorted(dest.glob("clean-sales-backup-*.zip"))
    for f in old[:-keep] if keep > 0 else []:
        f.unlink(missing_ok=True)
    return target


def restore(zip_path: Path, root: Path, db_path: Path) -> list[str]:
    """Put a back-up back. The current database and config are first saved as
    a back-up of their own, so a restore can itself be undone."""
    with zipfile.ZipFile(zip_path) as z:
        names = z.namelist()
        bad = [n for n in names if n.startswith("/") or ".." in Path(n).parts]
        if bad or "data/sellbird.db" not in names:
            raise ValueError("Dit is geen geldige back-up van Clean AI Sales Agent.")
        backup(root, db_path)
        restored = []
        for n in names:
            target = db_path if n == "data/sellbird.db" else root / n
            if n != "data/sellbird.db" and not (n.endswith(".yaml") or n.endswith(".md")):
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(z.read(n))
            restored.append(n)
    return restored


# ── Daily report ──

async def _rows(db_path: str, sql: str, params: tuple = ()) -> list[dict]:
    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        try:
            async with db.execute(sql, params) as cur:
                return [dict(r) for r in await cur.fetchall()]
        except aiosqlite.OperationalError as e:   # a table an old database doesn't have yet
            logger.warning("rapport: %s", e)
            return []


async def _count(db_path: str, sql: str, params: tuple = ()) -> int:
    rows = await _rows(db_path, sql, params)
    return int(next(iter(rows[0].values()))) if rows else 0


async def quote_requests(db_path: str, hours: int = 24 * 30) -> list[dict]:
    """Offerteaanvragen: one row per person, newest first."""
    rows = await _rows(db_path, "SELECT details_json, created_at FROM actions "
                       "WHERE action_type = 'quote_request' AND created_at >= ? "
                       "ORDER BY created_at DESC", (_since(hours),))
    seen, out = set(), []
    for r in rows:
        try:
            d = json.loads(r["details_json"] or "{}")
        except ValueError:
            continue
        if d.get("prospect_id") in seen:
            continue
        seen.add(d.get("prospect_id"))
        out.append({"prospect_id": d.get("prospect_id", ""), "email": d.get("email", ""),
                    "company": d.get("company", ""), "text": d.get("text", ""),
                    "at": r["created_at"]})
    return out


async def daily_report(db_path: str, hours: int = 24) -> dict:
    """What happened in the last ``hours``, and what waits for you."""
    since = _since(hours)
    numbers = {
        "bedrijven_gevonden": await _count(db_path, "SELECT COUNT(*) FROM companies WHERE created_at >= ?", (since,)),
        "contacten_gevonden": await _count(db_path, "SELECT COUNT(*) FROM prospects WHERE created_at >= ?", (since,)),
        "adressen_geverifieerd": await _count(
            db_path, "SELECT COUNT(*) FROM prospects WHERE created_at >= ? AND email_status = 'verified'", (since,)),
        "emails_verzonden": await _count(
            db_path, "SELECT COUNT(*) FROM outbox WHERE status = 'sent' AND sent_at >= ?", (since,)),
        "wacht_op_goedkeuring": await _count(
            db_path, "SELECT COUNT(*) FROM outbox WHERE status = 'pending_review'"),
        "reacties_ontvangen": await _count(
            db_path, "SELECT COUNT(*) FROM processed_replies WHERE processed_at >= ?", (since,)),
        "afmeldingen": await _count(
            db_path, "SELECT COUNT(*) FROM suppressions WHERE created_at >= ?", (since,)),
        "gesprekken_voor_u": await _count(
            db_path, "SELECT COUNT(*) FROM conversations WHERE status = 'needs_human'"),
    }
    quotes = [q for q in await quote_requests(db_path, hours)]
    numbers["offerteaanvragen"] = len(quotes)
    soon = (_now() + timedelta(days=7)).strftime("%Y-%m-%d %H:%M:%S")
    meetings = await _rows(
        db_path,
        "SELECT m.id, m.prospect_id, m.starts_at, m.note, p.first_name, p.last_name, p.company, p.email "
        "FROM meetings m LEFT JOIN prospects p ON p.id = m.prospect_id "
        "WHERE m.status = 'booked' AND (m.starts_at IS NULL OR m.starts_at <= ?) "
        "ORDER BY m.starts_at", (soon,))
    return {"periode_uren": hours, "gemaakt_op": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "cijfers": numbers, "offerteaanvragen": quotes, "afspraken": meetings}


LABELS = {
    "bedrijven_gevonden": "Nieuwe bedrijven gevonden",
    "contacten_gevonden": "Nieuwe contactpersonen",
    "adressen_geverifieerd": "Waarvan e-mailadres geverifieerd",
    "emails_verzonden": "E-mails verzonden",
    "wacht_op_goedkeuring": "E-mails die op uw goedkeuring wachten",
    "reacties_ontvangen": "Reacties ontvangen",
    "offerteaanvragen": "Offerteaanvragen",
    "afmeldingen": "Afmeldingen en blokkades",
    "gesprekken_voor_u": "Gesprekken die u zelf moet oppakken",
}


def report_markdown(report: dict) -> str:
    lines = [f"# Dagrapport Clean AI Sales Agent, {report['gemaakt_op']}", "",
             f"Afgelopen {report['periode_uren']} uur:", ""]
    lines += [f"- {LABELS[k]}: **{v}**" for k, v in report["cijfers"].items()]
    lines += ["", "## Offerteaanvragen", ""]
    lines += [f"- {q['company'] or q['email']} ({q['email']}): {q['text'][:200]}"
              for q in report["offerteaanvragen"]] or ["- Geen nieuwe offerteaanvragen."]
    lines += ["", "## Afspraken komende 7 dagen", ""]
    lines += [f"- {m.get('starts_at') or 'tijd nog niet vastgelegd'}: "
              f"{' '.join(x for x in (m.get('first_name'), m.get('last_name')) if x)} "
              f"({m.get('company') or m.get('email') or ''})"
              for m in report["afspraken"]] or ["- Geen afspraken gepland."]
    return "\n".join(lines) + "\n"


def write_report(report: dict, data_dir: Path) -> Path:
    folder = data_dir / "rapporten"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"dagrapport-{datetime.now():%Y-%m-%d}.md"
    path.write_text(report_markdown(report), encoding="utf-8")
    return path


# ── Meeting brief ──

async def meeting_brief(db_path: str, prospect_id: str) -> str:
    """Everything known about one person, for preparing a site visit."""
    people = await _rows(db_path, "SELECT * FROM prospects WHERE id = ?", (prospect_id,))
    if not people:
        raise LookupError("Onbekende contactpersoon.")
    p = people[0]
    company = (await _rows(db_path, "SELECT * FROM companies WHERE id = ?", (p.get("company_id") or "",))
               or [{}])[0]
    convos = await _rows(db_path, "SELECT thread_json, intent, stage FROM conversations WHERE prospect_id = ? "
                         "ORDER BY updated_at DESC LIMIT 1", (prospect_id,))
    meetings = await _rows(db_path, "SELECT starts_at, note FROM meetings WHERE prospect_id = ? "
                           "ORDER BY created_at DESC LIMIT 1", (prospect_id,))
    name = " ".join(x for x in (p.get("first_name"), p.get("last_name")) if x) or p.get("email", "")
    lines = [f"# Voorbereiding afspraak: {name}", "",
             f"- Bedrijf: {p.get('company') or company.get('name') or 'onbekend'}",
             f"- Functie: {p.get('title') or 'onbekend'}",
             f"- E-mail: {p.get('email') or '-'} ({p.get('email_status') or 'niet gecontroleerd'})",
             f"- Telefoon: {p.get('phone') or company.get('phone') or '-'}",
             f"- Website: {company.get('website') or company.get('domain') or '-'}",
             f"- Locatie: {company.get('location') or '-'}",
             f"- Branche: {p.get('industry') or company.get('industry') or '-'}"]
    if meetings:
        lines.append(f"- Afspraak: {meetings[0].get('starts_at') or 'tijd nog niet vastgelegd'}"
                     + (f" ({meetings[0]['note']})" if meetings[0].get("note") else ""))
    if p.get("personalization_notes"):
        lines += ["", "## Wat we over hen weten", "", p["personalization_notes"]]
    if convos:
        try:
            thread = json.loads(convos[0]["thread_json"] or "[]")
        except ValueError:
            thread = []
        lines += ["", f"## Gesprek (fase: {convos[0].get('stage') or '-'})", ""]
        for m in thread[-6:]:
            who = "Zij" if m.get("sender") == "prospect" else "Wij"
            lines.append(f"**{who}:** {(m.get('content') or '').strip()[:800]}")
            lines.append("")
    lines += ["", "## Checklist locatiebezoek", "",
              "- [ ] Adres en contactpersoon ter plaatse bevestigd",
              "- [ ] Type pand, aantal m² en verdiepingen",
              "- [ ] Ruimtes: kantoren, sanitair, kantine/pantry, entree, trappenhuis",
              "- [ ] Vloertypes en glas (binnen/buiten, hoogte)",
              "- [ ] Gewenste frequentie en tijden (voor/na kantoortijd)",
              "- [ ] Sleutel- of toegangsregeling en alarm",
              "- [ ] Huidige schoonmaker en wat beter moet",
              "- [ ] Gewenste startdatum en wie de offerte goedkeurt"]
    return "\n".join(lines) + "\n"


# ── Cleaning up and AVG ──

async def cleanup_invalid(db_path: str, dry_run: bool = False) -> int:
    """Remove contacts whose address doesn't exist and who were never emailed.
    Contacted people are kept: their history is the record of what was sent."""
    where = ("email_status = 'invalid' AND COALESCE(status, 'new') = 'new' "
             "AND id NOT IN (SELECT prospect_id FROM outbox WHERE status = 'sent') "
             "AND id NOT IN (SELECT prospect_id FROM conversations WHERE prospect_id IS NOT NULL)")
    count = await _count(db_path, f"SELECT COUNT(*) FROM prospects WHERE {where}")
    if count and not dry_run:
        async with aiosqlite.connect(db_path) as db:
            await db.execute("PRAGMA foreign_keys = ON")
            await db.execute(f"DELETE FROM outbox WHERE status != 'sent' AND prospect_id IN "
                             f"(SELECT id FROM prospects WHERE {where})")
            await db.execute(f"DELETE FROM prospects WHERE {where}")
            await db.commit()
    return count


async def forget_person(state, email: str) -> int:
    """AVG art. 17: erase a person and keep only their address on the
    never-email list, so they are never found and emailed again."""
    email = (email or "").strip().lower()
    if "@" not in email:
        raise ValueError("Geef een e-mailadres op.")
    await state.add_suppression("address", email, reason="manual", source="AVG-verwijderverzoek")
    ids = [r["id"] for r in await _rows(state.db_path, "SELECT id FROM prospects WHERE lower(email) = ?", (email,))]
    async with aiosqlite.connect(state.db_path) as db:
        for pid in ids:
            for table in ("outbox", "conversations", "meetings", "stage_events", "consents", "texts", "leads"):
                try:
                    await db.execute(f"DELETE FROM {table} WHERE prospect_id = ?", (pid,))
                except aiosqlite.OperationalError:
                    pass   # a table this database doesn't have yet
            await db.execute("DELETE FROM settings WHERE key LIKE ?", (f"%{pid}%",))
            await db.execute("DELETE FROM prospects WHERE id = ?", (pid,))
        # The activity log can hold the address and their words (quote requests, replies).
        await db.execute("DELETE FROM actions WHERE lower(details_json) LIKE ?", (f'%"{email}"%',))
        await db.commit()
    await state.log_action("avg_erasure", "you", {"people": len(ids)})
    return len(ids)


# ── Once a day, from the heartbeat ──

async def daily_tasks(state, root: Path, data_dir: Path) -> dict:
    """Back-up + report, at most once per calendar day."""
    today = datetime.now().strftime("%Y-%m-%d")
    if await state.get_setting(DAILY_KEY) == today:
        return {}
    done = {"backup": str(backup(root, Path(state.db_path))),
            "report": str(write_report(await daily_report(state.db_path), data_dir))}
    await state.set_setting(DAILY_KEY, today)
    logger.info("Clean: dagelijkse back-up en rapport gemaakt (%s).", done)
    return done
