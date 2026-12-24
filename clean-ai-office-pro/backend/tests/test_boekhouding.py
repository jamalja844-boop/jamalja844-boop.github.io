"""Boekhouding, bank, btw, tweestapsverificatie en boekhoudersportaal."""
import io
import time
from datetime import date, timedelta

import pytest

from app.core import today
from app.models import BankTransaction, Customer, Invoice, Payment, PurchaseInvoice, Supplier, User
from app.security import totp_code

START, END = date(2031, 1, 1), date(2031, 3, 31)  # periode zonder testgegevens uit de seed
Q = {"start": str(START), "end": str(END)}


def sale(db, nr, excl, vat, d=date(2031, 2, 1), pct=21, reverse=False):
    c = db.query(Customer).first()
    i = Invoice(number=nr, customer_id=c.id, period=f"{d:%Y-%m}", invoice_date=d, due_date=d + timedelta(days=30), amount_excl=excl, vat_amount=vat,
                amount_incl=round(excl + vat, 2), paid_amount=0, status="open", vat_reverse=reverse,
                lines=[{"omschrijving": "Schoonmaak", "aantal": 1, "prijs": excl, "bedrag": excl, "btw_pct": pct}])
    db.add(i)
    db.commit()
    return i


@pytest.fixture(scope="module")
def supplier(client):
    r = client.post("/api/bookkeeping/suppliers", json={"name": "Hygiëne Groothandel Test B.V.", "iban": "NL91ABNA0417164300", "payment_days": 14})
    assert r.status_code == 200, r.text
    return r.json()


def buy(client, sid, nr, lines, d="2031-02-10", **kw):
    return client.post("/api/bookkeeping/purchases", json={"supplier_id": sid, "invoice_number": nr, "invoice_date": d, "lines": lines, **kw})


def test_inkoop_dubbel_btw_en_controles(client, db, supplier):
    l = [{"omschrijving": "Reiniger", "categorie": "materiaal", "bedrag": 100, "btw_pct": 21, "btw": 21}]
    p = buy(client, supplier["id"], "2031-77", l).json()
    assert p["amount_incl"] == 121 and p["number"] == "I2031-0001" and p["due_date"] == "2031-02-24"
    dup = buy(client, supplier["id"], " 2031 / 77", l)
    assert dup.status_code == 400 and "al geboekt" in dup.json()["detail"]
    assert buy(client, supplier["id"], "x1", [{**l[0], "btw": 25}]).status_code == 400          # btw klopt niet
    assert buy(client, supplier["id"], "x2", [{**l[0], "categorie": "bestaat-niet"}]).status_code == 400
    assert client.post("/api/bookkeeping/suppliers", json={"name": "Fout", "iban": "NL00ABNA0417164300"}).status_code == 400
    f = client.post(f"/api/bookkeeping/purchases/{p['id']}/file", files={"file": ("f.pdf", b"%PDF-1.4 test", "application/pdf")})
    assert f.status_code == 200 and client.get(f"/api/bookkeeping/purchases/{p['id']}/file").content == b"%PDF-1.4 test"
    assert client.post(f"/api/bookkeeping/purchases/{p['id']}/file", files={"file": ("x.exe", b"MZ", "application/pdf")}).status_code == 400
    assert client.post(f"/api/bookkeeping/purchases/{p['id']}/payments", json={"amount": 200, "date": "2031-02-11"}).status_code == 400
    r = client.post(f"/api/bookkeeping/purchases/{p['id']}/payments", json={"amount": 121, "date": "2031-02-11"}).json()
    assert r["status"] == "betaald"
    assert client.delete(f"/api/bookkeeping/purchases/{p['id']}").status_code == 400              # betaald: niet te verwijderen


def test_btw_en_resultaat(client, db, supplier):
    sale(db, "F2031-9001", 1000, 210)
    sale(db, "F2031-9002", 200, 18, pct=9)
    sale(db, "F2031-9003", 500, 0, pct=0, reverse=True)
    buy(client, supplier["id"], "V1", [{"categorie": "onderaannemers", "bedrag": 300, "btw_pct": 21}], vat_type="verlegd")
    buy(client, supplier["id"], "N1", [{"categorie": "marketing", "bedrag": 100, "btw_pct": 21}], vat_deductible=False)
    v = client.get("/api/bookkeeping/vat", params=Q).json()
    box = {r["rubriek"]: (r["grondslag"], r["btw"]) for r in v["rubrieken"]}
    assert box["1a"] == (1000, 210) and box["1b"] == (200, 18) and box["1e"] == (500, 0) and box["2a"] == (300, 63)
    assert v["verschuldigd"] == 291 and v["voorbelasting"] == 21 + 63 and v["totaal"] == 207
    p = client.get("/api/bookkeeping/profit-loss", params=Q).json()
    assert p["omzet"] == 1700 and p["totaal_kosten"] == 100 + 300 + 121 and p["winst"] == 1179     # niet-aftrekbare btw is kosten
    assert len(p["maanden"]) == 3 and round(sum(m["winst"] for m in p["maanden"]), 2) == p["winst"]


CAMT = """<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Acct><Id><IBAN>NL02RABO0123456789</IBAN></Id></Acct>{}</Stmt></BkToCstmrStmt></Document>"""


def entry(amount, sign, name, text, d="2031-03-01", iban=""):
    p = "Dbtr" if sign == "CRDT" else "Cdtr"
    acct = f"<{p}Acct><Id><IBAN>{iban}</IBAN></Id></{p}Acct>" if iban else ""
    return (f"<Ntry><Amt Ccy='EUR'>{amount}</Amt><CdtDbtInd>{sign}</CdtDbtInd><BookgDt><Dt>{d}</Dt></BookgDt><NtryDtls><TxDtls><RltdPties><{p}><Nm>{name}</Nm></{p}>{acct}</RltdPties>"
            f"<RmtInf><Ustrd>{text}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>")


def upload(client, data, name="a.xml"):
    return client.post("/api/bookkeeping/bank/import", files={"file": (name, data if isinstance(data, bytes) else data.encode(), "text/plain")})


def test_bank_import_koppelen_en_losmaken(client, db, supplier):
    a, b = sale(db, "F2031-9100", 100, 21), sale(db, "F2031-9101", 50, 10.5)
    p = buy(client, supplier["id"], "KOP-55", [{"categorie": "materiaal", "bedrag": 200, "btw_pct": 21}]).json()
    xml = CAMT.format(entry(181.5, "CRDT", "Klant X", "F2031-9100 en F2031-9101") + entry(242, "DBIT", "Hygiene", "factuur KOP-55", iban="NL91ABNA0417164300")
                      + entry(12.5, "DBIT", "Bank", "Kosten zakelijk pakket"))
    assert upload(client, xml).json() == {"gelezen": 3, "nieuw": 3, "al_bekend": 0, "gekoppeld": 2}
    assert upload(client, xml).json()["nieuw"] == 0                                               # opnieuw inlezen boekt niets dubbel
    db.expire_all()
    assert db.get(Invoice, a.id).status == db.get(Invoice, b.id).status == db.get(PurchaseInvoice, p["id"]).status == "betaald"
    tx = client.get("/api/bookkeeping/bank", params={"status": "nieuw", **Q}).json()[0]
    url = f"/api/bookkeeping/bank/{tx['id']}"
    assert client.post(f"{url}/allocate", json=[{"soort": "categorie", "code": "bankkosten", "bedrag": -10}]).status_code == 400
    assert client.post(f"{url}/allocate", json=[{"soort": "categorie", "code": "bankkosten", "bedrag": -12.5}]).json()["status"] == "geboekt"
    assert any(k["code"] == "bankkosten" and k["bedrag"] == 12.5 for k in client.get("/api/bookkeeping/profit-loss", params=Q).json()["kosten"])
    linked = db.query(BankTransaction).filter(BankTransaction.amount == 181.5).one()
    assert client.post(f"/api/bookkeeping/bank/{linked.id}/release").json()["status"] == "nieuw"
    db.expire_all()
    assert db.get(Invoice, a.id).paid_amount == 0 and not db.query(Payment).filter_by(bank_tx_id=linked.id).count()
    s = client.get(f"/api/bookkeeping/bank/{linked.id}/suggestions").json()["posten"]
    assert {x["nummer"] for x in s[:2]} == {"F2031-9100", "F2031-9101"} and s[0]["waarschijnlijk"]


def test_bank_mt940_en_foute_bestanden(client, db):
    i = sale(db, "F2031-9200", 100, 21)
    mt = (":20:940S310301\n:25:NL02RABO0123456789 EUR\n:28C:1\n:60F:C310301EUR100,00\n:61:3103010301C121,00N541NONREF\nNL20INGB0001234567\n"
          ":86:/IBAN/NL20INGB0001234567/NAME/Klant Y/REMI/Factuur F2031-\n9200/EREF/NOTPROVIDED\n:62F:C310301EUR221,00\n-}")
    assert upload(client, mt, "a.sta").json()["gekoppeld"] == 1
    db.expire_all()
    assert db.get(Invoice, i.id).status == "betaald"
    assert upload(client, "zomaar tekst").status_code == 400
    assert upload(client, "<!DOCTYPE x [<!ENTITY a 'b'>]><x/>").status_code == 400
    assert upload(client, b"PK\x03\x04kapot").status_code == 400


@pytest.mark.parametrize("name", ["winst-verlies", "btw", "debiteuren", "crediteuren", "verkoop", "inkoop", "bank"])
def test_export(client, name):
    from openpyxl import load_workbook
    r = client.get(f"/api/bookkeeping/export/{name}", params={**Q, "fmt": "pdf"})
    assert r.status_code == 200 and r.content[:4] == b"%PDF"
    wb = load_workbook(io.BytesIO(client.get(f"/api/bookkeeping/export/{name}", params={**Q, "fmt": "xlsx"}).content))
    assert wb.active.max_row > 1


def test_verlegde_btw_op_factuur(client, db):
    c = db.query(Customer).first()
    body = {"customer_id": c.id, "lines": [{"omschrijving": "Onderaanneming", "aantal": 10, "prijs": 30}], "vat_reverse": True}
    r = client.post("/api/finance/invoices", json=body)
    assert r.status_code == 200, r.text
    inv = r.json()
    assert inv["vat_amount"] == 0 and inv["amount_incl"] == 300
    c.vat_number = None
    db.commit()
    r = client.post(f"/api/finance/invoices/{inv['id']}/request-send", json={})
    assert r.status_code == 400 and "btw" in r.json()["detail"].lower()                           # btw-nummer afnemer is wettelijk verplicht


# ------------------------------------------------------------------ gebruikers, 2FA en portaal
def login(client, email, otp=""):
    return client.post("/api/auth/login", data={"username": email, "password": "Boekhouder-Test-1", "otp": otp}, headers={"Authorization": ""})


def test_boekhouder_2fa_en_rechten(client, db):
    u = client.post("/api/users", json={"email": "boekhouder@example.nl", "name": "Boekhouder", "role": "boekhouder", "password": "Boekhouder-Test-1", "permissions": ["btw"]})
    assert u.status_code == 200 and not {"totp_secret", "password_hash", "recovery_codes"} & set(u.json())
    H = {"Authorization": "Bearer " + login(client, "boekhouder@example.nl").json()["access_token"]}
    assert client.get("/api/auth/me", headers=H).json()["tweestaps_instellen"] is True
    assert client.get("/api/accountant/overview", headers=H).status_code == 403                   # eerst 2FA
    s = client.post("/api/auth/2fa/start", json={"password": "Boekhouder-Test-1"}, headers=H).json()
    assert "<svg" in s["qr_svg"]
    step = int(time.time()) // 30
    r = client.post("/api/auth/2fa/enable", json={"code": totp_code(s["sleutel"], step)}, headers=H).json()
    H = {"Authorization": "Bearer " + r["access_token"]}
    assert login(client, "boekhouder@example.nl").json() == {"code_nodig": True}
    assert login(client, "boekhouder@example.nl", totp_code(s["sleutel"], step)).status_code == 401  # code werkt één keer
    assert "access_token" in login(client, "boekhouder@example.nl", r["herstelcodes"][0]).json()
    assert login(client, "boekhouder@example.nl", r["herstelcodes"][0]).status_code == 401
    db.expire_all()
    assert s["sleutel"] not in db.query(User).filter_by(email="boekhouder@example.nl").one().totp_secret
    assert [o["code"] for o in client.get("/api/accountant/overview", headers=H).json()["onderdelen"]] == ["btw"]
    assert client.get("/api/accountant/vat", params=Q, headers=H).status_code == 200
    for path in ("sales", "purchases", "bank", "profit-loss", "open-items/debiteuren", "export/verkoop"):
        assert client.get(f"/api/accountant/{path}", params=Q, headers=H).status_code == 403, path
    for path in ("/api/customers", "/api/bookkeeping/summary", "/api/accounting", "/api/users", "/api/dashboard", "/api/winapps/status", "/api/logs"):
        assert client.get(path, headers=H).status_code == 403, path
    uid = u.json()["id"]
    client.patch(f"/api/users/{uid}", json={"permissions": ["btw", "verkoop", "inkoop", "bank", "rapportages"]})
    for path in ("sales", "purchases", "bank", "profit-loss", "open-items/debiteuren", "export/verkoop"):
        assert client.get(f"/api/accountant/{path}", params=Q, headers=H).status_code == 200, path
    i = next(x for x in client.get("/api/accountant/sales", params=Q, headers=H).json() if x["number"] == "F2031-9001")
    assert client.get(f"/api/accountant/sales/{i['id']}/pdf", headers=H).content[:4] == b"%PDF"
    client.patch(f"/api/users/{uid}", json={"active": False})
    assert client.get("/api/accountant/overview", headers=H).status_code == 401                   # intrekken werkt direct


def test_inlogpogingen_begrensd(client):
    for _ in range(10):
        assert client.post("/api/auth/login", data={"username": "gokker@example.nl", "password": "x"}).status_code == 401
    assert client.post("/api/auth/login", data={"username": "gokker@example.nl", "password": "x"}).status_code == 429


def test_winapps_vereist_2fa(client):
    assert client.get("/api/winapps/status").status_code == 403


def test_uren_import(client, db, monkeypatch):
    """Uren uit Clean Tijdregistratie: goedgekeurd overnemen, onbekende namen melden, nooit dubbel."""
    import httpx
    from app.models import Employee, Location, TimeEntry
    e, l = db.query(Employee).first(), db.query(Location).first()
    client.put("/api/bookkeeping/hours/settings", json={"url": "https://uren.example.nl", "key": "geheim"})
    assert client.put("/api/bookkeeping/hours/settings", json={"url": "http://uren.example.nl"}).status_code == 400
    rows = [{"id": 1, "medewerker": e.name, "klant": l.customer.name, "object": l.name, "datum": "2031-02-03", "uren": 2.5},
            {"id": 2, "medewerker": "Onbekend Persoon", "klant": l.customer.name, "object": l.name, "datum": "2031-02-03", "uren": 1}]

    def get(url, params, headers, timeout):
        assert url == "https://uren.example.nl/api/v1/hours" and headers["X-API-Key"] == "geheim"
        return httpx.Response(200, json={"regels": rows})
    monkeypatch.setattr(httpx, "get", get)
    body = {"start": "2031-02-01", "end": "2031-02-28"}
    r = client.post("/api/bookkeeping/hours/import", json=body).json()
    assert r["nieuw"] == 1 and r["onbekende_medewerkers"] == ["Onbekend Persoon"]
    r = client.post("/api/bookkeeping/hours/import", json={**body, "medewerkers": {"Onbekend Persoon": e.id}}).json()
    assert r["nieuw"] == 1 and r["ongewijzigd"] == 1
    rows[0]["uren"] = 3
    assert client.post("/api/bookkeeping/hours/import", json=body).json()["bijgewerkt"] == 1
    t = db.query(TimeEntry).filter_by(external_id="tijdregistratie:1").one()
    assert t.hours == 3 and t.status == "goedgekeurd"
