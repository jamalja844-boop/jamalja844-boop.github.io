"""AI-koppelingen: koppelen van de pc, functierechten, wachtrij en de harde grenzen (niets versturen/definitief).
Alle gegevens zijn fictief."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest


def _pair(client, host="TEST-PC"):
    code = client.post("/api/ai/pairing-code").json()["code"]
    r = client.post("/api/connector/pair", json={"code": code, "hostname": host, "os": "Windows 11", "version": "test"},
                    headers={"Authorization": ""})
    assert r.status_code == 200, r.text
    return code, r.json()


@pytest.fixture(scope="module")
def conn(client):
    code, d = _pair(client)
    return {"code": code, "h": {"Authorization": f"Bearer {d['token']}"}, "id": d["connector_id"], "token": d["token"]}


def call(client, conn, name, args, cmd=None):
    h = dict(conn["h"])
    if cmd:
        h["X-Clean-Command"] = str(cmd)
    return client.post(f"/api/agent/tools/{name}", json={"arguments": args}, headers=h)


def test_no_tool_can_send_finalize_pay_or_delete():
    from app.services import agent_tools
    requested = {"get_customers", "create_customer", "search_customer", "create_quotation", "update_quotation",
                 "convert_quotation_to_invoice", "create_invoice", "generate_invoice_pdf", "prepare_invoice_email",
                 "get_unpaid_invoices", "get_revenue", "get_employees", "get_employee_hours", "create_work_schedule",
                 "check_employee_availability", "get_customer_complaints", "create_cleaning_checklist", "get_daily_report"}
    assert requested <= set(agent_tools.TOOLS)
    for n in agent_tools.TOOLS:
        assert not any(w in n for w in ("send", "delete", "pay", "finalize", "approve", "publish", "whatsapp"))


def test_pairing_code_single_use_and_director_only(client, conn):
    r = client.post("/api/connector/pair", json={"code": conn["code"], "hostname": "X"}, headers={"Authorization": ""})
    assert r.status_code == 401
    assert client.post("/api/connector/pair", json={"code": "AAAA-BBBB"}, headers={"Authorization": ""}).status_code == 401
    client.post("/api/users", json={"email": "admin-ai@example.nl", "name": "Test Administratie", "role": "administratie",
                                    "password": "Admin-Wachtwoord-1"})
    tok = client.post("/api/auth/login", data={"username": "admin-ai@example.nl", "password": "Admin-Wachtwoord-1"}).json()["access_token"]
    assert client.post("/api/ai/pairing-code", headers={"Authorization": f"Bearer {tok}"}).status_code == 403
    assert client.get("/api/agent/tools", headers={"Authorization": "Bearer cbp_ongeldig"}).status_code == 401
    assert client.get("/api/agent/tools", headers={"Authorization": "Bearer " + client.headers["Authorization"].split()[1]}).status_code == 401


def test_example_flow_customer_quote_invoice(client, conn):
    from app.core import put_setting
    from app.db import SessionLocal
    names = {t["name"] for t in client.get("/api/agent/tools", headers=conn["h"]).json()["tools"]}
    assert "create_quotation" in names
    # "Maak een nieuwe klant aan."
    r = call(client, conn, "create_customer", {"name": "Fictief Kantoor Zeist B.V.", "contact_name": "Test Persoon",
                                               "email": "test@fictief.example", "address": "Teststraat 1", "city": "Zeist"})
    assert r.status_code == 200, r.text
    cust = r.json()["result"]["klant"]
    assert call(client, conn, "create_customer", {"name": "fictief kantoor zeist b.v."}).json()["result"]["aangemaakt"] is False
    # "Maak een offerte voor 3 keer per week schoonmaak, 2 uur per keer tegen €31 exclusief btw."
    r = call(client, conn, "create_quotation", {"customer_id": cust["id"], "visits_per_week": 3, "hours_per_visit": 2,
                                                "hourly_rate": 31})
    assert r.status_code == 200, r.text
    q = r.json()["result"]["offerte"]
    assert q["status"] == "concept" and q["uren_per_week"] == 6
    assert q["regels"][0]["aantal"] == 26 and q["subtotaal_maand"] == 806.0
    assert q["totaal_maand_incl"] == round(806 * 1.21, 2)
    r = call(client, conn, "update_quotation", {"quote_id": q["id"], "hourly_rate": 32})
    assert r.json()["result"]["offerte"]["subtotaal_maand"] == 832.0
    assert call(client, conn, "create_quotation", {"visits_per_week": 3, "hours_per_visit": 2, "hourly_rate": -5}).status_code == 422
    assert call(client, conn, "create_quotation", {"visits_per_week": 3, "hours_per_visit": 2, "hourly_rate": 31,
                                                   "status": "verzonden"}).status_code == 422  # onbekende parameter
    # "Zet deze offerte om naar een factuur."
    r = call(client, conn, "convert_quotation_to_invoice", {"quote_id": q["id"]})
    assert r.status_code == 200, r.text
    inv = r.json()["result"]["invoice"]
    assert inv["status"] == "concept" and inv["amount_excl"] == 832.0
    again = call(client, conn, "convert_quotation_to_invoice", {"quote_id": q["id"]}).json()["result"]
    assert again["al_verwerkt"] is True                                  # geen tweede factuur
    assert call(client, conn, "generate_invoice_pdf", {"invoice_id": inv["id"]}).status_code == 200
    # Versturen voorbereiden zonder bedrijfsgegevens -> geweigerd; met gegevens -> alleen goedkeuringsverzoek
    s = SessionLocal()
    put_setting(s, "bedrijf", {"kvk": "12345678", "btw_nummer": "NL000000000B01", "iban": "NL00TEST0000000000"})
    s.close()
    r = call(client, conn, "prepare_invoice_email", {"invoice_id": inv["id"]})
    assert r.status_code == 200, r.text
    ap_id = r.json()["result"]["goedkeuring_id"]
    ap = next(a for a in client.get("/api/approvals").json() if a["id"] == ap_id)
    assert ap["status"] == "in_afwachting" and ap["action_type"] == "invoice_send"
    invs = client.get("/api/finance/invoices").json()
    row = next(i for i in (invs if isinstance(invs, list) else invs["facturen"]) if i["id"] == inv["id"])
    assert row["status"] == "wacht_op_goedkeuring" and not row.get("sent_at")
    # leesfuncties
    assert "totaal_open" in call(client, conn, "get_unpaid_invoices", {}).json()["result"]
    assert "gefactureerd_excl_btw" in call(client, conn, "get_revenue", {}).json()["result"]
    emps = call(client, conn, "get_employees", {}).json()["result"]["medewerkers"]
    assert emps and all("telefoon" not in e and "email" not in e and "loon" not in e for e in emps)
    assert "wacht_op_goedkeuring" in call(client, conn, "get_daily_report", {}).json()["result"]


def test_schedule_is_concept_with_approval(client, conn):
    r = call(client, conn, "create_work_schedule", {})
    assert r.status_code == 200, r.text
    res = r.json()["result"]
    if res["nieuwe_conceptdiensten"]:
        assert res["goedkeuring_id"]
    assert "Conceptrooster" in res["let_op"]


def test_per_tool_token_rights(client, conn):
    st = client.get("/api/ai/status").json()
    tok = next(t for t in st["tokens"] if t["prefix"] == conn["token"][:12])
    allowed = [n for n in tok["allowed_tools"] if n != "create_invoice"]
    assert client.patch(f"/api/ai/tokens/{tok['id']}", json={"allowed_tools": allowed}).status_code == 200
    r = call(client, conn, "create_invoice", {"customer_id": 1, "lines": [{"omschrijving": "x", "aantal": 1, "prijs": 1}]})
    assert r.status_code == 403
    assert "create_invoice" not in {t["name"] for t in client.get("/api/agent/tools", headers=conn["h"]).json()["tools"]}
    client.patch(f"/api/ai/tokens/{tok['id']}", json={"allowed_tools": allowed + ["create_invoice"]})


def test_queue_idempotent_claim_once_and_agent_rights(client, conn):
    key = str(uuid.uuid4())
    body = {"text": "Controleer alle openstaande facturen.", "agent_key": "marketing", "provider": "codex",
            "idempotency_key": key, "source": "mobiel"}
    c1 = client.post("/api/ai/commands", json=body).json()
    c2 = client.post("/api/ai/commands", json=body).json()
    assert c1["id"] == c2["id"] and c2["dubbel"] and c1["status"] == "in_wachtrij"
    # tweede pc
    _, d2 = _pair(client, "TWEEDE-PC")
    h2 = {"Authorization": f"Bearer {d2['token']}"}
    got = client.post("/api/connector/claim", json={"providers": ["codex"]}, headers=conn["h"]).json()["command"]
    assert got["id"] == c1["id"] and got["agent_key"] == "marketing"
    assert "create_invoice" not in got["tools"]
    assert client.post("/api/connector/claim", json={"providers": ["codex"]}, headers=h2).json()["command"] is None
    # marketing mag geen facturen; andere pc mag deze opdracht niet gebruiken
    assert call(client, conn, "get_unpaid_invoices", {}, cmd=got["id"]).status_code == 403
    assert call(client, {"h": h2}, "get_daily_report", {}, cmd=got["id"]).status_code == 403
    assert call(client, conn, "get_daily_report", {}, cmd=got["id"]).status_code == 200
    # alleen de pc die hem oppakte mag het resultaat sturen; tweede keer is idempotent
    assert client.post(f"/api/connector/commands/{got['id']}/result", json={"status": "gereed", "result": "x"}, headers=h2).status_code == 404
    assert client.post(f"/api/connector/commands/{got['id']}/result", json={"status": "gereed", "result": "Klaar"},
                       headers=conn["h"]).json() == {"ok": True}
    assert client.post(f"/api/connector/commands/{got['id']}/result", json={"status": "gereed", "result": "Klaar"},
                       headers=conn["h"]).json()["al_verwerkt"]
    cmd = next(c for c in client.get("/api/ai/commands").json() if c["id"] == c1["id"])
    assert cmd["status"] == "gereed" and [t["functie"] for t in cmd["tool_calls"]] == ["get_unpaid_invoices", "get_daily_report"]
    assert cmd["tool_calls"][0]["ok"] is False


def test_offline_message_and_lease_expiry(client, conn, db):
    from app.models import AiCommand, Connector
    for c in db.query(Connector).all():
        c.last_seen = datetime.now(timezone.utc) - timedelta(minutes=10)
    db.commit()
    r = client.post("/api/ai/commands", json={"text": "Maak de personeelsplanning voor volgende week.", "provider": "ollama",
                                              "idempotency_key": str(uuid.uuid4())}).json()
    assert r["status"] == "in_wachtrij" and r["agent_key"] == "planner"
    assert "AI tijdelijk offline" in r["melding"]
    assert client.get("/api/ai/status").json()["online"] is False
    got = client.post("/api/connector/claim", json={"providers": ["ollama"]}, headers=conn["h"]).json()["command"]
    assert got["id"] == r["id"]
    row = db.get(AiCommand, got["id"])
    row.lease_until = datetime.now(timezone.utc) - timedelta(seconds=1)
    db.commit()
    cmd = next(c for c in client.get("/api/ai/commands").json() if c["id"] == r["id"])
    assert cmd["status"] == "onderbroken"                                   # niet automatisch opnieuw
    assert client.post("/api/connector/claim", json={"providers": ["ollama"]}, headers=conn["h"]).json()["command"] is None
    assert client.post(f"/api/connector/commands/{r['id']}/result", json={"status": "gereed"}, headers=conn["h"]).status_code == 409
    assert client.post(f"/api/ai/commands/{r['id']}/retry").json()["status"] == "in_wachtrij"
    assert client.post(f"/api/ai/commands/{r['id']}/cancel").json()["status"] == "geannuleerd"


def test_intern_provider_works_without_ai(client):
    cases = {"Controleer alle openstaande facturen.": ("debiteuren", "openstaand"),
             "Controleer welke medewerkers hun uren nog niet hebben ingeleverd.": ("hr", "urenregistratie"),
             "Maak de personeelsplanning voor volgende week.": ("planner", ""),
             "Maak alle facturen van deze maand klaar.": ("facturatie", "")}
    for text, (agent, word) in cases.items():
        r = client.post("/api/ai/commands", json={"text": text, "provider": "intern", "idempotency_key": str(uuid.uuid4())}).json()
        assert r["status"] == "gereed" and r["agent_key"] == agent, r
        assert word in r["result"].lower() and "herken ik niet" not in r["result"], r["result"]
    r = client.post("/api/ai/commands", json={"text": "Maak alle facturen van deze maand klaar.", "provider": "intern",
                                              "idempotency_key": str(uuid.uuid4())}).json()
    assert r["agent_key"] == "facturatie"


def test_connector_actions_and_revoke(client, conn):
    assert client.post(f"/api/ai/connectors/{conn['id']}/actions", json={"action": "rm -rf"}).status_code == 422
    a = client.post(f"/api/ai/connectors/{conn['id']}/actions", json={"action": "install_mcp_codex"}).json()
    hb = client.post("/api/connector/heartbeat", json={"detection": {"codex": {"installed": True}}, "providers": ["codex", "claude"]},
                     headers=conn["h"]).json()
    assert [x["action"] for x in hb["acties"]] == ["install_mcp_codex"]
    assert client.post(f"/api/connector/actions/{a['id']}/result", json={"status": "gereed", "result": {"gewijzigd": "codex mcp add"}},
                       headers=conn["h"]).json()["ok"]
    st = client.get("/api/ai/status").json()
    me = next(c for c in st["connectors"] if c["id"] == conn["id"])
    assert me["online"] and me["providers"] == ["codex"] and me["acties"][0]["status"] == "gereed"
    tok = next(t for t in st["tokens"] if t["prefix"] == conn["token"][:12])
    assert client.post(f"/api/ai/tokens/{tok['id']}/revoke").json()["ok"]
    assert client.get("/api/agent/tools", headers=conn["h"]).status_code == 401
