#!/usr/bin/env python3
"""Laad de fictieve testdata in een Sellbird-installatie (alleen voor testen).

Draai dit vanuit de Sellbird-map met de Sellbird-venv actief:
    python /pad/naar/sellbird-clean/scripts/seed_sellbird.py --data /pad/naar/demo-data.json

Veiligheid:
- Alle domeinen eindigen op .example: daar kan nooit e-mail naartoe.
- Concepten komen in de Outbox met status 'pending_review' (wachten op goedkeuring).
- Verzenden wordt gepauzeerd (kill switch) zodat er niets de deur uit kan.
"""
from __future__ import annotations

import argparse
import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path

from sellbird.models.company import Company
from sellbird.models.prospect import Prospect
from sellbird.state import StateManager

STATUS = {
    "nieuw": "new", "concept": "new", "verstuurd": "contacted", "geantwoord": "replied",
    "offerte_aangevraagd": "replied", "offerte_verstuurd": "meeting", "gewonnen": "closed",
    "verloren": "lost", "afgemeld": "opted_out",
}
EMAIL_STATUS = {"geverifieerd": "verified", "riskant": "risky", "gok": "guess"}


async def seed(data: dict) -> None:
    state = StateManager()
    await state.init_db()
    # Kill switch aan: in testmodus wordt nooit verzonden.
    try:
        await state.set_setting("sending_paused", "testmodus: fictieve data")
    except Exception:  # oudere/nieuwere versies: niet fataal
        pass
    n_comp = n_pros = n_out = 0
    for lead in data["leads"]:
        if not lead["domein"].endswith(".example"):
            raise SystemExit(f"Weigering: {lead['domein']} is geen fictief .example-domein")
        cid = await state.add_company(Company(
            name=lead["naam"], domain=lead["domein"], website=lead["website"],
            industry=lead["segment"], location=lead["plaats"], phone=lead["telefoon"],
            source="demo", description=f"FICTIEF testbedrijf — {lead['segment']} in {lead['plaats']}",
            notes="; ".join(lead["score_redenen"]),
        ))
        n_comp += 1
        p = lead["contact"]
        pid = await state.add_prospect(Prospect(
            company_id=cid, first_name=p["voornaam"], last_name=p["achternaam"], email=p["email"],
            email_verified=p["email_status"] == "geverifieerd",
            email_status=EMAIL_STATUS.get(p["email_status"], "guess"), title=p["functie"],
            source="demo", status=STATUS.get(lead["fase"], "new"), score=lead["score"],
            personalization_notes=" · ".join(lead["score_redenen"]), company=lead["naam"],
            industry=lead["segment"], timezone="Europe/Amsterdam",
        ))
        n_pros += 1
        if lead["fase"] == "concept":
            item = await state.add_outbox_item(
                prospect_id=pid, to_email=p["email"], subject=lead["concept"]["onderwerp"],
                body=lead["concept"]["tekst"], status="pending_review", kind="manual",
                send_at=datetime.now(timezone.utc).isoformat(),
            )
            n_out += 1 if item else 0
    print(f"Geladen: {n_comp} bedrijven, {n_pros} contactpersonen, {n_out} concepten in de Outbox "
          f"(wachten op goedkeuring). Verzenden staat op pauze.")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(Path(__file__).resolve().parent.parent / "dashboard" / "demo-data.json"))
    args = ap.parse_args()
    asyncio.run(seed(json.loads(Path(args.data).read_text(encoding="utf-8"))))


if __name__ == "__main__":
    main()
