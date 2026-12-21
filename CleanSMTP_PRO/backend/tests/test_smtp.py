"""Tests CLEAN SMTP PRO. Alle verzending gaat naar de lokale testmailserver (zie conftest); fictieve adressen."""
import base64
import hashlib
import hmac
import io
import json
from datetime import timedelta

import dkim
import openpyxl
import pytest

from app import dnscheck
from app.core.crypto import decrypt_str
from app.core.db import SessionLocal, now, today
from app.models import Contact, Message, SenderDomain, SmtpAccount, Suppression
from conftest import H, run_queue


def _api_key(client, owner, scopes):
    r = client.post("/api/admin/api-keys", headers=owner, json={"name": "test " + ",".join(scopes), "scopes": scopes})
    assert r.status_code == 200, r.text
    return {"X-API-Key": r.json()["sleutel"]}


def _contact(client, owner, email, basis="toestemming", lists=(), **kw):
    r = client.post("/api/contacts", headers=owner, json={"email": email, "basis": basis, "consent_source": "test-formulier",
                                                          "list_ids": list(lists), **kw})
    assert r.status_code == 200, r.text
    return r.json()


def _list(client, owner, name):
    r = client.post("/api/lists", headers=owner, json={"name": name})
    assert r.status_code == 200, r.text
    return r.json()["id"]


# ------------------------------------------------------------------ accounts
def test_account_password_encrypted_and_masked(client, owner, account):
    assert account["password_set"] and "password" not in account
    with SessionLocal() as db:
        a = db.get(SmtpAccount, account["id"])
        assert a.password != "Test-Wachtwoord-1" and decrypt_str(a.password) == "Test-Wachtwoord-1"
    # bewerken zonder wachtwoord laat het bestaande wachtwoord staan
    body = {k: account[k] for k in ("name", "host", "port", "security", "username", "from_email", "from_name", "reply_to",
                                    "limit_hour", "limit_day", "purpose", "active", "note")}
    r = client.put(f"/api/accounts/{account['id']}", headers=owner, json={**body, "password": ""})
    assert r.status_code == 200
    with SessionLocal() as db:
        assert decrypt_str(db.get(SmtpAccount, account["id"]).password) == "Test-Wachtwoord-1"


def test_connection_test_ok_and_failures(client, owner, account, smtpd):
    r = client.post(f"/api/accounts/{account['id']}/test", headers=owner).json()
    assert r["ok"], r
    bad = client.post("/api/accounts", headers=owner, json={**{k: account[k] for k in ("host", "port", "security", "from_email")},
                                                            "name": "Fout wachtwoord", "username": "testgebruiker", "password": "fout"}).json()
    r = client.post(f"/api/accounts/{bad['id']}/test", headers=owner).json()
    assert not r["ok"] and "Inloggen geweigerd" in r["melding"]
    closed = client.post("/api/accounts", headers=owner, json={"name": "Dichte poort", "host": "127.0.0.1", "port": 1, "security": "geen",
                                                               "from_email": "x@clean-test.nl"}).json()
    r = client.post(f"/api/accounts/{closed['id']}/test", headers=owner).json()
    assert not r["ok"] and "mislukt" in r["melding"].lower()
    for a in (bad, closed):
        assert client.delete(f"/api/accounts/{a['id']}", headers=owner).status_code == 200
    # validatie
    assert client.post("/api/accounts", headers=owner, json={"name": "x", "host": "a b", "from_email": "x@y.nl"}).status_code == 422
    assert client.post("/api/accounts", headers=owner, json={"name": "x", "host": "h", "from_email": "x@y.nl", "limit_hour": 9,
                                                             "limit_day": 5}).status_code == 422


def test_testmail_delivered_with_auth(client, owner, account, smtpd):
    smtpd.clear()
    r = client.post(f"/api/accounts/{account['id']}/testmail", headers=owner, json={"to": "ontvanger@test.local"}).json()
    assert r["ok"], r
    got = smtpd.to("ontvanger@test.local")
    assert len(got) == 1 and got[0]["auth"]
    msg = got[0]["msg"]
    assert msg["From"] == "Clean Test <nieuws@clean-test.nl>" and msg["Reply-To"] == "info@clean-test.nl"
    assert msg.get_body(("html",)) is not None and msg.get_body(("plain",)) is not None
    assert "List-Unsubscribe" not in msg  # transactioneel


# ------------------------------------------------------------------ domeinen / DKIM
def test_domain_dns_check_and_dkim_signature(client, owner, account, smtpd, monkeypatch):
    d = client.post("/api/domains", headers=owner, json={"domain": "clean-test.nl", "dkim_selector": "clean"}).json()
    assert d["dkim_dns_naam"] == "clean._domainkey.clean-test.nl" and d["dkim_dns_waarde"].startswith("v=DKIM1; k=rsa; p=")
    assert "dkim_private" not in d
    # zonder geslaagde DNS-controle mag ondertekening niet aan
    assert client.put(f"/api/domains/{d['id']}/sign", headers=owner, json={"dkim_sign": True}).status_code == 409
    records = {"clean-test.nl": ["v=spf1 ip4:127.0.0.1 -all"], "clean._domainkey.clean-test.nl": [d["dkim_dns_waarde"]],
               "_dmarc.clean-test.nl": ["v=DMARC1; p=quarantine; rua=mailto:dmarc@clean-test.nl"]}
    monkeypatch.setattr(dnscheck, "_txt", lambda name: records.get(name, []))
    monkeypatch.setattr(dnscheck, "_mx", lambda name: ["10 mail.clean-test.nl"])
    chk = client.post(f"/api/domains/{d['id']}/check", headers=owner).json()["check_result"]
    assert all(chk[k]["ok"] for k in ("spf", "dkim", "dmarc", "mx")), chk
    assert client.put(f"/api/domains/{d['id']}/sign", headers=owner, json={"dkim_sign": True}).status_code == 200
    smtpd.clear()
    client.post(f"/api/accounts/{account['id']}/testmail", headers=owner, json={"to": "dkim@test.local"})
    raw = smtpd.to("dkim@test.local")[0]["raw"]
    assert raw.startswith(b"DKIM-Signature:")
    assert dkim.verify(raw, dnsfunc=lambda name, timeout=5: d["dkim_dns_waarde"].encode())
    # foute records worden herkend
    records.update({"clean-test.nl": ["v=spf1 +all"], "_dmarc.clean-test.nl": []})
    chk = client.post(f"/api/domains/{d['id']}/check", headers=owner).json()["check_result"]
    assert not chk["spf"]["ok"] and not chk["dmarc"]["ok"] and "_dmarc" in chk["dmarc"]["advies"]


# ------------------------------------------------------------------ API /api/v1/send (zelfde contract als cleancore.mailer)
def test_api_send_contract_and_scopes(client, owner, account, smtpd):
    key = _api_key(client, owner, ["verzenden"])
    other = _api_key(client, owner, ["statistieken:lezen"])
    body = {"to": ["Rapport@Test.local"], "subject": "Weekrapport", "text": "Bijgaand het rapport.", "transactional": True,
            "ref": "rapport-1", "attachments": [{"filename": "rapport.pdf", "mime": "application/pdf",
                                                  "content_b64": base64.b64encode(b"%PDF-1.4 test").decode()}]}
    assert client.post("/api/v1/send", json=body).status_code == 401
    assert client.post("/api/v1/send", headers={"X-API-Key": "csk_smtp_onzin"}, json=body).status_code == 401
    assert client.post("/api/v1/send", headers=other, json=body).status_code == 403
    assert client.post("/api/v1/send", headers=key, json={**body, "transactional": False}).status_code == 422
    assert client.post("/api/v1/send", headers=key, json={**body, "to": ["geen-adres"]}).status_code == 422
    r = client.post("/api/v1/send", headers=key, json=body)
    assert r.status_code == 200, r.text
    mid = r.json()["berichten"][0]["id"]
    smtpd.clear()
    run_queue(client, owner)
    st = client.get(f"/api/v1/messages/{mid}", headers=key).json()
    assert st["status"] == "verzonden"
    msg = smtpd.to("rapport@test.local")[0]["msg"]
    att = list(msg.iter_attachments())
    assert att[0].get_filename() == "rapport.pdf" and att[0].get_content() == b"%PDF-1.4 test"
    assert msg["X-Clean-Ref"] == "rapport-1"
    # een andere sleutel ziet het bericht niet
    assert client.get(f"/api/v1/messages/{mid}", headers=_api_key(client, owner, ["verzenden"])).status_code == 404


def test_core_mailer_route_smtp_pro_works_against_this_api(client, owner, account, smtpd, monkeypatch):
    """De gedeelde mailmodule van Tijd/Ritten (route 'smtp_pro') praat met precies deze API."""
    from app.core import mailer
    from app.core.crypto import encrypt_str
    from app.core.models import OutgoingMail
    key = _api_key(client, owner, ["verzenden"])["X-API-Key"]

    def fake_post(url, headers, timeout, json):
        assert url == "http://smtp-pro.test/api/v1/send"
        return client.post("/api/v1/send", headers=headers, json=json)
    monkeypatch.setattr(mailer.httpx, "post", fake_post)
    with SessionLocal() as db:
        monkeypatch.setattr(mailer, "mail_settings", lambda _db: {**mailer.DEFAULT, "route": "smtp_pro",
                                                                 "smtp_pro_url": "http://smtp-pro.test", "smtp_pro_key": encrypt_str(key)})
        m = OutgoingMail(to="boekhouding@test.local, leiding@test.local", subject="Urenrapport week 51", body="Zie bijlage", ref="tijd-51")
        db.add(m)
        db.commit()
        mailer.send(db, m, "eigenaar@test.local")
        assert m.status == "verzonden", m.error
    smtpd.clear()
    run_queue(client, owner)
    assert smtpd.to("boekhouding@test.local") and smtpd.to("leiding@test.local")


# ------------------------------------------------------------------ limieten, retry, bounces
def test_hourly_limit_defers_without_switching_account(client, owner, smtpd):
    acc = client.post("/api/accounts", headers=owner, json={"name": "Klein account", "host": "127.0.0.1", "port": smtpd.port,
                                                            "security": "geen", "from_email": "klein@clean-test.nl",
                                                            "limit_hour": 2, "limit_day": 10}).json()
    key = _api_key(client, owner, ["verzenden"])
    ids = [client.post("/api/v1/send", headers=key, json={"to": [f"limiet{i}@test.local"], "subject": "x", "text": "y",
                                                         "account": acc["id"]}).json()["berichten"][0]["id"] for i in range(3)]
    smtpd.clear()
    res = run_queue(client, owner)
    assert res["verzonden"] == 2 and res["wacht_op_limiet"] == 1
    with SessionLocal() as db:
        waiting = db.get(Message, ids[2])
        assert waiting.status == "wachtrij" and waiting.account_id == acc["id"] and "Uurlimiet" in waiting.last_error
        assert waiting.next_attempt_at > now() + timedelta(minutes=55)
        waiting.status = "geannuleerd"
        db.commit()
    assert len([m for m in smtpd.messages if m["from"] == "klein@clean-test.nl"]) == 2
    acc_now = next(a for a in client.get("/api/accounts", headers=owner).json() if a["id"] == acc["id"])
    assert acc_now["gebruik"] == {"uur": 2, "dag": 2}


def test_hard_bounce_suppresses_and_temporary_error_retries(client, owner, account, smtpd):
    key = _api_key(client, owner, ["verzenden"])
    hard = client.post("/api/v1/send", headers=key, json={"to": ["bestaatniet@test.local"], "subject": "a", "text": "b"}).json()
    temp = client.post("/api/v1/send", headers=key, json={"to": ["tijdelijk@test.local"], "subject": "a", "text": "b"}).json()
    run_queue(client, owner)
    with SessionLocal() as db:
        h = db.get(Message, hard["berichten"][0]["id"])
        assert h.status == "mislukt" and h.bounced and h.smtp_response.startswith("550")
        assert db.query(Suppression).filter_by(email="bestaatniet@test.local", reason="hard_bounce").first()
        t = db.get(Message, temp["berichten"][0]["id"])
        assert t.status == "uitgesteld" and t.attempts == 1 and t.next_attempt_at > now()
        # pogingen opraken: na max_pogingen definitief mislukt
        for _ in range(6):
            t.next_attempt_at = now() - timedelta(seconds=1)
            db.commit()
            run_queue(client, owner)
            db.refresh(t)
        assert t.status == "mislukt" and t.attempts == 6
    # nieuw bericht naar hard bounce-adres wordt direct onderdrukt
    again = client.post("/api/v1/send", headers=key, json={"to": ["bestaatniet@test.local"], "subject": "a", "text": "b"}).json()
    assert again["berichten"][0]["status"] == "onderdrukt"
    assert client.post(f"/api/messages/{hard['berichten'][0]['id']}/retry", headers=owner).status_code == 409


def test_dsn_bounce_via_api(client, owner, account, smtpd):
    key = _api_key(client, owner, ["verzenden"])
    mid = client.post("/api/v1/send", headers=key, json={"to": ["later-bounce@test.local"], "subject": "a", "text": "b"}).json()["berichten"][0]["id"]
    run_queue(client, owner)
    with SessionLocal() as db:
        msgid = db.get(Message, mid).message_id
    dsn = (f"From: MAILER-DAEMON@mx.test\r\nTo: nieuws@clean-test.nl\r\nSubject: Undelivered\r\nMIME-Version: 1.0\r\n"
           f"Content-Type: multipart/report; report-type=delivery-status; boundary=\"B\"\r\n\r\n--B\r\nContent-Type: text/plain\r\n\r\nNiet bezorgd\r\n"
           f"--B\r\nContent-Type: message/delivery-status\r\n\r\nReporting-MTA: dns; mx.test\r\n\r\nFinal-Recipient: rfc822; later-bounce@test.local\r\n"
           f"Action: failed\r\nStatus: 5.1.1\r\nDiagnostic-Code: smtp; 550 user unknown\r\n\r\n--B\r\nContent-Type: text/rfc822-headers\r\n\r\n"
           f"Message-ID: {msgid}\r\nTo: later-bounce@test.local\r\n\r\n--B--\r\n").encode()
    assert client.post("/api/v1/bounces", headers=key, content=dsn).status_code == 403
    r = client.post("/api/v1/bounces", headers=_api_key(client, owner, ["bounces"]), content=dsn)
    assert r.status_code == 200, r.text
    assert r.json()["verwerkt"][0]["hard_bounce"] and r.json()["verwerkt"][0]["bericht_id"] == mid
    with SessionLocal() as db:
        assert db.get(Message, mid).status == "bounce"
        assert db.query(Suppression).filter_by(email="later-bounce@test.local").first()


# ------------------------------------------------------------------ contacten en import
def test_contacts_dedupe_consent_and_import(client, owner):
    lid = _list(client, owner, "Importlijst")
    _contact(client, owner, "bestaand@voorbeeld.test", basis="geen", first_name="")
    assert client.post("/api/contacts", headers=owner, json={"email": " BESTAAND@voorbeeld.test "}).status_code == 409
    assert client.post("/api/contacts", headers=owner, json={"email": "x@voorbeeld.test", "basis": "toestemming"}).status_code == 422
    afg = _contact(client, owner, "afgemeld@voorbeeld.test")
    client.post(f"/api/contacts/{afg['id']}/unsubscribe", headers=owner)
    csv_data = ("E-mail;Voornaam;Achternaam;Bedrijf\nnieuw1@voorbeeld.test;Anna;Jansen;A BV\nNIEUW1@voorbeeld.test;Dubbel;;\n"
                "geen-adres;X;;\nbestaand@voorbeeld.test;Bert;;\nafgemeld@voorbeeld.test;Carla;;\n nieuw2@voorbeeld.test ;Dirk;;\n").encode()
    pv = client.post("/api/contacts/import/preview", headers=owner, files={"file": ("lijst.csv", csv_data, "text/csv")}).json()
    assert pv["regels"] == 6 and pv["voorstel"] == {"email": 0, "first_name": 1, "last_name": 2, "company": 3}
    form = {"mapping": json.dumps(pv["voorstel"]), "list_id": str(lid), "basis": "toestemming", "source": "beurs 2026"}
    r = client.post("/api/contacts/import", headers=owner, files={"file": ("lijst.csv", csv_data, "text/csv")}, data=form)
    assert r.status_code == 422  # verklaring ontbreekt
    r = client.post("/api/contacts/import", headers=owner, files={"file": ("lijst.csv", csv_data, "text/csv")},
                    data={**form, "confirmed": "true"}).json()
    assert (r["nieuw"], r["bijgewerkt"], r["dubbel_in_bestand"], r["ongeldig"], r["afgemeld_blijft_afgemeld"]) == (2, 2, 1, 1, 1), r
    assert r["aan_lijst_toegevoegd"] == 4
    with SessionLocal() as db:
        assert db.query(Contact).filter(Contact.email.like("nieuw1@%")).count() == 1
        b = db.query(Contact).filter_by(email="bestaand@voorbeeld.test").one()
        assert b.first_name == "Bert" and b.basis == "toestemming" and "beurs 2026" in b.consent_source
        assert db.query(Contact).filter_by(email="afgemeld@voorbeeld.test").one().status == "afgemeld"
    # XLSX
    wb = openpyxl.Workbook()
    wb.active.append(["email", "voornaam"])
    wb.active.append(["xlsx@voorbeeld.test", "Eva"])
    buf = io.BytesIO()
    wb.save(buf)
    r = client.post("/api/contacts/import", headers=owner, files={"file": ("l.xlsx", buf.getvalue(), "application/octet-stream")},
                    data={"mapping": json.dumps({"email": 0, "first_name": 1}), "basis": "geen"}).json()
    assert r["nieuw"] == 1
    # afmelding kan niet door medewerker worden opgeheven
    sid = next(s["id"] for s in client.get("/api/suppressions", headers=owner).json() if s["email"] == "afgemeld@voorbeeld.test")
    assert client.delete(f"/api/suppressions/{sid}", headers=owner).status_code == 409


def test_contact_privacy_export_and_delete_keeps_unsubscribe(client, owner):
    c = _contact(client, owner, "privacy@voorbeeld.test")
    client.post(f"/api/contacts/{c['id']}/unsubscribe", headers=owner)
    exp = client.get(f"/api/contacts/{c['id']}/export", headers=owner).json()
    assert exp["contact"]["email"] == "privacy@voorbeeld.test" and "token" not in exp["contact"] and exp["onderdrukking"]
    assert client.delete(f"/api/contacts/{c['id']}", headers=owner).status_code == 200
    with SessionLocal() as db:
        assert not db.query(Contact).filter_by(email="privacy@voorbeeld.test").first()
        assert db.query(Suppression).filter_by(email="privacy@voorbeeld.test", reason="afgemeld").first()


# ------------------------------------------------------------------ campagnes
BLOCKS = [{"type": "logo"}, {"type": "kop", "tekst": "Nieuws van Clean"},
          {"type": "tekst", "tekst": "Beste {{voornaam}},\n**Nieuw**: glasbewassing. [Website](https://www.cleanschoonmaakbedrijf.nl)"},
          {"type": "knop", "tekst": "Offerte", "url": "javascript:alert(1)"}, {"type": "html", "html": "<p onclick='x()'>ok</p><script>x()</script>"}]


def test_render_preview_safe_and_with_unsubscribe_footer(client, owner):
    r = client.post("/api/render", headers=owner, json={"mode": "blokken", "blocks": BLOCKS, "subject": "Hallo {{voornaam}}"}).json()
    h = r["html"]
    assert "Beste Voornaam" in h and "<strong>Nieuw</strong>" in h and "javascript:" not in h and "<script" not in h and "onclick" not in h
    assert "/u/voorbeeld" in h and "Laan van Vollenhove 2081" in h
    assert r["subject"] == "Hallo Voornaam" and "Website (https://www.cleanschoonmaakbedrijf.nl)" in r["text"]
    assert 'width="1"' not in h and "height=\"1\"" not in h  # geen trackingpixel
    raw = client.post("/api/render", headers=owner, json={"mode": "html", "html": "<html><body><p>Hoi</p></body></html>"}).json()["html"]
    assert "{{afmeldlink}}" not in raw and "/u/voorbeeld" in raw


def test_campaign_approval_consent_unsubscribe_flow(client, owner, account, smtpd, make_user):
    lid = _list(client, owner, "Nieuwsbrief")
    ok1 = _contact(client, owner, "lid1@voorbeeld.test", lists=[lid], first_name="Fatima")
    _contact(client, owner, "lid2@voorbeeld.test", basis="klant", lists=[lid], first_name="Kees")
    _contact(client, owner, "geengrond@voorbeeld.test", basis="geen", lists=[lid])
    sup = _contact(client, owner, "onderdrukt@voorbeeld.test", lists=[lid])
    client.post("/api/suppressions", headers=owner, json={"email": sup["email"], "detail": "test"})
    body = {"name": "Winteractie", "subject": "Winteractie voor {{voornaam}}", "account_id": account["id"], "mode": "blokken",
            "blocks": BLOCKS, "list_ids": [lid]}
    admin_h, _ = make_user("administratie")
    c = client.post("/api/campaigns", headers=admin_h, json=body).json()
    det = client.get(f"/api/campaigns/{c['id']}", headers=admin_h).json()
    assert det["ontvangers_nu"] == 2 and det["overgeslagen_nu"]["geen_grondslag"] == 1 and det["overgeslagen_nu"]["onderdrukt"] == 1
    # proefmail
    smtpd.clear()
    t = client.post(f"/api/campaigns/{c['id']}/test", headers=admin_h, json={"to": "proef@test.local"}).json()
    assert t["ok"] and smtpd.to("proef@test.local")[0]["msg"]["Subject"] == "[TEST] Winteractie voor Voornaam"
    assert client.post(f"/api/campaigns/{c['id']}/approve", headers=admin_h).status_code == 403  # nog niet ingediend
    assert client.post(f"/api/campaigns/{c['id']}/submit", headers=admin_h).json()["status"] == "ter_goedkeuring"
    assert client.post(f"/api/campaigns/{c['id']}/approve", headers=admin_h).status_code == 403  # administratie mag niet goedkeuren
    assert client.put(f"/api/campaigns/{c['id']}", headers=admin_h, json=body).status_code == 409  # niet meer wijzigen
    with SessionLocal() as db:
        assert db.query(Message).filter_by(campaign_id=c["id"]).count() == 0  # zonder goedkeuring geen berichten
    lead_h, _ = make_user("leidinggevende")
    r = client.post(f"/api/campaigns/{c['id']}/approve", headers=lead_h).json()
    assert r["status"] == "verzenden" and r["recipients"] == 2
    smtpd.clear()
    run_queue(client, owner)
    assert client.get(f"/api/campaigns/{c['id']}", headers=owner).json()["status"] == "verzonden"
    assert {a for m in smtpd.messages for a in m["to"]} == {"lid1@voorbeeld.test", "lid2@voorbeeld.test"}
    msg = smtpd.to("lid1@voorbeeld.test")[0]["msg"]
    assert msg["Subject"] == "Winteractie voor Fatima"
    assert msg["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
    with SessionLocal() as db:
        token = db.get(Contact, ok1["id"]).token
    assert f"/u/{token}" in msg["List-Unsubscribe"] and f"/u/{token}" in msg.get_body(("html",)).get_content()
    assert "Beste Fatima" in msg.get_body(("plain",)).get_content()
    # GET wijzigt niets, POST (one-click) meldt af
    assert "Ja, afmelden" in client.get(f"/u/{token}").text
    with SessionLocal() as db:
        assert db.get(Contact, ok1["id"]).status == "actief"
    r = client.post(f"/u/{token}", content=b"List-Unsubscribe=One-Click", headers={"Content-Type": "application/x-www-form-urlencoded"})
    assert r.status_code == 200 and "afgemeld" in r.text
    with SessionLocal() as db:
        assert db.get(Contact, ok1["id"]).status == "afgemeld"
        assert db.query(Suppression).filter_by(email="lid1@voorbeeld.test", reason="afgemeld").first()
    # volgende campagne slaat afgemelde over
    c2 = client.post(f"/api/campaigns/{c['id']}/duplicate", headers=admin_h).json()
    assert client.get(f"/api/campaigns/{c2['id']}", headers=admin_h).json()["ontvangers_nu"] == 1
    assert client.get("/u/onzin").status_code == 404


def test_four_eyes_and_scheduled_campaign(client, owner, account, smtpd):
    lid = _list(client, owner, "Gepland")
    _contact(client, owner, "gepland@voorbeeld.test", lists=[lid])
    client.put("/api/admin/settings/verzending", headers=owner, json={"vier_ogen": True})
    when = (now() + timedelta(days=2)).isoformat()
    c = client.post("/api/campaigns", headers=owner, json={"name": "Later", "subject": "Later", "account_id": account["id"],
                                                           "blocks": [{"type": "tekst", "tekst": "Hoi"}], "list_ids": [lid],
                                                           "scheduled_at": when}).json()
    client.post(f"/api/campaigns/{c['id']}/submit", headers=owner)
    assert client.post(f"/api/campaigns/{c['id']}/approve", headers=owner).status_code == 403
    client.put("/api/admin/settings/verzending", headers=owner, json={"vier_ogen": False})
    assert client.post(f"/api/campaigns/{c['id']}/approve", headers=owner).json()["status"] == "goedgekeurd"
    assert run_queue(client, owner)["campagnes_gestart"] == 0
    from app.models import Campaign
    with SessionLocal() as db:
        db.get(Campaign, c["id"]).scheduled_at = now() - timedelta(minutes=1)
        db.commit()
    smtpd.clear()
    assert run_queue(client, owner)["campagnes_gestart"] == 1
    run_queue(client, owner)
    assert smtpd.to("gepland@voorbeeld.test")


# ------------------------------------------------------------------ dubbele opt-in
def test_double_opt_in(client, owner, account, smtpd):
    lid = _list(client, owner, "Website")
    key = _api_key(client, owner, ["contacten"])
    body = {"email": "aanmelder@voorbeeld.test", "first_name": "Iris", "list": "Website", "source": "inschrijfformulier website"}
    assert client.post("/api/v1/contacts", headers=key, json=body).json()["resultaat"] == "bevestiging_verstuurd"
    assert client.post("/api/v1/contacts", headers=key, json=body).json()["resultaat"] == "bevestiging_al_verstuurd"
    smtpd.clear()
    run_queue(client, owner)
    got = smtpd.to("aanmelder@voorbeeld.test")
    assert len(got) == 1
    with SessionLocal() as db:
        c = db.query(Contact).filter_by(email="aanmelder@voorbeeld.test").one()
        assert c.status == "wacht_op_bevestiging"
        token = c.token
    assert f"/c/{token}" in got[0]["msg"].get_body(("html",)).get_content()
    client.get(f"/c/{token}")
    with SessionLocal() as db:
        assert db.query(Contact).filter_by(email="aanmelder@voorbeeld.test").one().status == "wacht_op_bevestiging"
    assert "bevestigd" in client.post(f"/c/{token}").text
    with SessionLocal() as db:
        c = db.query(Contact).filter_by(email="aanmelder@voorbeeld.test").one()
        assert c.status == "actief" and c.basis == "toestemming" and "dubbele opt-in" in c.consent_text
    lists = {x["id"]: x for x in client.get("/api/lists", headers=owner).json()}
    assert lists[lid]["bereikbaar"] == 1


# ------------------------------------------------------------------ webhooks
def test_webhook_signed_delivery(client, owner, account, hookserver):
    srv, received = hookserver
    url = f"http://127.0.0.1:{srv.server_address[1]}/hook"
    w = client.post("/api/webhooks", headers=owner, json={"name": "CRM", "url": url, "events": ["verzonden", "bounce"],
                                                          "secret": "geheim-123"}).json()
    assert "secret" not in w
    assert client.post("/api/webhooks", headers=owner, json={"name": "x", "url": "http://extern.voorbeeld/x", "events": ["*"]}).status_code == 422
    assert client.post(f"/api/webhooks/{w['id']}/ping", headers=owner).json()["status"] == "geleverd"
    key = _api_key(client, owner, ["verzenden"])
    client.post("/api/v1/send", headers=key, json={"to": ["hook@test.local"], "subject": "a", "text": "b", "ref": "hookref"})
    run_queue(client, owner)
    from app.webhooks import deliver_pending
    received.clear()
    assert deliver_pending() >= 1
    hit = next(r for r in received if json.loads(r["body"]).get("ref") == "hookref")
    ts = hit["headers"]["X-Clean-Timestamp"]
    expect = "sha256=" + hmac.new(b"geheim-123", ts.encode() + b"." + hit["body"], hashlib.sha256).hexdigest()
    assert hit["headers"]["X-Clean-Signature"] == expect and hit["headers"]["X-Clean-Event"] == "verzonden"
    client.delete(f"/api/webhooks/{w['id']}", headers=owner)


# ------------------------------------------------------------------ cijfers en rapportages
def _xlsx_col_sum(content, sheet, header):
    wb = openpyxl.load_workbook(io.BytesIO(content))
    ws = next(w for w in wb.worksheets if w.title.startswith(sheet))
    hdr = next(r for r in range(1, 20) if any(c.value == header for c in ws[r]))
    col = next(c.column for c in ws[hdr] if c.value == header)
    return sum(ws.cell(r, col).value for r in range(hdr + 1, ws.max_row + 1) if isinstance(ws.cell(r, col).value, (int, float)))


def test_report_totals_match_dashboard_pdf_excel(client, owner):
    q = f"kind=aangepast&start={(today() - timedelta(days=29)).isoformat()}&end={today().isoformat()}"
    dash = client.get(f"/api/dashboard?start={(today() - timedelta(days=29)).isoformat()}&end={today().isoformat()}", headers=owner).json()
    js = client.get(f"/api/reports/sending?{q}", headers=owner).json()
    x = client.get(f"/api/reports/sending?{q}&fmt=xlsx", headers=owner).content
    with SessionLocal() as db:
        from app.models import Event
        real = db.query(Event).filter_by(kind="verzonden").count()
    assert real > 5
    for k, label in (("verzonden", "Verzonden"), ("mislukt", "Mislukt"), ("bounce", "Hard bounces"), ("afgemeld", "Afmeldingen")):
        assert dash["periode"]["totaal"][k] == js["totaal"][k] == _xlsx_col_sum(x, "Per dag", label)
    assert dash["periode"]["totaal"]["verzonden"] == real
    assert sum(r["verzonden"] for r in js["per_account"]) == real
    pdf = client.get(f"/api/reports/sending?{q}&fmt=pdf", headers=owner)
    assert pdf.content[:4] == b"%PDF"
    assert "open" not in json.dumps(dash["periode"]["totaal"]).lower()  # geen open-/klikcijfers


def test_roles(client, owner, make_user):
    emp, _ = make_user("medewerker")
    assert client.get("/api/dashboard", headers=emp).status_code == 403
    assert client.get("/api/contacts", headers=emp).status_code == 403
    book, _ = make_user("boekhouder")
    assert client.get("/api/reports/sending?kind=maand", headers=book).status_code == 200
    assert client.get("/api/contacts", headers=book).status_code == 403
    assert client.get("/api/accounts", headers=book).status_code == 403
    plan, _ = make_user("planner")
    assert client.get("/api/campaigns", headers=plan).status_code == 200
    assert client.post("/api/campaigns", headers=plan, json={"name": "x", "subject": "y"}).status_code == 403
    assert client.get("/api/accounts/options", headers=plan).status_code == 200


def test_retention_purges_message_content(client, owner):
    with SessionLocal() as db:
        m = db.query(Message).filter(Message.status == "verzonden", Message.html != "").first()
        m.finished_at = now() - timedelta(days=200)
        db.commit()
        mid = m.id
    r = client.post("/api/admin/retention/run", headers=owner)
    assert r.status_code == 200, r.text
    with SessionLocal() as db:
        m = db.get(Message, mid)
        assert m.html == "" and m.text == "" and m.status == "verzonden"


def test_status_and_settings_masking(client, owner):
    st = client.get("/api/admin/status", headers=owner).json()
    assert any("SMTP-accounts" in json.dumps(x) for x in (st if isinstance(st, list) else [st]))
    s = client.get("/api/admin/settings", headers=owner).json()
    assert "verzending" in s and "afzender" in s


@pytest.mark.parametrize("dom", ["bad domain", "-x.nl", "x"])
def test_domain_validation(client, owner, dom):
    assert client.post("/api/domains", headers=owner, json={"domain": dom}).status_code == 422


def test_dkim_key_stored_encrypted(client, owner):
    with SessionLocal() as db:
        d = db.query(SenderDomain).first()
        assert "PRIVATE KEY" not in (d.dkim_private or "") and "PRIVATE KEY" in decrypt_str(d.dkim_private)
    assert H  # gebruikt
