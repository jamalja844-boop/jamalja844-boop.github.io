# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Verzenden van goedgekeurde rapporten en systeemberichten.

Route 1 (aanbevolen): via de API van CLEAN SMTP PRO (instelling 'mail.smtp_pro_url' + API-sleutel).
Route 2: rechtstreeks via een SMTP-account dat de beheerder zelf instelt.
Er wordt nooit automatisch verzonden: een OutgoingMail staat als 'concept' tot een bevoegde gebruiker verzendt.
"""
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

import httpx
from sqlalchemy.orm import Session

from .audit import get_setting
from .config import COMPANY
from .crypto import decrypt_str, load_bytes
from .db import now
from .models import OutgoingMail, StoredFile

DEFAULT = {"route": "uit", "smtp_pro_url": "", "smtp_pro_key": None, "host": "", "port": 587, "security": "starttls",
           "username": "", "password": None, "from_email": "", "from_name": COMPANY["name"]}


def mail_settings(db: Session) -> dict:
    return get_setting(db, "mail", DEFAULT)


def send(db: Session, mail: OutgoingMail, approver: str) -> OutgoingMail:
    cfg = mail_settings(db)
    files = []
    for a in mail.attachments or []:
        f = db.get(StoredFile, a.get("file_id"))
        if f:
            files.append((a.get("filename") or f.filename, f.mime, load_bytes(f.path)))
    mail.approved_by = approver
    try:
        if cfg["route"] == "smtp_pro":
            key = decrypt_str(cfg.get("smtp_pro_key"))
            if not cfg.get("smtp_pro_url") or not key:
                raise RuntimeError("Koppeling met CLEAN SMTP PRO is niet ingesteld")
            import base64
            r = httpx.post(cfg["smtp_pro_url"].rstrip("/") + "/api/v1/send", headers={"X-API-Key": key}, timeout=30, json={
                "to": [x.strip() for x in mail.to.split(",") if x.strip()], "subject": mail.subject, "text": mail.body,
                "transactional": True, "ref": mail.ref,
                "attachments": [{"filename": n, "mime": m, "content_b64": base64.b64encode(d).decode()} for n, m, d in files]})
            if r.status_code >= 300:
                raise RuntimeError(f"CLEAN SMTP PRO weigerde: {r.status_code} {r.text[:300]}")
            mail.via = "CLEAN SMTP PRO"
        elif cfg["route"] == "smtp":
            if not cfg.get("host") or not cfg.get("from_email"):
                raise RuntimeError("SMTP-server of afzender niet ingesteld")
            msg = EmailMessage()
            msg["From"] = formataddr((cfg.get("from_name") or COMPANY["name"], cfg["from_email"]))
            msg["To"] = mail.to
            msg["Subject"] = mail.subject
            msg["Message-ID"] = make_msgid(domain=cfg["from_email"].split("@")[-1])
            msg.set_content(mail.body)
            for n, m, d in files:
                maintype, _, subtype = m.partition("/")
                msg.add_attachment(d, maintype=maintype, subtype=subtype or "octet-stream", filename=n)
            port, sec = int(cfg.get("port") or 587), cfg.get("security", "starttls")
            ctx = ssl.create_default_context()
            if sec == "ssl":
                s = smtplib.SMTP_SSL(cfg["host"], port, context=ctx, timeout=30)
            else:
                s = smtplib.SMTP(cfg["host"], port, timeout=30)
                if sec == "starttls":
                    s.starttls(context=ctx)
            with s:
                if cfg.get("username"):
                    s.login(cfg["username"], decrypt_str(cfg.get("password")) or "")
                s.send_message(msg)
            mail.via = f"SMTP {cfg['host']}"
        else:
            raise RuntimeError("Verzenden staat uit. Stel bij Instellingen > E-mail een route in.")
        mail.status, mail.error, mail.sent_at = "verzonden", "", now()
    except Exception as e:  # noqa: BLE001
        mail.status, mail.error = "mislukt", str(e)[:1000]
    db.commit()
    return mail
