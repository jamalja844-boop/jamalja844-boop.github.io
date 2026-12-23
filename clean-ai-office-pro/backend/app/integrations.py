"""Koppelingen met externe diensten via officiële API's.

Authenticatie:
- Google (Gmail, Calendar, Drive): OAuth 2.0 authorization code flow, refresh token versleuteld opgeslagen.
- Microsoft (Outlook, Excel/OneDrive): OAuth 2.0 via Microsoft identity platform + Microsoft Graph.
- WhatsApp Business: Meta WhatsApp Cloud API (permanent access token + phone number id).
- WordPress: REST API met applicatiewachtwoord.
- Metricool: API-token (alleen beschikbaar in betaalde Metricool-abonnementen).
- OpenAI / Claude / Ollama: zie llm.py.

Veiligheid: zolang DRY_RUN=true (standaard) of een koppeling niet actief is, wordt een externe actie
alleen gesimuleerd en gelogd. Externe acties worden uitsluitend aangeroepen vanuit het Goedkeuringscentrum.
"""
import base64
import json
import secrets
import time
from email.message import EmailMessage
from pathlib import Path
from urllib.parse import urlencode

import httpx
from sqlalchemy.orm import Session

from .config import settings
from .core import get_setting, log, put_setting
from .models import Integration
from .security import get_secret, set_secret

GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
MS_AUTH = "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize"
MS_TOKEN = "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"
GRAPH = "https://graph.microsoft.com/v1.0"

CATALOG = {
    "gmail": {"name": "Gmail", "auth": "google", "scopes": ["https://www.googleapis.com/auth/gmail.send",
                                                            "https://www.googleapis.com/auth/gmail.readonly"],
              "secrets": ["google_client_id", "google_client_secret"]},
    "google_calendar": {"name": "Google Calendar", "auth": "google",
                        "scopes": ["https://www.googleapis.com/auth/calendar.events"],
                        "secrets": ["google_client_id", "google_client_secret"]},
    "google_drive": {"name": "Google Drive", "auth": "google", "scopes": ["https://www.googleapis.com/auth/drive.file"],
                     "secrets": ["google_client_id", "google_client_secret"]},
    "outlook": {"name": "Microsoft Outlook", "auth": "microsoft",
                "scopes": ["offline_access", "Mail.Send", "Mail.Read", "Calendars.ReadWrite"],
                "secrets": ["ms_client_id", "ms_client_secret"]},
    "excel": {"name": "Microsoft Excel (OneDrive)", "auth": "microsoft", "scopes": ["offline_access", "Files.ReadWrite"],
              "secrets": ["ms_client_id", "ms_client_secret"],
              "note": "Excel-exports werken altijd lokaal (.xlsx). Deze koppeling uploadt ze daarnaast naar OneDrive."},
    "whatsapp": {"name": "WhatsApp Business API", "auth": "token",
                 "secrets": ["whatsapp_token", "whatsapp_app_secret", "whatsapp_verify_token"], "config": ["phone_number_id"],
                 "note": "Ontvangen: stel bij Meta de webhook in op <uw https-adres>/api/whatsapp/webhook. Berichten buiten het 24-uursvenster vereisen een door Meta goedgekeurde template."},
    "wordpress": {"name": "WordPress", "auth": "token", "secrets": ["wordpress_app_password"],
                  "config": ["site_url", "username"]},
    "metricool": {"name": "Metricool", "auth": "token", "secrets": ["metricool_token"], "config": ["user_id", "blog_id"],
                  "note": "Metricool-API vereist een abonnement met API-toegang. Controleer de endpoint-documentatie van Metricool."},
    "openai": {"name": "OpenAI API", "auth": "token", "secrets": ["openai_api_key"]},
    "claude": {"name": "Claude API (Anthropic)", "auth": "token", "secrets": ["anthropic_api_key"]},
    "ollama": {"name": "Lokale AI via Ollama", "auth": "none", "config": ["ollama_url"]},
}


def ensure_rows(db: Session) -> None:
    for key, meta in CATALOG.items():
        if not db.get(Integration, key):
            db.add(Integration(key=key, name=meta["name"], config={}))
    db.commit()


def is_live(db: Session, key: str) -> bool:
    i = db.get(Integration, key)
    return bool(i and i.enabled and i.status == "gekoppeld") and not settings.dry_run


def _set_status(db: Session, key: str, status: str, msg: str) -> None:
    i = db.get(Integration, key)
    i.status, i.last_message = status, msg[:500]
    from .models import now
    i.last_check = now()
    db.commit()


# ------------------------------------------------------------------ OAuth

def oauth_start(db: Session, key: str, redirect_uri: str) -> str:
    meta = CATALOG[key]
    state = secrets.token_urlsafe(24)
    put_setting(db, f"oauth_state_{state}", {"key": key, "ts": time.time(), "redirect_uri": redirect_uri})
    if meta["auth"] == "google":
        cid = get_secret(db, "google_client_id")
        if not cid:
            raise ValueError("Stel eerst google_client_id en google_client_secret in (Google Cloud Console).")
        return GOOGLE_AUTH + "?" + urlencode({"client_id": cid, "redirect_uri": redirect_uri, "response_type": "code",
                                              "scope": " ".join(meta["scopes"]), "access_type": "offline",
                                              "prompt": "consent", "state": state})
    if meta["auth"] == "microsoft":
        cid = get_secret(db, "ms_client_id")
        if not cid:
            raise ValueError("Stel eerst ms_client_id en ms_client_secret in (Microsoft Entra app-registratie).")
        tenant = get_setting(db, "microsoft").get("tenant", "common")
        return MS_AUTH.format(tenant=tenant) + "?" + urlencode({"client_id": cid, "redirect_uri": redirect_uri,
                                                                "response_type": "code", "scope": " ".join(meta["scopes"]),
                                                                "state": state})
    raise ValueError("Deze koppeling gebruikt geen OAuth")


def oauth_callback(db: Session, state: str, code: str) -> str:
    st = get_setting(db, f"oauth_state_{state}")
    if not st or time.time() - st.get("ts", 0) > 900:
        raise ValueError("Ongeldige of verlopen OAuth-status")
    key = st["key"]
    meta = CATALOG[key]
    if meta["auth"] == "google":
        r = httpx.post(GOOGLE_TOKEN, timeout=20, data={
            "code": code, "client_id": get_secret(db, "google_client_id"),
            "client_secret": get_secret(db, "google_client_secret"), "redirect_uri": st["redirect_uri"],
            "grant_type": "authorization_code"})
    else:
        tenant = get_setting(db, "microsoft").get("tenant", "common")
        r = httpx.post(MS_TOKEN.format(tenant=tenant), timeout=20, data={
            "code": code, "client_id": get_secret(db, "ms_client_id"), "client_secret": get_secret(db, "ms_client_secret"),
            "redirect_uri": st["redirect_uri"], "grant_type": "authorization_code", "scope": " ".join(meta["scopes"])})
    r.raise_for_status()
    tok = r.json()
    if tok.get("refresh_token"):
        set_secret(db, f"{key}_refresh_token", tok["refresh_token"])
    i = db.get(Integration, key)
    i.enabled = True
    db.commit()
    _set_status(db, key, "gekoppeld", "OAuth-koppeling voltooid")
    log(db, "it", "koppeling_gemaakt", details={"koppeling": key})
    return key


def _access_token(db: Session, key: str) -> str:
    meta = CATALOG[key]
    rt = get_secret(db, f"{key}_refresh_token")
    if not rt:
        raise RuntimeError(f"{meta['name']} is niet gekoppeld (geen refresh token)")
    if meta["auth"] == "google":
        r = httpx.post(GOOGLE_TOKEN, timeout=20, data={"client_id": get_secret(db, "google_client_id"),
                                                       "client_secret": get_secret(db, "google_client_secret"),
                                                       "refresh_token": rt, "grant_type": "refresh_token"})
    else:
        tenant = get_setting(db, "microsoft").get("tenant", "common")
        r = httpx.post(MS_TOKEN.format(tenant=tenant), timeout=20, data={
            "client_id": get_secret(db, "ms_client_id"), "client_secret": get_secret(db, "ms_client_secret"),
            "refresh_token": rt, "grant_type": "refresh_token", "scope": " ".join(meta["scopes"])})
    r.raise_for_status()
    d = r.json()
    if d.get("refresh_token"):
        set_secret(db, f"{key}_refresh_token", d["refresh_token"])
    return d["access_token"]


# ------------------------------------------------------------------ test

def test(db: Session, key: str) -> dict:
    i = db.get(Integration, key)
    try:
        if key in ("gmail",):
            r = httpx.get("https://gmail.googleapis.com/gmail/v1/users/me/profile", timeout=20,
                          headers={"Authorization": f"Bearer {_access_token(db, key)}"})
        elif key == "google_calendar":
            r = httpx.get("https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1", timeout=20,
                          headers={"Authorization": f"Bearer {_access_token(db, key)}"})
        elif key == "google_drive":
            r = httpx.get("https://www.googleapis.com/drive/v3/about?fields=user", timeout=20,
                          headers={"Authorization": f"Bearer {_access_token(db, key)}"})
        elif key in ("outlook", "excel"):
            r = httpx.get(f"{GRAPH}/me", timeout=20, headers={"Authorization": f"Bearer {_access_token(db, key)}"})
        elif key == "whatsapp":
            pid = i.config.get("phone_number_id")
            tok = get_secret(db, "whatsapp_token")
            if not (pid and tok):
                raise RuntimeError("phone_number_id en whatsapp_token zijn vereist")
            r = httpx.get(f"https://graph.facebook.com/v21.0/{pid}", timeout=20, headers={"Authorization": f"Bearer {tok}"})
        elif key == "wordpress":
            site, user = i.config.get("site_url"), i.config.get("username")
            pw = get_secret(db, "wordpress_app_password")
            if not (site and user and pw):
                raise RuntimeError("site_url, username en wordpress_app_password zijn vereist")
            r = httpx.get(f"{site.rstrip('/')}/wp-json/wp/v2/users/me", timeout=20, auth=(user, pw))
        elif key == "metricool":
            tok = get_secret(db, "metricool_token")
            if not tok:
                raise RuntimeError("metricool_token is vereist")
            r = httpx.get("https://app.metricool.com/api/admin/simpleProfiles", timeout=20,
                          params={"userToken": tok, "userId": i.config.get("user_id")})
        elif key == "openai":
            tok = get_secret(db, "openai_api_key")
            if not tok:
                raise RuntimeError("openai_api_key is vereist")
            r = httpx.get("https://api.openai.com/v1/models", timeout=20, headers={"Authorization": f"Bearer {tok}"})
        elif key == "claude":
            tok = get_secret(db, "anthropic_api_key")
            if not tok:
                raise RuntimeError("anthropic_api_key is vereist")
            r = httpx.get("https://api.anthropic.com/v1/models", timeout=20,
                          headers={"x-api-key": tok, "anthropic-version": "2023-06-01"})
        elif key == "ollama":
            url = i.config.get("ollama_url") or get_setting(db, "llm")["ollama_url"]
            r = httpx.get(f"{url.rstrip('/')}/api/tags", timeout=10)
        else:
            raise RuntimeError("Onbekende koppeling")
        r.raise_for_status()
        _set_status(db, key, "gekoppeld", f"Test geslaagd (HTTP {r.status_code})")
        return {"ok": True, "bericht": f"Test geslaagd (HTTP {r.status_code})"}
    except Exception as e:
        _set_status(db, key, "fout", str(e))
        return {"ok": False, "bericht": str(e)[:300]}


# ------------------------------------------------------------------ acties

def _sim(kind: str, data: dict) -> dict:
    return {"verzonden": False, "simulatie": True, "reden": "DRY_RUN actief of koppeling niet actief", "soort": kind,
            **{k: v for k, v in data.items() if k in ("to", "subject", "phone")}}


def send_email(db: Session, to: str, subject: str, body: str, attachments: list[str] | None = None) -> dict:
    provider = "gmail" if is_live(db, "gmail") else "outlook" if is_live(db, "outlook") else None
    if not provider:
        return _sim("email", {"to": to, "subject": subject})
    if provider == "gmail":
        msg = EmailMessage()
        msg["To"], msg["Subject"] = to, subject
        msg.set_content(body)
        for a in attachments or []:
            p = Path(a)
            if p.exists():
                msg.add_attachment(p.read_bytes(), maintype="application", subtype="octet-stream", filename=p.name)
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
        r = httpx.post("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", timeout=30,
                       headers={"Authorization": f"Bearer {_access_token(db, 'gmail')}"}, json={"raw": raw})
        r.raise_for_status()
        return {"verzonden": True, "via": "gmail", "id": r.json().get("id"), "to": to}
    message = {"subject": subject, "body": {"contentType": "Text", "content": body},
               "toRecipients": [{"emailAddress": {"address": to}}], "attachments": []}
    for a in attachments or []:
        p = Path(a)
        if p.exists():
            message["attachments"].append({"@odata.type": "#microsoft.graph.fileAttachment", "name": p.name,
                                           "contentBytes": base64.b64encode(p.read_bytes()).decode()})
    r = httpx.post(f"{GRAPH}/me/sendMail", timeout=30, headers={"Authorization": f"Bearer {_access_token(db, 'outlook')}"},
                   json={"message": message, "saveToSentItems": True})
    r.raise_for_status()
    return {"verzonden": True, "via": "outlook", "to": to}


def phone_digits(phone: str | None) -> str:
    """06-12345678, 0031 6 12345678 en +31612345678 worden allemaal 31612345678."""
    num = "".join(ch for ch in phone or "" if ch.isdigit())
    return num[2:] if num.startswith("00") else "31" + num[1:] if num.startswith("0") else num


def send_whatsapp(db: Session, phone: str, text: str) -> dict:
    if not is_live(db, "whatsapp"):
        return _sim("whatsapp", {"phone": phone})
    i = db.get(Integration, "whatsapp")
    r = httpx.post(f"https://graph.facebook.com/v21.0/{i.config['phone_number_id']}/messages", timeout=20,
                   headers={"Authorization": f"Bearer {get_secret(db, 'whatsapp_token')}"},
                   json={"messaging_product": "whatsapp", "to": phone_digits(phone), "type": "text", "text": {"body": text[:4000]}})
    r.raise_for_status()
    return {"verzonden": True, "via": "whatsapp", "phone": phone, "id": r.json().get("messages", [{}])[0].get("id")}


def publish_social(db: Session, post: dict) -> dict:
    if post.get("platform") == "website":
        if not is_live(db, "wordpress"):
            return _sim("wordpress", {})
        i = db.get(Integration, "wordpress")
        status = i.config.get("publish_status", "draft")
        r = httpx.post(f"{i.config['site_url'].rstrip('/')}/wp-json/wp/v2/posts", timeout=30,
                       auth=(i.config["username"], get_secret(db, "wordpress_app_password")),
                       json={"title": post["title"], "content": post["body"], "status": status})
        r.raise_for_status()
        return {"verzonden": True, "via": "wordpress", "status": status, "id": r.json().get("id")}
    if not is_live(db, "metricool"):
        return _sim("metricool", {})
    i = db.get(Integration, "metricool")
    r = httpx.post("https://app.metricool.com/api/v2/scheduler/posts", timeout=30,
                   params={"userToken": get_secret(db, "metricool_token"), "userId": i.config.get("user_id"),
                           "blogId": i.config.get("blog_id")},
                   json={"text": post["body"] + "\n\n" + " ".join(post.get("hashtags", [])),
                         "providers": [{"network": post["platform"]}],
                         "publicationDate": {"dateTime": (post.get("scheduled_for") or "") + "T10:00:00",
                                             "timezone": settings.timezone}})
    r.raise_for_status()
    return {"verzonden": True, "via": "metricool"}


def create_calendar_event(db: Session, title: str, start_iso: str, end_iso: str, location: str = "") -> dict:
    if is_live(db, "google_calendar"):
        r = httpx.post("https://www.googleapis.com/calendar/v3/calendars/primary/events", timeout=20,
                       headers={"Authorization": f"Bearer {_access_token(db, 'google_calendar')}"},
                       json={"summary": title, "location": location, "start": {"dateTime": start_iso},
                             "end": {"dateTime": end_iso}})
        r.raise_for_status()
        return {"gesynchroniseerd": True, "via": "google_calendar", "id": r.json().get("id")}
    if is_live(db, "outlook"):
        r = httpx.post(f"{GRAPH}/me/events", timeout=20, headers={"Authorization": f"Bearer {_access_token(db, 'outlook')}"},
                       json={"subject": title, "location": {"displayName": location},
                             "start": {"dateTime": start_iso[:19], "timeZone": settings.timezone},
                             "end": {"dateTime": end_iso[:19], "timeZone": settings.timezone}})
        r.raise_for_status()
        return {"gesynchroniseerd": True, "via": "outlook", "id": r.json().get("id")}
    return {"gesynchroniseerd": False, "reden": "Geen agenda gekoppeld (of DRY_RUN actief)"}


def upload_file(db: Session, path: str) -> dict:
    p = Path(path)
    if is_live(db, "google_drive"):
        meta = json.dumps({"name": p.name})
        files = {"metadata": ("metadata", meta, "application/json"), "file": (p.name, p.read_bytes())}
        r = httpx.post("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", timeout=60,
                       headers={"Authorization": f"Bearer {_access_token(db, 'google_drive')}"}, files=files)
        r.raise_for_status()
        return {"geupload": True, "via": "google_drive", "id": r.json().get("id")}
    if is_live(db, "excel"):
        r = httpx.put(f"{GRAPH}/me/drive/root:/CleanAIOffice/{p.name}:/content", timeout=60,
                      headers={"Authorization": f"Bearer {_access_token(db, 'excel')}"}, content=p.read_bytes())
        r.raise_for_status()
        return {"geupload": True, "via": "onedrive", "id": r.json().get("id")}
    return {"geupload": False, "reden": "Geen Google Drive/OneDrive gekoppeld (of DRY_RUN actief)"}


def fetch_inbox(db: Session, max_messages: int = 20) -> dict:
    """Haalt ongelezen e-mails op (alleen lezen) en laat de klantenservice ze verwerken."""
    from .services.service import ingest_email
    i_g, i_o = db.get(Integration, "gmail"), db.get(Integration, "outlook")
    seen = set(get_setting(db, "verwerkte_mail_ids").get("ids", []))
    new = 0
    if i_g and i_g.enabled and i_g.status == "gekoppeld":
        h = {"Authorization": f"Bearer {_access_token(db, 'gmail')}"}
        r = httpx.get("https://gmail.googleapis.com/gmail/v1/users/me/messages", headers=h, timeout=20,
                      params={"q": "is:unread in:inbox newer_than:2d", "maxResults": max_messages})
        r.raise_for_status()
        for m in r.json().get("messages", []):
            if m["id"] in seen:
                continue
            d = httpx.get(f"https://gmail.googleapis.com/gmail/v1/users/me/messages/{m['id']}", headers=h, timeout=20,
                          params={"format": "full"}).json()
            hdr = {x["name"].lower(): x["value"] for x in d["payload"].get("headers", [])}
            body = _gmail_body(d["payload"]) or d.get("snippet", "")
            frm = hdr.get("from", "")
            email = frm.split("<")[-1].rstrip(">").strip() if "<" in frm else frm
            name = frm.split("<")[0].strip().strip('"') if "<" in frm else None
            ingest_email(db, email, hdr.get("subject", ""), body, name, source="gmail")
            seen.add(m["id"])
            new += 1
    if i_o and i_o.enabled and i_o.status == "gekoppeld":
        h = {"Authorization": f"Bearer {_access_token(db, 'outlook')}"}
        r = httpx.get(f"{GRAPH}/me/mailFolders/inbox/messages", headers=h, timeout=20,
                      params={"$filter": "isRead eq false", "$top": max_messages,
                              "$select": "id,subject,from,bodyPreview,body"})
        r.raise_for_status()
        for m in r.json().get("value", []):
            if m["id"] in seen:
                continue
            frm = m.get("from", {}).get("emailAddress", {})
            body = m.get("body", {}).get("content", "") if m.get("body", {}).get("contentType") == "text" else m.get("bodyPreview", "")
            ingest_email(db, frm.get("address", ""), m.get("subject", ""), body, frm.get("name"), source="outlook")
            seen.add(m["id"])
            new += 1
    put_setting(db, "verwerkte_mail_ids", {"ids": list(seen)[-2000:]})
    live = any(i and i.enabled and i.status == "gekoppeld" for i in (i_g, i_o))
    return {"nieuw": new, "melding": f"{new} nieuwe e-mail(s) verwerkt" if live else
            "Geen Gmail of Outlook gekoppeld. Koppel een mailbox bij Koppelingen of voer e-mails handmatig in."}


def _gmail_body(payload: dict) -> str:
    if payload.get("mimeType") == "text/plain" and payload.get("body", {}).get("data"):
        return base64.urlsafe_b64decode(payload["body"]["data"] + "==").decode(errors="ignore")
    for part in payload.get("parts", []) or []:
        t = _gmail_body(part)
        if t:
            return t
    return ""
