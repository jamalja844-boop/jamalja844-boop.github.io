"""Boekhoudkoppelingen tegen strenge, nagebootste servers die het gedocumenteerde formaat van elk pakket controleren.
Er gaat niets naar een echt boekhoudpakket; een onbekend adres of veld laat de test falen."""
import base64
import hashlib
import hmac
import json
import re
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from app.config import settings
from app.core import put_setting
from app.models import AccountingLink, AccountingLog, Customer, Invoice, Payment, PurchaseInvoice, Secret, Supplier, SupplierPayment
from app.services import accounting
from app.services import accounting_providers as ap
from app.services.accounting_providers import PROVIDERS

SINCE = date(2032, 1, 1)
J = httpx.Response


class Fake:
    """Basis: houdt bij wat er geboekt is en kan storingen nadoen."""

    def __init__(self):
        self.contacts, self.sales, self.purchases, self.payments, self.docs, self.calls = {}, {}, {}, [], [], []
        self.fail: list = []      # per schrijfverzoek op een verkoopfactuur: "timeout_na" (wel geboekt, geen antwoord) | "weiger"
        self.n = 100

    def id(self):
        self.n += 1
        return str(self.n)

    def __call__(self, r: httpx.Request) -> httpx.Response:
        self.calls.append((r.method, str(r.url)))
        res = self.handle(r, r.url.path, {k: v[0] for k, v in parse_qs(r.url.query.decode()).items()})
        assert res is not None, f"Onbekend adres: {r.method} {r.url}"
        return res

    def add_sale(self, key, body):
        f = self.fail.pop(0) if self.fail else None
        if f == "weiger":
            return None
        i = self.id()
        assert key not in {v[0] for v in self.sales.values()}, "DUBBEL GEBOEKT"
        self.sales[i] = (key, body)
        if f == "timeout_na":
            raise httpx.ReadTimeout("geen antwoord")
        return i


def body(r):
    return json.loads(r.content)


class FMoneybird(Fake):
    mapping = {"omzet": "1", "kosten": "2", "kosten:materiaal": "3", "v21": "21", "v9": "9", "v0": "0", "vverlegd": "00", "i21": "i21", "i9": "i9", "i0": "i0", "iverlegd": "iv"}
    seen: dict

    def handle(self, r, p, q):
        assert r.url.host == "moneybird.com" and r.headers["authorization"] == "Bearer geheim-token"
        p = p.removeprefix("/api/v2/")
        if p == "administrations.json":
            return J(200, json=[{"id": "555", "name": "Clean BV"}])
        assert p.startswith("555/")
        p, m = p[4:], r.method
        if p == "ledger_accounts.json":
            return J(200, json=[{"id": "1", "name": "Omzet", "account_type": "revenue"}, {"id": "2", "name": "Kosten", "account_type": "expenses"}])
        if p == "tax_rates.json":
            return J(200, json=[{"id": "21", "name": "21%", "tax_rate_type": "sales_invoice"}, {"id": "i21", "name": "21%", "tax_rate_type": "purchase_invoice"}])
        if p == "contacts.json" and m == "GET":
            return J(200, json=[{"id": i, "company_name": c["company_name"]} for i, c in self.contacts.items() if q["query"] in c["company_name"]])
        if m in ("POST",):
            assert len(r.headers["idempotency-key"]) <= 255
        if p == "contacts.json":
            i = self.id()
            self.contacts[i] = body(r)["contact"]
            return J(201, json={"id": i})
        if m == "PATCH" and p.startswith("contacts/"):
            self.contacts[p[9:-5]].update(body(r)["contact"])
            return J(200, json={"id": p[9:-5]})
        for path, key, store in (("external_sales_invoices", "external_sales_invoice", self.sales), ("documents/purchase_invoices", "purchase_invoice", self.purchases)):
            if p == f"{path}.json" and m == "GET":
                assert re.fullmatch(r"contact_id:\d+,state:all,period:\d{6}\.\.\d{6}", q["filter"])
                return J(200, json=[{"id": i, "reference": b[0]} for i, b in store.items()])
            if p == f"{path}.json":
                b = body(r)[key]
                assert b["contact_id"] in self.contacts and re.fullmatch(r"\d{4}-\d\d-\d\d", b["date"])
                for d in b["details_attributes"]:
                    assert set(d) == {"description", "price", "amount", "tax_rate_id", "ledger_account_id"}
                if store is self.sales:
                    i = self.add_sale(b["reference"], b)
                    return J(201, json={"id": i, "total_price_incl_tax": "999.0"}) if i else J(422, json={"error": "tax_rate_id bestaat niet"})
                i = self.id()
                store[i] = (b["reference"], b)
                return J(201, json={"id": i})
            if g := re.fullmatch(rf"{path}/(\d+)/payments.json", p):
                assert g[1] in store and set(body(r)["payment"]) == {"payment_date", "price"}
                self.payments.append(float(body(r)["payment"]["price"]))
                return J(201, json={"id": self.id()})
            if g := re.fullmatch(rf"{path}/(\d+)/(attachments?).json", p):
                assert g[1] in store and b'name="file"' in r.content and g[2] == ("attachment" if store is self.sales else "attachments")
                self.docs.append(g[1])
                return J(200)


class FEboek(Fake):
    mapping = {"debiteuren": "10", "crediteuren": "11", "bank": "12", "omzet": "13", "kosten": "14"}
    VAT = {"HOOG_VERK_21", "LAAG_VERK_9", "VERL_VERK", "GEEN", "HOOG_INK_21", "LAAG_INK_9", "VERL_INK", "BI_EU_INK", "BU_EU_INK"}

    def handle(self, r, p, q):
        assert r.url.host == "api.e-boekhouden.nl"
        if p == "/v1/session":
            assert body(r)["accessToken"] == "geheim-token" and body(r)["source"]
            return J(200, json={"token": "sessie"})
        assert r.headers["authorization"] == "Bearer sessie"
        if p == "/v1/ledger":
            return J(200, json={"items": [{"id": 10, "code": "1300", "description": "Debiteuren", "category": "DEB"}, {"id": 13, "code": "8000", "description": "Omzet", "category": "VW"}], "count": 2})
        if p == "/v1/relation" and r.method == "GET":
            hit = [{"id": int(i)} for i, c in self.contacts.items() if all(c.get(k) == v for k, v in q.items() if k in ("code", "name"))]
            return J(200, json={"items": hit, "count": len(hit)})
        if p == "/v1/relation":
            assert body(r)["type"] in ("B", "P") and len(body(r)["code"]) <= 15
            i = self.id()
            self.contacts[i] = body(r)
            return J(200, json={"id": int(i)})
        if r.method == "PATCH":
            self.contacts[p.split("/")[-1]].update(body(r))
            return J(204)
        if p == "/v1/mutation" and r.method == "GET":
            store = self.sales if q["type"] == "2" else self.purchases
            hit = [{"id": int(i)} for i, b in store.items() if b[0] == q["invoiceNumber"]]
            return J(200, json={"items": hit, "count": len(hit)})
        if p.startswith("/v1/mutation/"):
            i = p.split("/")[-1]
            return J(200, json={"id": int(i), "relationId": {**self.sales, **self.purchases}[i][1]["relationId"]})
        if p == "/v1/mutation":
            b = body(r)
            assert str(b["relationId"]) in self.contacts and len(b["description"]) <= 50 and b["type"] in (1, 2, 3, 4)
            for row in b["rows"]:
                assert row["vatCode"] in self.VAT and len(row["description"]) <= 50
                assert (row["ledgerId"] in (10, 11)) == (b["type"] in (3, 4))
            if b["type"] in (3, 4):
                assert b["ledgerId"] == 12 and b["rows"][0]["invoiceNumber"] in {v[0] for v in {**self.sales, **self.purchases}.values()}
                self.payments.append(b["rows"][0]["amount"])
                return J(200, json={"id": int(self.id())})
            assert b["ledgerId"] == (10 if b["type"] == 2 else 11)
            if b["type"] == 2:
                i = self.add_sale(b["invoiceNumber"], b)
                return J(200, json={"id": int(i)}) if i else J(400, json={"code": "MUT_1", "message": "fout"})
            i = self.id()
            self.purchases[i] = (b["invoiceNumber"], b)
            return J(200, json={"id": int(i)})


class FSnel(Fake):
    mapping = {"omzet": "g-omzet", "kosten": "g-kosten"}
    reject_reverse = True

    def handle(self, r, p, q):
        if r.url.host == "auth.snelstart.nl":
            assert parse_qs(r.content.decode()) == {"grant_type": ["clientkey"], "clientkey": ["geheim-client_key"]}
            return J(200, json={"access_token": "tok"})
        assert r.url.host == "b2bapi.snelstart.nl" and r.headers["ocp-apim-subscription-key"] == "geheim-subscription_key" and r.headers["authorization"] == "Bearer tok"
        p = p.removeprefix("/v2/")
        if p == "companyInfo":
            return J(200, json={"bedrijfsnaam": "Clean"})
        if p == "grootboeken":
            return J(200, json=[{"id": "g-omzet", "nummer": 8000, "omschrijving": "Omzet"}])
        if p == "relaties" and r.method == "GET":
            return J(200, json=[{"id": i, "relatiesoort": c["relatiesoort"]} for i, c in self.contacts.items() if q["$filter"] == "Naam eq '" + c["naam"].replace("'", "''") + "'"])
        if p == "relaties":
            i = self.id()
            self.contacts[i] = body(r)
            return J(201, json={"id": i})
        if g := re.fullmatch(r"relaties/(\d+)/(verkoop|inkoop)boekingen", p):
            return J(200, json=[{"id": i, "factuurnummer": b[0]} for i, b in (self.sales if g[2] == "verkoop" else self.purchases).items()])
        if p.startswith("relaties/"):
            if r.method == "PUT":
                self.contacts[p[9:]] = body(r)
            return J(200, json=self.contacts[p[9:]])
        if p in ("verkoopboekingen", "inkoopboekingen"):
            b, sale = body(r), p[0] == "v"
            assert b["klant" if sale else "leverancier"]["id"] in self.contacts
            assert {x["btwSoort"] for x in b["boekingsregels"]} <= {"Geen", "Hoog", "Laag", "Overig"}
            assert {x["btwSoort"] for x in b["btw"]} <= ({"VerkopenHoog", "VerkopenLaag", "VerkopenVerlegd"} if sale else {"InkopenHoog", "InkopenLaag"})
            assert abs(sum(x["bedrag"] for x in b["boekingsregels"]) + sum(x["btwBedrag"] for x in b["btw"]) - b["factuurbedrag"]) < 0.01
            if sale:
                i = self.add_sale(b["factuurnummer"], b)
                return J(201, json={"id": i}) if i else J(400, text="fout")
            i = self.id()
            self.purchases[i] = (b["factuurnummer"], b)
            return J(201, json={"id": i})
        if p in ("documenten/Verkoopboekingen", "documenten/Inkoopboekingen"):
            b = body(r)
            assert base64.b64decode(b["content"]).startswith(b"%PDF") and b["parentIdentifier"] in {**self.sales, **self.purchases}
            self.docs.append(b["parentIdentifier"])
            return J(201, json={"id": self.id()})


class FExact(Fake):
    mapping = {"verkoopdagboek": "70", "inkoopdagboek": "60", "omzet": "gl1", "kosten": "gl2", "v21": "4", "v9": "2", "vverlegd": "6", "i21": "5", "i0": "0", "iverlegd": "7", "doc_verkoop": "10", "doc_inkoop": "20"}

    def handle(self, r, p, q):
        assert r.url.host == "start.exactonline.nl"
        if p == "/api/oauth2/token":
            return self.token(r)
        assert r.headers["authorization"] == "Bearer " + self.access
        d = lambda x: J(200, json={"d": x})
        if p.endswith("current/Me"):
            return d({"results": [{"FullName": "Test", "CurrentDivision": 555}]})
        p = p.removeprefix("/api/v1/555/")
        lists = {"system/Divisions": [{"Code": 555, "Description": "Clean"}], "financial/GLAccounts": [{"ID": "gl1", "Code": "8000", "Description": "Omzet"}],
                 "financial/Journals": [{"Code": "70", "Description": "Verkoop", "Type": 20}, {"Code": "60", "Description": "Inkoop", "Type": 22}],
                 "vat/VATCodes": [{"Code": "4  ", "Description": "Hoog"}], "documents/DocumentTypes": [{"ID": 10, "Description": "Verkoopfactuur"}]}
        if p in lists:
            return d({"results": lists[p]})
        if r.method == "GET":
            f = q["$filter"]
            if p == "crm/Accounts":
                return d({"results": [{"ID": i} for i, c in self.contacts.items() if f == f"Name eq '{c['Name']}'"]})
            nr, who, gid = re.fullmatch(r"YourRef eq '(.+)' and (\w+) eq guid'(\d+)'", f).groups()
            return d({"results": [{"EntryID": i} for i, b in (self.sales if who == "Customer" else self.purchases).items() if b[0] == nr and b[1][who] == gid]})
        b = body(r)
        if p == "crm/Accounts":
            assert b["Name"] and (b.get("Status") == "C" or b.get("IsSupplier"))
            i = self.id()
            self.contacts[i] = b
            return J(201, json={"d": {"ID": i}})
        if r.method == "PUT":
            self.contacts[re.search(r"guid'(\d+)'", p)[1]].update(b)
            return J(204)
        if p == "salesentry/SalesEntries":
            assert b["Customer"] in self.contacts and b["Journal"] == "70" and all({"AmountFC", "GLAccount", "VATCode"} <= set(x) for x in b["SalesEntryLines"])
            i = self.add_sale(b["YourRef"], b)
            return J(201, json={"d": {"EntryID": i}}) if i else J(400, json={"error": {"message": {"value": "fout"}}})
        if p == "purchaseentry/PurchaseEntries":
            assert b["Supplier"] in self.contacts and b["Journal"] == "60" and b["PurchaseEntryLines"]
            i = self.id()
            self.purchases[i] = (b["YourRef"], b)
            return J(201, json={"d": {"EntryID": i}})
        if p == "documents/Documents":
            assert b["Type"] in (10, 20) and b["FinancialTransactionEntryID"] in {**self.sales, **self.purchases}
            return J(201, json={"d": {"ID": "doc" + self.id()}})
        if p == "documents/DocumentAttachments":
            assert base64.b64decode(b["Attachment"]) and b["Document"].startswith("doc")
            self.docs.append(b["Document"])
            return J(201, json={"d": {"ID": self.id()}})

    # OAuth met wisselende refresh-tokens: een oude mag nooit opnieuw gebruikt worden
    access, refresh, basic = "", "code-ok", False

    def token(self, r):
        f = {k: v[0] for k, v in parse_qs(r.content.decode()).items()}
        if self.basic:
            assert r.headers["authorization"] == "Basic " + base64.b64encode(b"client:geheim-client_secret").decode() and "client_secret" not in f
        else:
            assert f["client_id"] == "client" and f["client_secret"] == "geheim-client_secret"
        assert (f.get("code") if f["grant_type"] == "authorization_code" else f["refresh_token"]) == self.refresh
        self.access, self.refresh = "a" + self.id(), "r" + self.id()
        return J(200, json={"access_token": self.access, "refresh_token": self.refresh, "expires_in": self.ttl})

    ttl = 600


class FTwin(FExact):
    basic = True
    mapping = {"debiteuren": "1300", "crediteuren": "1600", "omzet": "8000", "kosten": "4000", "btw_verkoop": "1530", "btw_inkoop": "1510", "verkoopdagboek": "VRK", "inkoopdagboek": "INK",
               "debiteur_vanaf": "20000", "crediteur_vanaf": "30000", "v21": "VH", "v9": "VL", "vverlegd": "VV", "i21": "IH", "i0": "IN", "status": "temporary"}

    def handle(self, r, p, q):
        if r.url.host == "login.twinfield.com":
            if p.endswith("/token"):
                return self.token(r)
            assert p.endswith("/accesstokenvalidation") and q["token"] == self.access
            return J(200, json={"twf.clusterUrl": "https://accounting.twinfield.com"})
        assert r.url.host == "accounting.twinfield.com" and p == "/webservices/processxml.asmx" and r.headers["soapaction"] == '"http://www.twinfield.com/ProcessXmlString"'
        env = ET.fromstring(r.content)
        T = "{http://www.twinfield.com/}"
        assert env.find(f".//{T}AccessToken").text == self.access
        x = ET.fromstring(env.find(f".//{T}xmlRequest").text)
        if x.tag == "list":
            out = '<offices result="1"><office name="Clean">555</office></offices>'
        elif x.tag == "dimension":
            assert x.findtext("type") in ("DEB", "CRD") and x.findtext("office") == "555"
            self.contacts[x.findtext("code")] = x.findtext("name")
            out = '<dimension result="1"/>'
        else:
            assert x.get("destiny") == "temporary"
            bal = sum(float(l.findtext("value")) * (1 if l.findtext("debitcredit") == "debit" else -1) for l in x.iter("line"))
            assert abs(bal) < 0.005, "Boeking niet in evenwicht"
            tot = next(l for l in x.iter("line") if l.get("type") == "total")
            assert tot.findtext("dim2") in self.contacts
            nr = x.findtext("header/invoicenumber")
            if x.findtext("header/code") == "VRK":
                i = self.add_sale(nr, x)
                if not i:
                    return self.wrap('<transaction result="0"><header><code msg="Dagboek bestaat niet"/></header></transaction>')
            else:
                i = self.id()
                self.purchases[i] = (nr, x)
            out = f'<transaction result="1"><header><number>{i}</number></header></transaction>'
        return self.wrap(out)

    def wrap(self, out):
        from xml.sax.saxutils import escape
        return J(200, text=f'<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><ProcessXmlStringResponse xmlns="http://www.twinfield.com/"><ProcessXmlStringResult>{escape(out)}'
                 "</ProcessXmlStringResult></ProcessXmlStringResponse></s:Body></s:Envelope>")


class FAfas(Fake):
    mapping = {"omzet": "8000", "kosten": "4000", "btw_verkoop": "1530", "btw_inkoop": "1510", "verkoopdagboek": "70", "inkoopdagboek": "60", "v21": "1", "v9": "2", "vverlegd": "6", "i21": "3", "i0": "0"}

    def handle(self, r, p, q):
        assert r.url.host == "12345.rest.afas.online"
        assert base64.b64decode(r.headers["authorization"].removeprefix("AfasToken ")).startswith(b"<token><version>1</version><data>geheim-token")
        if p == "/ProfitRestServices/metainfo":
            return J(200, json={"updateConnectors": [{"id": "FiEntries"}]})
        assert p == "/ProfitRestServices/connectors/FiEntries" and r.method == "POST"
        e = body(r)["FiEntryPar"]["Element"]
        assert set(e["Fields"]) == {"Year", "Peri", "UnId", "JoCo"}
        rows = [x["Fields"] for x in e["Objects"][0]["FiEntries"]["Element"]]
        assert abs(sum(float(x["AmDe"]) - float(x["AmCr"]) for x in rows)) < 0.005 and rows[0]["VaAs"] in ("2", "3")
        if rows[0]["VaAs"] == "2":
            i = self.add_sale(rows[0]["InId"], rows)
            if not i:
                return J(500, json={"externalMessage": "x"})
        else:
            i = self.id()
            self.purchases[i] = (rows[0]["InId"], rows)
        return J(201, json={"FiEntryPar": {"UnId": "555", "EnNo": i, "InId": rows[0]["InId"]}})


class FYuki(Fake):
    mapping = {"omzet": "80000", "v21": "1", "v9": "2", "vverlegd": "9", "map": "1"}
    N = "{http://www.theyukicompany.com/}"

    def handle(self, r, p, q):
        assert r.url.host == "api.yukiworks.nl"
        env = ET.fromstring(r.content)
        m = env[0][0]
        name = m.tag.removeprefix(self.N)
        assert r.headers["soapaction"] == f'"http://www.theyukicompany.com/{name}"'
        a = {c.tag.removeprefix(self.N): c for c in m}

        def out(x):
            return J(200, text=f'<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><{name}Response xmlns="http://www.theyukicompany.com/"><{name}Result>{x}</{name}Result></{name}Response></soap:Body></soap:Envelope>')
        if name == "Authenticate":
            assert a["accessKey"].text == "geheim-access_key"
            return out("sid")
        assert (a.get("sessionID") if "sessionID" in a else a["sessionId"]).text == "sid"
        if name == "Administrations":
            return out('<Administrations xmlns=""><Administration ID="555"><Name>Clean</Name></Administration></Administrations>')
        if name == "ProcessSalesInvoices":
            I = "{urn:xmlns:http://www.theyukicompany.com:salesinvoices}"
            s = a["xmlDoc"][0][0]
            order = [c.tag.removeprefix(I) for c in s]
            xsd = ["Reference", "Subject", "PaymentMethod", "Process", "EmailToCustomer", "Date", "DueDate", "Currency", "DocumentFileName", "DocumentBase64", "Contact", "InvoiceLines"]
            assert order == [x for x in xsd if x in order], order
            assert s.find(f"{I}Contact/{I}ContactCode").text and s.find(f".//{I}Product/{I}VATType").text
            i = self.add_sale(s.findtext(f"{I}Reference"), s)
            ok = 1 if i else 0
            return out(f'<SalesInvoicesImportResponse xmlns=""><TotalSucceeded>{ok}</TotalSucceeded><TotalFailed>{1 - ok}</TotalFailed><TotalSkipped>0</TotalSkipped><Invoice><Succeeded>{"true" if i else "false"}</Succeeded><Message>{"" if i else "btw fout"}</Message></Invoice></SalesInvoicesImportResponse>')
        if name == "UploadDocumentWithData":
            assert p == "/ws/Archive.asmx" and base64.b64decode(a["data"].text).startswith(b"%PDF")
            i = self.id()
            self.purchases[i] = (a["remarks"].text, a)
            return out(i)


class FVisma(FExact):
    basic, ttl = True, 3600
    mapping = {"betaaltermijn": "t1", "v21": "art21", "v9": "art9", "vverlegd": "artv", "kosten": "4000", "crediteuren": "1600", "btw_inkoop": "1520"}

    def handle(self, r, p, q):
        if r.url.host == "identity.vismaonline.com":
            return self.token(r)
        assert r.url.host == "eaccountingapi.vismaonline.com" and r.headers["authorization"] == "Bearer " + self.access
        p = p.removeprefix("/v2/")
        page = lambda x: J(200, json={"Meta": {"TotalNumberOfPages": 1}, "Data": x})
        if p == "companysettings":
            return J(200, json={"Name": "Clean"})
        simple = {"termsofpayments": [{"Id": "t1", "Name": "30 dagen"}], "articles": [{"Id": "art21", "Number": "1", "Name": "Schoonmaak"}], "accounts": [{"Number": "4000", "Name": "Kosten"}]}
        if p in simple:
            return page(simple[p])
        if p in ("customers", "suppliers"):
            if r.method == "GET":
                return page([{"Id": i} for i, c in self.contacts.items() if q["$filter"] == "Name eq '" + c["Name"].replace("'", "''") + "'"])
            b = body(r)
            assert b["TermsOfPaymentId"] == "t1" and (p == "suppliers" or (b["InvoiceCity"] and b["InvoicePostalCode"] and b["IsPrivatePerson"] is False))
            i = self.id()
            self.contacts[i] = b
            return J(201, json={"Id": i})
        if p.split("/")[0] in ("customers", "suppliers"):
            if r.method == "PUT":
                self.contacts[p.split("/")[1]] = body(r)
            return J(200, json=self.contacts[p.split("/")[1]])
        if p == "customerinvoicedrafts":
            if r.method == "GET":
                return page([{"Id": i, "YourReference": b[0], "CustomerId": b[1]["CustomerId"]} for i, b in self.sales.items()])
            b = body(r)
            assert {"CustomerId", "RotReducedInvoicingType", "InvoiceCustomerName", "InvoicePostalCode", "InvoiceCity", "InvoiceCountryCode", "EuThirdParty", "CustomerIsPrivatePerson", "Rows"} <= set(b)
            i = self.add_sale(b["YourReference"], b)
            return J(201, json={"Id": i}) if i else J(400, json={"DeveloperErrorMessage": "fout"})
        if p == "supplierinvoicedrafts":
            if r.method == "GET":
                return page([{"Id": i, "InvoiceNumber": b[0], "SupplierId": b[1]["SupplierId"]} for i, b in self.purchases.items()])
            b = body(r)
            assert abs(sum(x["DebitAmount"] - x["CreditAmount"] for x in b["Rows"])) < 0.005 and b["SupplierId"] in self.contacts
            i = self.id()
            self.purchases[i] = (b["InvoiceNumber"], b)
            return J(201, json={"Id": i})
        if p == "attachments":
            assert set(body(r)) == {"ContentType", "FileName", "Data"}
            return J(200, json={"Id": "att"})
        if p == "attachmentlinks":
            assert body(r)["DocumentType"] == 4 and body(r)["DocumentId"] in self.purchases
            self.docs.append(1)
            return J(200, json={})


class FEigen(Fake):
    mapping: dict = {}

    def handle(self, r, p, q):
        assert r.url.host == "boek.example.nl"
        raw = r.url.raw_path.decode().removeprefix("/api")
        sig = hmac.new(b"geheim-ondertekensleutel", f"{r.headers['x-clean-timestamp']}.{r.method}.{raw}.".encode() + r.content, hashlib.sha256).hexdigest()
        assert r.headers["x-clean-signature"] == "sha256=" + sig and r.headers["authorization"] == "Bearer geheim-token"
        p = p.removeprefix("/api")
        if p == "/status":
            return J(200, json={"naam": "Eigen"})
        if r.method == "GET":
            store = self.sales if "verkoop" in p else self.purchases
            return J(200, json={"facturen": [{"id": i} for i, b in store.items() if b[0] == q["nummer"]]})
        b = body(r)
        if p.startswith("/relaties/"):
            self.contacts[p[10:]] = b
            return J(200, json={"id": p[10:]})
        assert r.headers["idempotency-key"]
        i = self.id()
        if p == "/relaties":
            self.contacts[i] = b
        elif p == "/verkoopfacturen":
            i = self.add_sale(b["nummer"], b)
            if not i:
                return J(422, json={"fout": "x"})
        elif p == "/inkoopfacturen":
            self.purchases[i] = (b["nummer"], b)
        elif p == "/betalingen":
            self.payments.append(b["bedrag"])
        elif p == "/documenten":
            self.docs.append(base64.b64decode(b["inhoud"]))
        else:
            return None
        return J(201, json={"id": i})


FAKES = {"moneybird": FMoneybird, "eboekhouden": FEboek, "snelstart": FSnel, "exact": FExact, "twinfield": FTwin, "afas": FAfas, "yuki": FYuki, "visma": FVisma, "eigen": FEigen}


@pytest.fixture(scope="module")
def data(client):
    """Fictieve administratie in 2032: normale, 9%, verlegde en creditfactuur, inkoop met en zonder verlegde btw, betalingen."""
    from app.db import SessionLocal
    db = SessionLocal()
    pdf = Path(settings.documents_dir) / "f.pdf"
    pdf.parent.mkdir(parents=True, exist_ok=True)
    pdf.write_bytes(b"%PDF-1.4 test")
    c = Customer(name="Koppel & Zn's <Test> B.V.", contact_name="Piet", email="k@example.nl", address="Straat 1", postal_code="3706 GS", city="Zeist", vat_number="NL000000000B01")
    s = Supplier(name="Toeleverancier Test", city="Utrecht", postal_code="3511 AA", payment_days=30)
    db.add_all([c, s])
    db.commit()

    def inv(n, excl, pct, vat, **k):
        i = Invoice(number=n, customer_id=c.id, period="2032-01", invoice_date=date(2032, 1, 10), due_date=date(2032, 2, 9), amount_excl=excl, vat_amount=vat,
                    amount_incl=round(excl + vat, 2), paid_amount=0, status="open", pdf_path=str(pdf), lines=[{"omschrijving": "Schoonmaak & glas", "aantal": 1, "prijs": excl, "bedrag": excl, "btw_pct": pct}], **k)
        db.add(i)
        db.commit()
        return i
    a = inv("F2032-0001", 1000, 21, 210)
    inv("F2032-0002", 100, 9, 9)
    inv("F2032-0003", 400, 0, 0, vat_reverse=True)
    inv("F2032-0004", -50, 21, -10.5)
    k = inv("F2032-0005", 77, 21, 16.17)
    k.status = "concept"                                      # concept gaat nooit mee
    db.add(Payment(invoice_id=a.id, amount=1210, date=date(2032, 1, 20), source="bankafschrift", reference="x"))
    a.paid_amount, a.status = 1210, "betaald"

    def buy(n, key, vt, ded=True):
        vat = 42.0 if vt == "normaal" else 0.0
        p = PurchaseInvoice(number=n, supplier_id=s.id, invoice_number=key, invoice_key=key, invoice_date=date(2032, 1, 5), due_date=date(2032, 2, 4), vat_type=vt, vat_deductible=ded,
                            lines=[{"omschrijving": "Middelen", "categorie": "materiaal", "bedrag": 200, "btw_pct": 21, "btw": vat}], amount_excl=200, vat_amount=vat, amount_incl=200 + vat,
                            paid_amount=0, status="open", file_path=str(pdf), file_name="lev.pdf")
        db.add(p)
        db.commit()
        return p
    p1 = buy("I2032-0001", "L1", "normaal")
    buy("I2032-0002", "L2", "verlegd")
    buy("I2032-0003", "L3", "normaal", ded=False)
    db.add(SupplierPayment(purchase_id=p1.id, amount=242, date=date(2032, 1, 22)))
    db.commit()
    ids = (c.id, s.id)
    db.close()
    return ids


@pytest.fixture()
def live(client, db, data, monkeypatch):
    """Koppelt een pakket aan zijn nepserver en zet alleen hiervoor de simulatiestand uit."""
    def go(key):
        f = FAKES[key]()
        monkeypatch.setattr(settings, "dry_run", False)
        monkeypatch.setattr(ap, "TRANSPORT", httpx.MockTransport(f))
        monkeypatch.setattr(ap.time, "sleep", lambda s: None)
        db.query(AccountingLink).delete()
        db.query(AccountingLog).delete()
        db.commit()
        P = PROVIDERS[key]
        velden = {n: f"geheim-{n}" if s else {"client_id": "client", "omgeving": "12345", "url": "https://boek.example.nl/api"}[n] for n, _, s, _ in P.fields}
        r = client.put("/api/accounting", json={"provider": key, "velden": velden, "administratie": "555" if P.admins else "", "mapping": f.mapping, "vanaf": str(SINCE)})
        assert r.status_code == 200, r.text
        assert "geheim-" not in r.text                                            # sleutels komen nooit terug
        if P.auth == "oauth":
            url = client.post("/api/accounting/oauth/start").json()["url"]
            q = {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
            assert q["client_id"] == "client" and q["redirect_uri"].endswith("/api/accounting/oauth/callback") and "geheim" not in url
            back = lambda st: client.get("/api/accounting/oauth/callback", params={"state": st, "code": "code-ok"}, follow_redirects=False).headers["location"]
            assert back("vals").endswith("verbonden=0") and back(q["state"]).endswith("verbonden=1") and back(q["state"]).endswith("verbonden=0")
        if key == "afas":
            for soort, i in zip(("klant", "leverancier"), data):
                assert client.put("/api/accounting/relations", json={"soort": soort, "id": i, "nummer": "10001"}).status_code == 200
        return f, P
    yield go


def nieuw(client):
    r = client.post("/api/accounting/sync")
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.parametrize("key", list(FAKES))
def test_volledige_synchronisatie(client, db, live, data, key):
    f, P = live(key)
    t = client.post("/api/accounting/test").json()
    assert t["ok"], t
    assert client.get("/api/accounting/options").status_code == 200
    res = nieuw(client)
    fouten = [(x.ref, x.message) for x in db.query(AccountingLog).filter_by(status="fout")]
    verlegd_kan = key in ("moneybird", "eboekhouden", "exact", "eigen", "yuki")
    assert res.get("fouten", 0) == (0 if verlegd_kan else 1), fouten
    assert sorted(b[0] for b in f.sales.values()) == ["F2032-0001", "F2032-0002", "F2032-0003", "F2032-0004"]
    assert len(f.purchases) == (3 if verlegd_kan else 2)
    if "betaling" in P.kinds:
        assert sorted(f.payments) == [242, 1210]
    if "document" in P.kinds:
        assert len(f.docs) == {"visma": 2, "snelstart": 6}.get(key, 7)
    if {"klant", "leverancier"} <= P.kinds:
        assert len(f.contacts) == 2
    # tweede keer: niets dubbel
    before = len(f.sales), len(f.purchases), len(f.payments), len(f.docs)
    nieuw(client)
    assert before == (len(f.sales), len(f.purchases), len(f.payments), len(f.docs))
    st = client.get("/api/accounting").json()["status"]
    assert st["open"]["verkoop"] == 0 and st["per_soort"]["verkoop"] == 4 and st["controleren"] == []


@pytest.mark.parametrize("key", list(FAKES))
def test_geen_antwoord_geeft_nooit_dubbele_factuur(client, db, live, key):
    """De factuur is wél geboekt maar het antwoord raakte kwijt: de volgende ronde mag niet opnieuw boeken."""
    f, P = live(key)
    f.fail = ["timeout_na"]
    assert nieuw(client)["fouten"] >= 1
    nieuw(client)                                                                 # add_sale faalt bij een dubbel nummer
    st = client.get("/api/accounting").json()["status"]
    if P.can_find:
        assert st["open"]["verkoop"] == 0
    else:
        assert [c["ref"] for c in st["controleren"]] == ["F2032-0001"]
        assert client.post(f"/api/accounting/links/{st['controleren'][0]['id']}/resolve", params={"staat_erin": True}).status_code == 200
        nieuw(client)
        assert client.get("/api/accounting").json()["status"]["open"]["verkoop"] == 0
    assert len(f.sales) == 4


@pytest.mark.parametrize("key", [k for k in FAKES if k != "afas"])
def test_weigering_wordt_gemeld_en_later_opnieuw_geprobeerd(client, db, live, key):
    f, _ = live(key)
    f.fail = ["weiger"]
    assert nieuw(client)["fouten"] >= 1 and len(f.sales) == 3
    log = client.get("/api/accounting/log", params={"status": "fout"}).json()
    assert any(x["ref"] == "F2032-0001" for x in log)
    nieuw(client)
    assert len(f.sales) == 4


def test_factuur_stond_al_in_pakket(client, db, live):
    f, _ = live("moneybird")
    nieuw(client)
    db.query(AccountingLink).delete()                                             # koppeling opnieuw ingesteld, pakket al gevuld
    db.commit()
    assert nieuw(client)["al_aanwezig"] >= 4 and len(f.sales) == 4 and len(f.contacts) == 2


def test_gewijzigde_klant_wordt_bijgewerkt(client, db, live, data):
    f, _ = live("moneybird")
    nieuw(client)
    c = db.get(Customer, data[0])
    c.city = "Bilthoven"
    db.commit()
    db.query(AccountingLink).filter_by(kind="verkoop").filter(AccountingLink.local_id == db.query(Invoice).filter_by(number="F2032-0002").one().id).delete()
    db.commit()
    nieuw(client)
    assert any(x.get("city") == "Bilthoven" for x in f.contacts.values())


def test_simulatiestand_blokkeert_alles(client, db, live, monkeypatch):
    f, _ = live("moneybird")
    monkeypatch.setattr(settings, "dry_run", True)
    for url in ("/api/accounting/sync", "/api/accounting/test"):
        assert client.post(url).status_code == 400
    assert not f.calls


def test_sleutels_versleuteld_en_verbreken(client, db, live):
    live("exact")
    rows = db.query(Secret).filter(Secret.name.like("boekhoud_exact_%")).all()
    assert len(rows) == 3 and all("geheim" not in r.encrypted_value for r in rows)
    client.post("/api/accounting/disconnect")
    db.expire_all()
    assert db.query(Secret).filter(Secret.name.like("boekhoud_exact_%")).count() == 0


def test_zonder_startdatum_of_instelling_geen_sync(client, db, live):
    live("moneybird")
    client.put("/api/accounting", json={"mapping": {}})
    r = client.post("/api/accounting/sync")
    assert r.status_code == 400 and "Omzetrekening" in r.json()["detail"]
    put_setting(db, "boekhoudkoppeling", {"vanaf": None})
    assert "factuurdatum" in client.post("/api/accounting/sync").json()["detail"]


def test_automatisch(client, db, live, monkeypatch):
    f, _ = live("eboekhouden")
    accounting.auto_sync(db)
    assert not f.calls                                                            # staat standaard uit
    client.put("/api/accounting", json={"auto": True, "interval": 60})
    put_setting(db, "boekhoudkoppeling", {"laatste": None})
    accounting.auto_sync(db)
    n = len(f.calls)
    assert len(f.sales) == 4
    accounting.auto_sync(db)
    assert len(f.calls) == n                                                      # pas na het ingestelde interval opnieuw
