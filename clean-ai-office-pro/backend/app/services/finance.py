"""AI Debiteurenbeheerder: openstaande facturen, vervaldata, herinneringen, betalingen uit bankafschriften."""
import re
from datetime import date

from sqlalchemy.orm import Session

from ..core import get_setting, log, today
from ..models import Approval, Customer, Invoice, Payment
from .documents import eur


# Facturen die (nog) niet verstuurd zijn tellen niet mee als debiteur
NOT_SENT = ("concept", "wacht_op_goedkeuring")


def refresh_status(db: Session) -> None:
    t = today()
    for inv in db.query(Invoice).filter(Invoice.status.in_(["open", "deels_betaald", "vervallen"])).all():
        if abs(inv.paid_amount) >= abs(inv.amount_incl) - 0.01 and inv.paid_amount * inv.amount_incl >= 0:
            inv.status = "betaald"
        elif inv.due_date < t:
            inv.status = "vervallen"
        elif inv.paid_amount > 0:
            inv.status = "deels_betaald"
    db.commit()


def settle_credit(db: Session, credit: Invoice) -> None:
    """Verrekent een verstuurde creditfactuur met de oorspronkelijke factuur, zodat die niet open blijft staan."""
    if credit.amount_incl >= 0 or not credit.reference:
        return
    orig = db.query(Invoice).filter_by(number=credit.reference, customer_id=credit.customer_id).first()
    if not orig:
        return
    amount = round(min(orig.amount_incl - orig.paid_amount, credit.paid_amount - credit.amount_incl), 2)
    if amount <= 0:
        return
    for inv, part in ((orig, amount), (credit, -amount)):
        db.add(Payment(invoice_id=inv.id, amount=part, date=today(), source="verrekening", matched=True,
                       reference=f"Verrekening {credit.number} met {orig.number}"))
        inv.paid_amount = round(inv.paid_amount + part, 2)
    db.flush()
    refresh_status(db)


def overview(db: Session) -> dict:
    refresh_status(db)
    t = today()
    rows = db.query(Invoice).filter(Invoice.status.notin_(("betaald",) + NOT_SENT)).all()
    buckets = {"niet_vervallen": 0.0, "1-30": 0.0, "31-60": 0.0, "60+": 0.0}
    items = []
    for inv in rows:
        open_amt = round(inv.amount_incl - inv.paid_amount, 2)
        days = (t - inv.due_date).days
        b = "niet_vervallen" if days <= 0 else "1-30" if days <= 30 else "31-60" if days <= 60 else "60+"
        buckets[b] += open_amt
        items.append({**inv.to_dict(), "customer": db.get(Customer, inv.customer_id).name, "open": open_amt,
                      "dagen_vervallen": max(days, 0)})
    return {"totaal_open": round(sum(i["open"] for i in items), 2), "ouderdom": {k: round(v, 2) for k, v in buckets.items()},
            "facturen": sorted(items, key=lambda i: -i["dagen_vervallen"])}


def reminder_text(inv: Invoice, customer: Customer, level: int) -> tuple[str, str]:
    open_amt = eur(inv.amount_incl - inv.paid_amount)
    if level == 1:
        subj = f"Herinnering factuur {inv.number}"
        body = (f"Beste {customer.contact_name or 'heer/mevrouw'},\n\nVolgens onze administratie staat factuur {inv.number} "
                f"van {inv.invoice_date:%d-%m-%Y} ({open_amt}) nog open; de vervaldatum was {inv.due_date:%d-%m-%Y}. "
                "Mogelijk is de betaling al onderweg; dan kunt u dit bericht als niet verzonden beschouwen.\n\n"
                "Met vriendelijke groet,\nAdministratie Clean Schoonmaakbedrijf B.V.")
    elif level == 2:
        subj = f"Tweede herinnering factuur {inv.number}"
        body = (f"Beste {customer.contact_name or 'heer/mevrouw'},\n\nOndanks onze eerdere herinnering hebben wij de betaling "
                f"van factuur {inv.number} ({open_amt}) nog niet ontvangen. Wij verzoeken u het bedrag binnen 14 dagen over "
                "te maken of contact met ons op te nemen als er iets niet klopt.\n\nMet vriendelijke groet,\n"
                "Administratie Clean Schoonmaakbedrijf B.V.")
    else:
        subj = f"Aanmaning factuur {inv.number}"
        body = (f"Beste {customer.contact_name or 'heer/mevrouw'},\n\nFactuur {inv.number} ({open_amt}) is ondanks "
                "herhaalde herinneringen nog niet voldaan. Wij verzoeken u het openstaande bedrag binnen 14 dagen na "
                "dagtekening van deze aanmaning te betalen. Daarna zijn wij genoodzaakt verdere stappen te overwegen, "
                "waarbij wettelijke incassokosten in rekening kunnen worden gebracht.\n\nMet vriendelijke groet,\n"
                "Administratie Clean Schoonmaakbedrijf B.V.")
    return subj, body


def due_reminders(db: Session) -> list[tuple[Invoice, Customer, int, int]]:
    """Facturen waarvoor nu een herinnering kan: (factuur, klant, niveau, dagen te laat)."""
    refresh_status(db)
    cfg = get_setting(db, "debiteuren")
    steps = cfg["herinnering_na_dagen"]
    t = today()
    due = []
    pending = {a.payload.get("invoice_id") for a in db.query(Approval).filter_by(status="in_afwachting").all()}
    for inv in db.query(Invoice).filter(Invoice.status == "vervallen", Invoice.amount_incl > 0).all():
        days = (t - inv.due_date).days
        level = sum(1 for s in steps if days >= s)
        if level <= inv.reminders_sent or inv.id in pending:
            continue
        level = min(inv.reminders_sent + 1, 3)
        cust = db.get(Customer, inv.customer_id)
        if not cust.email:
            continue
        due.append((inv, cust, level, days))
    return due


def propose_reminders(db: Session, actor: str = "debiteuren", only: list[int] | None = None) -> list[int]:
    created = []
    for inv, cust, level, days in due_reminders(db):
        if only is not None and inv.id not in only:
            continue
        subj, body = reminder_text(inv, cust, level)
        a = Approval(action_type="email_send", requested_by="debiteuren", title=f"{subj} aan {cust.name}",
                     summary=f"{days} dagen over vervaldatum, open {eur(inv.amount_incl - inv.paid_amount)}",
                     payload={"to": cust.email, "subject": subj, "body": body, "invoice_id": inv.id,
                              "reminder_level": level, "kind": "herinnering"})
        db.add(a)
        db.flush()
        created.append(a.id)
    db.commit()
    if created:
        log(db, actor, "herinneringen_voorgesteld", details={"aantal": len(created)})
    return created


def register_payment(db: Session, amount: float, pay_date: date, reference: str, counterparty: str = "",
                     source: str = "handmatig") -> Payment:
    p = Payment(amount=amount, date=pay_date, reference=reference[:300], counterparty=counterparty[:200], source=source)
    m = re.search(r"\b(F\d{4}-\d{3,5})\b", reference.upper())
    inv = db.query(Invoice).filter_by(number=m.group(1)).first() if m else None
    if not inv:
        cands = [i for i in db.query(Invoice).filter(Invoice.status.notin_(("betaald",) + NOT_SENT)).all()
                 if abs((i.amount_incl - i.paid_amount) - amount) < 0.01]
        inv = cands[0] if len(cands) == 1 else None
    if inv:
        p.invoice_id, p.matched = inv.id, True
        inv.paid_amount = round(inv.paid_amount + amount, 2)
    db.add(p)
    db.commit()
    refresh_status(db)
    return p


def import_camt053(db: Session, xml_bytes: bytes) -> dict:
    """Importeert een CAMT.053-bankafschrift. Verwerking en controle op dubbele regels: services/bank.py."""
    from .bank import import_statement
    r = import_statement(db, xml_bytes, "bankafschrift", "debiteuren")
    return {**r, "niet_gekoppeld": r["nieuw"] - r["gekoppeld"]}
