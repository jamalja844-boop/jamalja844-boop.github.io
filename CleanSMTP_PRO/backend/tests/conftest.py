"""Testomgeving: aparte testdatabase (clean_smtp_test), tijdelijke datamap, geen planner.

Er wordt NOOIT echte e-mail verzonden: alle SMTP-accounts in de tests wijzen naar een lokale testmailserver (aiosmtpd op
127.0.0.1) die de berichten alleen in het geheugen bewaart. Alle adressen zijn fictief (@test.local / @voorbeeld.test).
"""
import email
import os
import socket
import tempfile
import threading
from email import policy
from http.server import BaseHTTPRequestHandler, HTTPServer

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://clean_smtp:clean_smtp@localhost:5432/clean_smtp_test")
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="smtptest-")
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["ADMIN_PASSWORD"] = "Eigenaar-Test-123"
os.environ["ADMIN_EMAIL"] = "eigenaar@test.local"
os.environ["PUBLIC_URL"] = "http://testserver"

import pytest  # noqa: E402
from aiosmtpd.controller import Controller  # noqa: E402
from aiosmtpd.smtp import AuthResult, LoginPassword  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import models  # noqa: E402,F401
from app.core.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


class Inbox:
    """Lokale testmailserver. Adressen die beginnen met 'bestaatniet' krijgen 550, met 'tijdelijk' 451."""

    def __init__(self):
        self.messages = []

    async def handle_RCPT(self, server, session, envelope, address, rcpt_options):
        if address.startswith("bestaatniet"):
            return "550 5.1.1 Mailbox bestaat niet (test)"
        if address.startswith("tijdelijk"):
            return "451 4.7.1 Probeer later opnieuw (test)"
        envelope.rcpt_tos.append(address)
        return "250 OK"

    async def handle_DATA(self, server, session, envelope):
        self.messages.append({"from": envelope.mail_from, "to": list(envelope.rcpt_tos), "raw": envelope.original_content,
                              "msg": email.message_from_bytes(envelope.original_content, policy=policy.default),
                              "auth": session.authenticated})
        return "250 Bericht geaccepteerd (test)"

    def to(self, addr):
        return [m for m in self.messages if addr in m["to"]]

    def clear(self):
        self.messages.clear()


def _auth(server, session, envelope, mechanism, auth_data):
    if isinstance(auth_data, LoginPassword) and auth_data.login == b"testgebruiker" and auth_data.password == b"Test-Wachtwoord-1":
        return AuthResult(success=True)
    return AuthResult(success=False, handled=False)


@pytest.fixture(scope="session")
def smtpd():
    inbox = Inbox()
    port = free_port()
    ctl = Controller(inbox, hostname="127.0.0.1", port=port, authenticator=_auth, auth_require_tls=False)
    ctl.start()
    inbox.port = port
    yield inbox
    ctl.stop()


class _Hook(BaseHTTPRequestHandler):
    received: list = []

    def do_POST(self):  # noqa: N802
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        _Hook.received.append({"headers": dict(self.headers), "body": body})
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *a):
        pass


@pytest.fixture(scope="session")
def hookserver():
    srv = HTTPServer(("127.0.0.1", free_port()), _Hook)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    yield srv, _Hook.received
    srv.shutdown()


@pytest.fixture(scope="session")
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:
        yield c
    engine.dispose()


def login(client, email_, password, **kw):
    r = client.post("/api/auth/login", json={"email": email_, "password": password, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def H(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def owner(client):
    return H(login(client, "eigenaar@test.local", "Eigenaar-Test-123")["token"])


_n = [0]


@pytest.fixture
def make_user(client, owner):
    def _make(role):
        _n[0] += 1
        em = f"{role}{_n[0]}@test.local"
        r = client.post("/api/admin/users", headers=owner, json={"email": em, "name": f"Fictieve {role}", "role": role,
                                                                 "password": "Gebruiker-Test-1"})
        assert r.status_code == 200, r.text
        return H(login(client, em, "Gebruiker-Test-1")["token"]), em
    return _make


@pytest.fixture(scope="session")
def account(client, owner, smtpd):
    r = client.post("/api/accounts", headers=owner, json={
        "name": "Testserver", "host": "127.0.0.1", "port": smtpd.port, "security": "geen", "username": "testgebruiker",
        "password": "Test-Wachtwoord-1", "from_email": "nieuws@clean-test.nl", "from_name": "Clean Test",
        "reply_to": "info@clean-test.nl", "limit_hour": 1000, "limit_day": 5000})
    assert r.status_code == 200, r.text
    return r.json()


def run_queue(client, owner):
    r = client.post("/api/queue/run", headers=owner)
    assert r.status_code == 200, r.text
    return r.json()
