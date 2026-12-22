"""CLEAN SMTP PRO - start met:  uvicorn app.main:app --port 8110"""
from pathlib import Path

from .core import hooks
from .core.models import StoredFile
from .core.factory import create_app
from .models import Campaign, Event, Message, SenderDomain, SmtpAccount, WebhookDelivery
from .routers import accounts, api_v1, contacts, content, messages, public, reports
from .sender import process_queue, start_due_campaigns
from .webhooks import deliver_pending


@hooks.retention("berichtinhoud", "Inhoud (tekst/HTML) van verzonden berichten; status en tijdstippen blijven", 90)
def _purge_content(db, cutoff):
    return (db.query(Message).filter(Message.finished_at < cutoff, Message.html != "")
            .update({"html": "", "text": "", "to_name": ""}, synchronize_session=False))


@hooks.retention("berichten", "Berichtgegevens (ontvanger, onderwerp, status) en gebeurtenissen", 730)
def _purge_messages(db, cutoff):
    n = db.query(Event).filter(Event.ts < cutoff).delete()
    return n + db.query(Message).filter(Message.finished_at < cutoff).delete()


@hooks.retention("bijlagen", "Bijlagen van berichten via de API", 30)
def _purge_attachments(db, cutoff):
    from .core.files import remove_file
    n = 0
    for f in db.query(StoredFile).filter(StoredFile.owner_type == "bijlage", StoredFile.category == "api", StoredFile.created_at < cutoff):
        remove_file(db, f, commit=False)
        n += 1
    return n


@hooks.retention("webhook_leveringen", "Logboek webhook-leveringen", 30)
def _purge_deliveries(db, cutoff):
    return db.query(WebhookDelivery).filter(WebhookDelivery.created_at < cutoff).delete()


def _status_accounts(db):
    accs = db.query(SmtpAccount).filter_by(active=True).all()
    ok = [a for a in accs if a.last_test_ok]
    return {"naam": "SMTP-accounts", "ok": bool(ok),
            "detail": f"{len(accs)} actief, {len(ok)} met geslaagde verbindingstest" if accs else
            "Nog geen SMTP-account. Voeg er een toe bij Accounts (eigen mailserver of bestaand mailaccount)."}


def _status_domains(db):
    doms = db.query(SenderDomain).all()
    good = [d for d in doms if all(((d.check_result or {}).get(k) or {}).get("ok") for k in ("spf", "dkim", "dmarc"))]
    return {"naam": "Afzenderdomeinen (SPF/DKIM/DMARC)", "ok": bool(doms) and len(good) == len(doms),
            "detail": f"{len(good)} van {len(doms)} domeinen volledig in orde" if doms else "Nog geen domein toegevoegd"}


def _status_queue(db):
    n = db.query(Message).filter(Message.status.in_(["wachtrij", "uitgesteld"])).count()
    return {"naam": "Wachtrij", "ok": True, "detail": f"{n} berichten wachten; open campagnes: "
                                                      f"{db.query(Campaign).filter_by(status='verzenden').count()}"}


def _status_public_url(db):
    from .config import settings as cfg
    url = (cfg.public_url or "").lower()
    local = any(h in url for h in ("localhost", "127.0.0.1", "0.0.0.0"))
    return {"naam": "Openbaar adres (afmeldlink)", "ok": not local and url.startswith("https://"),
            "detail": f"PUBLIC_URL = {cfg.public_url}" + (" – niet bereikbaar voor ontvangers; zet PUBLIC_URL in backend/.env "
                                                          "op het internetadres van deze server" if local else
                                                          "" if url.startswith("https://") else " – gebruik bij voorkeur HTTPS")}


hooks.STATUS_CHECKS += [_status_accounts, _status_domains, _status_queue, _status_public_url]


def _jobs(scheduler):
    scheduler.every(30, "Wachtrij verzenden")(process_queue)
    scheduler.every(60, "Geplande campagnes starten")(start_due_campaigns)
    scheduler.every(60, "Webhooks afleveren")(deliver_pending)


WEB = Path(__file__).resolve().parent.parent / "web"
app = create_app([accounts.router, contacts.router, content.router, messages.router, reports.router, api_v1.router, public.router],
                 WEB, [_jobs])
