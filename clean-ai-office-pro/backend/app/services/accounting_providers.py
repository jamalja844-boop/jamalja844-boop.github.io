"""Koppelingen met boekhoudpakketten, uitsluitend via hun officiële API's. Eén klasse per pakket.

Elke klasse zet dezelfde gegevens (relatie, verkoop, inkoop, betaling, document) om naar het formaat van dat pakket.
Wat een pakket niet via de API ondersteunt, staat in LIMITS en wordt nooit stilzwijgend overgeslagen."""
import base64
import hashlib
import hmac
import json
import re
import time
from urllib.parse import urlencode, urlparse
from xml.sax.saxutils import escape
import xml.etree.ElementTree as ET

import httpx

TRANSPORT: httpx.BaseTransport | None = None  # tests zetten hier een nagebootste server neer


class ProviderError(ValueError):
    """Het pakket heeft het verzoek geweigerd of er mist een instelling: er is zeker niets geboekt."""


class Uncertain(ProviderError):
    """Verzoek verstuurd maar geen duidelijk antwoord: mogelijk wél geboekt. Eerst controleren, niet opnieuw sturen."""


SALE_VAT = {"v21": "Verkoop 21%", "v9": "Verkoop 9%", "v0": "Verkoop 0% of vrijgesteld", "vverlegd": "Verkoop btw verlegd"}
BUY_VAT = {"i21": "Inkoop 21%", "i9": "Inkoop 9%", "i0": "Inkoop 0% of vrijgesteld", "iverlegd": "Inkoop btw verlegd",
           "ieu": "Inkoop uit EU", "ibuiten": "Inkoop buiten EU"}


def vat_needs(lst="btw", buy=True):
    return [(k, l, lst, k in ("v21", "i21")) for k, l in {**SALE_VAT, **(BUY_VAT if buy else {})}.items()]


class Provider:
    key = name = ""
    auth = "token"                     # token | oauth
    fields: list[tuple] = []           # (naam, label, geheim?, uitleg)
    needs: list[tuple] = []            # (sleutel, label, keuzelijst, verplicht)
    kinds = {"klant", "leverancier", "verkoop", "inkoop", "betaling", "document"}
    can_find = True                    # kan het pakket een factuur op nummer terugvinden?
    remote_total: float | None = None  # totaal zoals het pakket het berekende, om afrondingsverschillen te melden
    admins = True                      # heeft het pakket meerdere administraties om uit te kiezen?
    limits = ""
    account = ""                       # wat de gebruiker bij de leverancier moet regelen
    scopes = auth_url = token_url = ""

    def __init__(self, cfg: dict, secret, save_secret):
        self.cfg, self.secret, self.save_secret = cfg, secret, save_secret
        self.map, self.admin = cfg.get("mapping") or {}, str(cfg.get("administratie") or "")
        self.http = httpx.Client(timeout=40, transport=TRANSPORT, follow_redirects=False)

    # ---------------------------------------------------------------- hulpjes
    def field(self, name: str) -> str:
        v = self.secret(name) if next(f for f in self.fields if f[0] == name)[2] else self.cfg.get(name)
        if not v:
            raise ProviderError(f"Vul eerst '{next(f for f in self.fields if f[0] == name)[1]}' in")
        return str(v).strip()

    def need(self, key: str) -> str:
        v = self.map.get(key)
        if v in (None, ""):
            raise ProviderError(f"Kies eerst een waarde voor '{next((n[1] for n in self.needs if n[0] == key), key)}' bij Rekeningen en btw-codes")
        return str(v)

    def cost(self, category: str) -> str:
        return str(self.map.get(f"kosten:{category}") or self.need("kosten"))

    def request(self, method: str, url: str, *, ok=(200, 201, 202, 204), retry=True, **kw) -> httpx.Response:
        for attempt in range(4):
            try:
                r = self.http.request(method, url, **kw)
            except (httpx.ConnectError, httpx.ConnectTimeout):
                raise ProviderError(f"{self.name} is niet bereikbaar")
            except httpx.HTTPError:
                if method == "GET":
                    raise ProviderError(f"{self.name} gaf geen antwoord")
                raise Uncertain(f"{self.name} gaf geen antwoord")
            if r.status_code == 429 and retry and attempt < 3:  # niet verwerkt: wachten en opnieuw mag
                wait = r.headers.get("Retry-After", "")
                time.sleep(min(int(wait) if wait.isdigit() else 2 ** attempt, 20))
                continue
            break
        if r.status_code in ok:
            return r
        if r.status_code >= 500 and method != "GET":
            raise Uncertain(f"{self.name} gaf een serverfout ({r.status_code})")
        if r.status_code in (401, 403):
            raise ProviderError(f"{self.name} weigert de toegang ({r.status_code}). Controleer de sleutel of koppel opnieuw. {self.error_text(r)}".strip())
        raise ProviderError(f"{self.name} meldt ({r.status_code}): {self.error_text(r)}")

    @staticmethod
    def error_text(r: httpx.Response) -> str:
        return re.sub(r"\s+", " ", r.text)[:400]

    # ---------------------------------------------------------------- OAuth (alleen voor auth == "oauth")
    def oauth_url(self, redirect: str, state: str) -> str:
        return self.auth_url + "?" + urlencode({"client_id": self.field("client_id"), "redirect_uri": redirect, "response_type": "code",
                                                "scope": self.scopes, "state": state, **self.auth_extra(state)})

    def auth_extra(self, state: str) -> dict:
        return {}

    basic = False

    def _token(self, data: dict) -> str:
        kw = {"auth": (self.field("client_id"), self.field("client_secret"))} if self.basic else {}
        if not self.basic:
            data = {**data, "client_id": self.field("client_id"), "client_secret": self.field("client_secret")}
        r = self.request("POST", self.token_url, data=data, headers={"Accept": "application/json"}, **kw).json()
        self.save_secret("access_token", json.dumps({"t": r["access_token"], "exp": time.time() + int(r.get("expires_in", 600))}))
        if r.get("refresh_token"):  # sommige pakketten geven elke keer een nieuwe; de oude vervalt dan direct
            self.save_secret("refresh_token", r["refresh_token"])
        return r["access_token"]

    def oauth_finish(self, code: str, redirect: str) -> None:
        self._token({"grant_type": "authorization_code", "code": code, "redirect_uri": redirect})

    def token(self) -> str:
        cached = self.secret("access_token")
        if cached and json.loads(cached)["exp"] > time.time() + 30:
            return json.loads(cached)["t"]
        rt = self.secret("refresh_token")
        if not rt:
            raise ProviderError(f"Koppel eerst met {self.name} via 'Verbinden'")
        return self._token({"grant_type": "refresh_token", "refresh_token": rt})

    # ---------------------------------------------------------------- per pakket
    def test(self) -> str: raise NotImplementedError
    def options(self) -> dict: return {}
    def find_contact(self, kind: str, c: dict) -> str | None: return None
    def contact(self, kind: str, c: dict, remote: str | None) -> str: raise NotImplementedError
    def find_invoice(self, kind: str, number: str, contact: str) -> str | None: return None
    def sale(self, d: dict) -> str: raise NotImplementedError
    def purchase(self, d: dict) -> str: raise NotImplementedError
    def payment(self, kind: str, p: dict) -> str: raise NotImplementedError
    def document(self, kind: str, d: dict) -> str: raise NotImplementedError


def opts(rows, id_, label) -> list[dict]:
    return [{"id": str(id_(r)), "naam": str(label(r))} for r in rows]


# ================================================================== Moneybird
class Moneybird(Provider):
    key, name = "moneybird", "Moneybird"
    base = "https://moneybird.com/api/v2"
    fields = [("token", "API-token", True, "Moneybird: Instellingen > Externe applicaties > nieuw persoonlijk API-token met rechten sales_invoices, documents en settings")]
    needs = [("omzet", "Omzetrekening", "opbrengst", True), ("kosten", "Standaard kostenrekening", "kosten", True)] + vat_needs()
    account = "Moneybird-abonnement met API-token (gratis aan te maken door de beheerder van de administratie)."
    limits = "Verkoopfacturen komen in Moneybird als externe verkoopfactuur, met uw eigen factuurnummer en pdf."

    def call(self, method, path, idem: str | None = None, **kw):
        h = {"Authorization": f"Bearer {self.field('token')}"}
        if idem:  # Moneybird voert een verzoek met dezelfde sleutel maximaal één keer uit
            h["Idempotency-Key"] = hashlib.sha256(f"clean:{self.admin}:{idem}".encode()).hexdigest()
        r = self.request(method, f"{self.base}/{path}", headers=h, **kw)
        return r.json() if r.content and "json" in r.headers.get("content-type", "") else None

    def adm(self, method, path, idem=None, **kw):
        if not self.admin:
            raise ProviderError("Kies eerst een administratie")
        return self.call(method, f"{self.admin}/{path}", idem, **kw)

    def test(self):
        return ", ".join(a["name"] for a in self.call("GET", "administrations.json")) or "geen administratie"

    def options(self):
        o = {"administraties": opts(self.call("GET", "administrations.json"), lambda a: a["id"], lambda a: a["name"])}
        if self.admin:
            led = [l for l in self.adm("GET", "ledger_accounts.json") if l.get("active", True)]
            o["opbrengst"] = opts([l for l in led if l["account_type"] in ("revenue", "other_income_expenses")], lambda l: l["id"], lambda l: l["name"])
            o["kosten"] = opts([l for l in led if l["account_type"] in ("expenses", "direct_costs", "other_income_expenses", "non_current_assets")], lambda l: l["id"], lambda l: l["name"])
            o["btw"] = opts([t for t in self.adm("GET", "tax_rates.json") if t.get("active", True)], lambda t: t["id"],
                            lambda t: f"{t['name']} ({'inkoop' if 'purchase' in t.get('tax_rate_type', '') else 'verkoop'})")
        return o

    def find_contact(self, kind, c):
        rows = self.adm("GET", "contacts.json", params={"query": c["naam"]})
        return next((str(r["id"]) for r in rows if (r.get("company_name") or "").strip().lower() == c["naam"].strip().lower()), None)

    def contact(self, kind, c, remote):
        b = {"company_name": c["naam"], "address1": c["adres"], "zipcode": c["postcode"], "city": c["plaats"], "country": c["land"],
             "phone": c["telefoon"], "tax_number": c["btw_nummer"], "chamber_of_commerce": c["kvk"]}
        if c.get("iban"):
            b["bank_account"] = c["iban"]
        if c["email"]:
            b["email"] = c["email"]
        b = {"contact": {k: v for k, v in b.items() if v}}
        if remote:
            self.adm("PATCH", f"contacts/{remote}.json", json=b)
            return remote
        return str(self.adm("POST", "contacts.json", f"{kind}:{c['id']}", json=b)["id"])

    PATHS = {"verkoop": "external_sales_invoices", "inkoop": "documents/purchase_invoices"}

    def find_invoice(self, kind, number, contact):
        page = 1
        while True:
            rows = self.adm("GET", f"{self.PATHS[kind]}.json", params={
                "filter": f"contact_id:{contact},state:all,period:200001..209912", "per_page": 100, "page": page})
            hit = next((str(r["id"]) for r in rows if (r.get("reference") or "").strip() == number), None)
            if hit or len(rows) < 100:
                return hit
            page += 1

    def _details(self, d, ledger):
        return [{"description": l["omschrijving"], "price": f"{l['bedrag']:.2f}", "amount": "1", "tax_rate_id": self.need(l["btw_soort"]),
                 "ledger_account_id": ledger(l)} for l in d["regels"]]

    def sale(self, d):
        r = self.adm("POST", "external_sales_invoices.json", f"verkoop:{d['nummer']}", json={"external_sales_invoice": {
            "contact_id": d["relatie"], "reference": d["nummer"], "date": str(d["datum"]), "due_date": str(d["vervaldatum"]), "currency": "EUR",
            "source": "Clean Business Pro", "details_attributes": self._details(d, lambda l: self.need("omzet"))}})
        self.remote_total = r.get("total_price_incl_tax")
        return str(r["id"])

    def purchase(self, d):
        r = self.adm("POST", "documents/purchase_invoices.json", f"inkoop:{d['eigen_nummer']}", json={"purchase_invoice": {
            "contact_id": d["relatie"], "reference": d["nummer"], "date": str(d["datum"]), "due_date": str(d["vervaldatum"]), "currency": "EUR",
            "details_attributes": self._details(d, lambda l: self.cost(l["categorie"]))}})
        self.remote_total = r.get("total_price_incl_tax")
        return str(r["id"])

    def payment(self, kind, p):
        r = self.adm("POST", f"{self.PATHS[kind]}/{p['factuur']}/payments.json", f"betaling:{kind}:{p['id']}",
                     json={"payment": {"payment_date": str(p["datum"]), "price": f"{p['bedrag']:.2f}"}})
        return str(r["id"])

    def document(self, kind, d):
        tail = "attachment.json" if kind == "verkoop" else "attachments.json"
        self.adm("POST", f"{self.PATHS[kind]}/{d['factuur']}/{tail}", f"document:{kind}:{d['id']}", files={"file": (d["naam"], d["inhoud"], d["mime"])})
        return "ok"


# ================================================================== e-Boekhouden.nl
class EBoekhouden(Provider):
    key, name = "eboekhouden", "e-Boekhouden.nl"
    base = "https://api.e-boekhouden.nl/v1"
    fields = [("token", "API-token", True, "e-Boekhouden: Beheer > Instellingen > API/SOAP > API-token")]
    needs = [("debiteuren", "Debiteurenrekening", "debiteuren", True), ("crediteuren", "Crediteurenrekening", "crediteuren", True),
             ("bank", "Bankrekening", "bank", True), ("omzet", "Omzetrekening", "opbrengst", True), ("kosten", "Standaard kostenrekening", "kosten", True)]
    kinds = {"klant", "leverancier", "verkoop", "inkoop", "betaling"}
    admins = False
    account = "e-Boekhouden.nl-abonnement met een API-token."
    limits = "Pdf-bestanden kunnen niet via deze API worden meegestuurd; die blijven in dit programma en in het boekhoudersportaal beschikbaar."
    VAT = {"v21": "HOOG_VERK_21", "v9": "LAAG_VERK_9", "v0": "GEEN", "vverlegd": "VERL_VERK", "i21": "HOOG_INK_21", "i9": "LAAG_INK_9",
           "i0": "GEEN", "iverlegd": "VERL_INK", "ieu": "BI_EU_INK", "ibuiten": "BU_EU_INK"}
    _session = None

    def call(self, method, path, **kw):
        if not self._session:
            self._session = self.request("POST", f"{self.base}/session", json={"accessToken": self.field("token"), "source": "CleanPro"}).json()["token"]
        r = self.request(method, f"{self.base}/{path}", headers={"Authorization": f"Bearer {self._session}"}, **kw)
        return r.json() if r.content else None

    def items(self, path, **params):
        out = []
        while True:
            page = self.call("GET", path, params={**params, "limit": 500, "offset": len(out)})["items"]
            out += page
            if len(page) < 500:
                return out

    def test(self):
        return f"{len(self.items('ledger'))} grootboekrekeningen gevonden"

    def options(self):
        led = self.items("ledger")

        def cat(*c):
            return opts([l for l in led if l["category"] in c], lambda l: l["id"], lambda l: f"{l['code']} {l['description']}")
        rest = cat(*{l["category"] for l in led} - {"FIN", "DEB", "CRED"})
        return {"debiteuren": cat("DEB"), "crediteuren": cat("CRED"), "bank": cat("FIN"), "opbrengst": rest, "kosten": rest}

    def _code(self, kind, c):
        return f"{'K' if kind == 'klant' else 'L'}{c['id']}"

    def find_contact(self, kind, c):
        for q in ({"code": self._code(kind, c)}, {"name": c["naam"]}):
            r = self.items("relation", **q)
            if len(r) == 1:
                return str(r[0]["id"])
        return None

    def contact(self, kind, c, remote):
        b = {"type": "B", "code": self._code(kind, c), "name": c["naam"], "contact": c["contactpersoon"], "address": c["adres"], "postalCode": c["postcode"],
             "city": c["plaats"], "country": c["land"], "phoneNumber": c["telefoon"], "emailAddress": c["email"], "vatNumber": c["btw_nummer"],
             "companyRegistrationNumber": c["kvk"], "iban": c.get("iban")}
        b = {k: v for k, v in b.items() if v}
        if remote:
            b.pop("code"), b.pop("type")
            self.call("PATCH", f"relation/{remote}", json=b)
            return remote
        return str(self.call("POST", "relation", json=b)["id"])

    def find_invoice(self, kind, number, contact):
        rows = self.items("mutation", invoiceNumber=number, type=2 if kind == "verkoop" else 1)
        for r in rows:
            full = self.call("GET", f"mutation/{r['id']}")
            if str(full.get("relationId")) == contact:
                return str(r["id"])
        return None

    def _mutation(self, d, type_, ledger, row_ledger):
        return str(self.call("POST", "mutation", json={
            "type": type_, "date": str(d["datum"]), "ledgerId": int(self.need(ledger)), "invoiceNumber": d["nummer"][:50], "relationId": int(d["relatie"]),
            "termOfPayment": max((d["vervaldatum"] - d["datum"]).days, 0), "inExVat": "EX", "description": d["omschrijving"][:50],
            "rows": [{"ledgerId": int(row_ledger(l)), "vatCode": self.VAT[l["btw_soort"]], "amount": l["bedrag"], "description": l["omschrijving"][:50]}
                     for l in d["regels"]]})["id"])

    def sale(self, d):
        return self._mutation(d, 2, "debiteuren", lambda l: self.need("omzet"))

    def purchase(self, d):
        return self._mutation(d, 1, "crediteuren", lambda l: self.cost(l["categorie"]))

    def payment(self, kind, p):
        return str(self.call("POST", "mutation", json={
            "type": 3 if kind == "verkoop" else 4, "date": str(p["datum"]), "ledgerId": int(self.need("bank")), "relationId": int(p["relatie"]), "inExVat": "IN",
            "description": f"Betaling {p['nummer']}"[:50],
            "rows": [{"ledgerId": int(self.need("debiteuren" if kind == "verkoop" else "crediteuren")), "vatCode": "GEEN", "amount": p["bedrag"],
                      "invoiceNumber": p["nummer"][:50], "relationId": int(p["relatie"]), "description": f"Betaling {p['nummer']}"[:50]}]})["id"])


# ================================================================== SnelStart
class SnelStart(Provider):
    key, name = "snelstart", "SnelStart"
    base, auth_host = "https://b2bapi.snelstart.nl/v2", "https://auth.snelstart.nl/b2b/token"
    fields = [("subscription_key", "Subscription key", True, "Van het SnelStart B2B-developerportaal"),
              ("client_key", "Koppelsleutel van de administratie", True, "SnelStart Web: Koppelingen > Maatwerkkoppeling")]
    needs = [("omzet", "Omzetrekening", "grootboek", True), ("kosten", "Standaard kostenrekening", "grootboek", True)]
    kinds = {"klant", "leverancier", "verkoop", "inkoop", "document"}
    admins = False
    account = "SnelStart-pakket met maatwerkkoppeling (inKaart, inBalans of hoger; controleer dit bij SnelStart) en een subscription key van het developerportaal."
    limits = "Betalingen verwerkt u via de bankkoppeling van SnelStart zelf. Inkoop met verlegde btw of uit het buitenland boekt u in SnelStart, omdat de API daar geen gedocumenteerde btw-soort voor heeft."
    _tok = None

    def call(self, method, path, **kw):
        if not self._tok:
            self._tok = self.request("POST", self.auth_host, data={"grant_type": "clientkey", "clientkey": self.field("client_key")}).json()["access_token"]
        r = self.request(method, f"{self.base}/{path}", headers={"Authorization": f"Bearer {self._tok}", "Ocp-Apim-Subscription-Key": self.field("subscription_key")}, **kw)
        return r.json() if r.content else None

    def test(self):
        i = self.call("GET", "companyInfo")
        return i.get("bedrijfsnaam") or i.get("administratieNaam") or "administratie gevonden"

    def options(self):
        out = []
        while True:
            page = self.call("GET", "grootboeken", params={"$top": 500, "$skip": len(out)})
            out += page
            if len(page) < 500:
                break
        return {"grootboek": opts(sorted(out, key=lambda g: g["nummer"]), lambda g: g["id"], lambda g: f"{g['nummer']} {g['omschrijving']}")}

    def find_contact(self, kind, c):
        rows = self.call("GET", "relaties", params={"$filter": "Naam eq '" + c["naam"].replace("'", "''") + "'", "$top": 50})
        want = "Klant" if kind == "klant" else "Leverancier"
        return next((r["id"] for r in rows if want in r.get("relatiesoort", [])), None)

    def contact(self, kind, c, remote):
        b = {"relatiesoort": ["Klant" if kind == "klant" else "Leverancier"], "naam": c["naam"][:50],
             "vestigingsAdres": {"contactpersoon": c["contactpersoon"], "straat": c["adres"], "postcode": c["postcode"], "plaats": c["plaats"]},
             "email": c["email"], "telefoon": c["telefoon"], "kvkNummer": c["kvk"], "btwNummer": c["btw_nummer"]}
        if c.get("iban"):
            b["iban"] = c["iban"]
        if remote:
            cur = self.call("GET", f"relaties/{remote}")  # PUT vervangt alles: bestaande velden behouden
            self.call("PUT", f"relaties/{remote}", json={**cur, **{k: v for k, v in b.items() if v}, "relatiesoort": sorted({*cur.get("relatiesoort", []), *b["relatiesoort"]})})
            return remote
        return self.call("POST", "relaties", json=b)["id"]

    def find_invoice(self, kind, number, contact):
        path = "verkoopboekingen" if kind == "verkoop" else "inkoopboekingen"
        return next((r["id"] for r in self.call("GET", f"relaties/{contact}/{path}") if r.get("factuurnummer") == number), None)

    def _booking(self, d, prefix, ledger):
        soort = {"21": "Hoog", "9": "Laag", "0": "Geen", "verlegd": "Geen"}
        vat: dict[str, float] = {}
        for k, v in d["btw"].items():
            if k[1:] in ("21", "9"):
                vat[prefix + soort[k[1:]]] = v[1]
            elif k == "vverlegd":
                vat["VerkopenVerlegd"] = 0
        return {"factuurnummer": d["nummer"][:25], "factuurdatum": str(d["datum"]), "omschrijving": d["omschrijving"][:200], "factuurbedrag": d["incl"],
                "betalingstermijn": max((d["vervaldatum"] - d["datum"]).days, 0),
                "boekingsregels": [{"omschrijving": l["omschrijving"][:200], "grootboek": {"id": ledger(l)}, "bedrag": l["bedrag"], "btwSoort": soort[l["btw_soort"][1:]]} for l in d["regels"]],
                "btw": [{"btwSoort": k, "btwBedrag": v} for k, v in vat.items()]}

    def sale(self, d):
        return self.call("POST", "verkoopboekingen", json={**self._booking(d, "Verkopen", lambda l: self.need("omzet")), "klant": {"id": d["relatie"]}})["id"]

    def purchase(self, d):
        if any(l["btw_soort"] not in ("i21", "i9", "i0") for l in d["regels"]):
            raise ProviderError("Inkoop met verlegde btw of uit het buitenland boekt u zelf in SnelStart")
        return self.call("POST", "inkoopboekingen", json={**self._booking(d, "Inkopen", lambda l: self.cost(l["categorie"])), "leverancier": {"id": d["relatie"]}})["id"]

    def document(self, kind, d):
        r = self.call("POST", f"documenten/{'Verkoopboekingen' if kind == 'verkoop' else 'Inkoopboekingen'}", json={
            "parentIdentifier": d["factuur"], "fileName": d["naam"], "content": base64.b64encode(d["inhoud"]).decode(), "readOnly": True})
        return (r or {}).get("id", "ok")


# ================================================================== Exact Online
class Exact(Provider):
    key, name, auth = "exact", "Exact Online", "oauth"
    host = "https://start.exactonline.nl"
    auth_url, token_url = f"{host}/api/oauth2/auth", f"{host}/api/oauth2/token"
    fields = [("client_id", "Client ID", False, "Van uw app-registratie op apps.exactonline.com"), ("client_secret", "Client secret", True, "")]
    needs = [("verkoopdagboek", "Verkoopdagboek", "verkoopdagboeken", True), ("inkoopdagboek", "Inkoopdagboek", "inkoopdagboeken", True),
             ("omzet", "Omzetrekening", "grootboek", True), ("kosten", "Standaard kostenrekening", "grootboek", True)] + vat_needs() + [
             ("doc_verkoop", "Documentsoort verkoop", "documentsoorten", True), ("doc_inkoop", "Documentsoort inkoop", "documentsoorten", True)]
    kinds = {"klant", "leverancier", "verkoop", "inkoop", "document"}
    account = "Exact Online-abonnement en een eigen app-registratie in het Exact App Center (voor eigen gebruik)."
    limits = "Betalingen worden in Exact Online via de bankkoppeling van Exact verwerkt; de API biedt geen afletteren per factuur vanuit een ander programma."

    def oauth_url(self, redirect, state):
        return self.auth_url + "?" + urlencode({"client_id": self.field("client_id"), "redirect_uri": redirect, "response_type": "code", "force_login": "0", "state": state})

    def call(self, method, path, **kw):
        r = self.request(method, path if path.startswith("https://") else f"{self.host}/api/v1/{path}",
                         headers={"Authorization": f"Bearer {self.token()}", "Accept": "application/json"}, **kw)
        return r.json()["d"] if r.content else None

    def rows(self, path, **params):
        if not self.admin:
            raise ProviderError("Kies eerst een administratie")
        d, out = self.call("GET", f"{self.admin}/{path}", params=params), []
        while True:
            out += d["results"] if isinstance(d, dict) else d
            nxt = d.get("__next") if isinstance(d, dict) else None
            if not nxt:
                return out
            if urlparse(nxt).netloc != urlparse(self.host).netloc:
                raise ProviderError("Onverwacht antwoord van Exact Online")
            d = self.call("GET", nxt)

    def test(self):
        d = self.call("GET", "current/Me", params={"$select": "FullName,CurrentDivision"})["results"][0]
        return f"{d['FullName']}, administratie {d['CurrentDivision']}"

    def options(self):
        cur = self.call("GET", "current/Me", params={"$select": "CurrentDivision"})["results"][0]["CurrentDivision"]
        adm = self.call("GET", f"{cur}/system/Divisions", params={"$select": "Code,Description"})
        o = {"administraties": opts(adm["results"] if isinstance(adm, dict) else adm, lambda a: a["Code"], lambda a: a["Description"])}
        if self.admin:
            o["grootboek"] = opts(self.rows("financial/GLAccounts", **{"$select": "ID,Code,Description"}), lambda g: g["ID"], lambda g: f"{g['Code'].strip()} {g['Description']}")
            j = self.rows("financial/Journals", **{"$select": "Code,Description,Type"})
            o["verkoopdagboeken"] = opts([x for x in j if x["Type"] == 20], lambda x: x["Code"], lambda x: x["Description"])
            o["inkoopdagboeken"] = opts([x for x in j if x["Type"] == 22], lambda x: x["Code"], lambda x: x["Description"])
            o["btw"] = opts(self.rows("vat/VATCodes", **{"$select": "Code,Description"}), lambda v: v["Code"].strip(), lambda v: f"{v['Code'].strip()} {v['Description']}")
            o["documentsoorten"] = opts(self.rows("documents/DocumentTypes", **{"$select": "ID,Description"}), lambda v: v["ID"], lambda v: v["Description"])
        return o

    @staticmethod
    def q(v): return "'" + v.replace("'", "''") + "'"

    def find_contact(self, kind, c):
        r = self.rows("crm/Accounts", **{"$select": "ID", "$filter": f"Name eq {self.q(c['naam'])}"})
        return r[0]["ID"] if len(r) == 1 else None

    def contact(self, kind, c, remote):
        b = {"Name": c["naam"][:50], "AddressLine1": c["adres"], "Postcode": c["postcode"], "City": c["plaats"], "Country": c["land"], "Email": c["email"],
             "Phone": c["telefoon"], "VATNumber": c["btw_nummer"], "ChamberOfCommerce": c["kvk"]}
        b = {k: v for k, v in b.items() if v}
        b.update({"Status": "C"} if kind == "klant" else {"IsSupplier": True})
        if remote:
            self.call("PUT", f"{self.admin}/crm/Accounts(guid'{remote}')", json=b)
            return remote
        return self.call("POST", f"{self.admin}/crm/Accounts", json=b)["ID"]

    def find_invoice(self, kind, number, contact):
        path, who = ("salesentry/SalesEntries", "Customer") if kind == "verkoop" else ("purchaseentry/PurchaseEntries", "Supplier")
        r = self.rows(path, **{"$select": "EntryID", "$filter": f"YourRef eq {self.q(number[:30])} and {who} eq guid'{contact}'"})
        return r[0]["EntryID"] if r else None

    def _entry(self, d, ledger):
        return {"YourRef": d["nummer"][:30], "Description": d["omschrijving"][:60], "EntryDate": str(d["datum"]), "DueDate": str(d["vervaldatum"]), "Currency": "EUR"}, [
            {"AmountFC": l["bedrag"], "GLAccount": ledger(l), "VATCode": self.need(l["btw_soort"]), "Description": l["omschrijving"][:60]} for l in d["regels"]]

    def sale(self, d):
        h, lines = self._entry(d, lambda l: self.need("omzet"))
        return self.call("POST", f"{self.admin}/salesentry/SalesEntries", json={**h, "Customer": d["relatie"], "Journal": self.need("verkoopdagboek"), "SalesEntryLines": lines})["EntryID"]

    def purchase(self, d):
        h, lines = self._entry(d, lambda l: self.cost(l["categorie"]))
        return self.call("POST", f"{self.admin}/purchaseentry/PurchaseEntries", json={**h, "Supplier": d["relatie"], "Journal": self.need("inkoopdagboek"), "PurchaseEntryLines": lines})["EntryID"]

    def document(self, kind, d):
        doc = self.call("POST", f"{self.admin}/documents/Documents", json={
            "Subject": d["naam"][:200], "Type": int(self.need(f"doc_{kind}")), "Account": d["relatie"], "FinancialTransactionEntryID": d["factuur"]})["ID"]
        self.call("POST", f"{self.admin}/documents/DocumentAttachments", json={"Attachment": base64.b64encode(d["inhoud"]).decode(), "Document": doc, "FileName": d["naam"]})
        return doc


# ================================================================== Twinfield
class Twinfield(Provider):
    key, name, auth = "twinfield", "Twinfield", "oauth"
    login = "https://login.twinfield.com/auth/authentication/connect"
    auth_url, token_url, basic = f"{login}/authorize", f"{login}/token", True
    scopes = "openid twf.user twf.organisation twf.organisationUser offline_access"
    fields = [("client_id", "Client ID", False, "Van de Twinfield developer portal"), ("client_secret", "Client secret", True, "")]
    needs = [("debiteuren", "Debiteurenrekening (code)", "", True), ("crediteuren", "Crediteurenrekening (code)", "", True),
             ("omzet", "Omzetrekening (code)", "", True), ("kosten", "Standaard kostenrekening (code)", "", True),
             ("btw_verkoop", "Rekening af te dragen btw (code)", "", True), ("btw_inkoop", "Rekening te vorderen btw (code)", "", True),
             ("verkoopdagboek", "Verkoopdagboek (code, vaak VRK)", "", True), ("inkoopdagboek", "Inkoopdagboek (code, vaak INK)", "", True),
             ("debiteur_vanaf", "Debiteurnummers vanaf", "", True), ("crediteur_vanaf", "Crediteurnummers vanaf", "", True),
             ("v21", "Btw-code verkoop 21% (vaak VH)", "", True), ("v9", "Btw-code verkoop 9% (vaak VL)", "", False), ("v0", "Btw-code verkoop 0%", "", False),
             ("vverlegd", "Btw-code verkoop verlegd", "", False), ("i21", "Btw-code inkoop 21% (vaak IH)", "", True), ("i9", "Btw-code inkoop 9% (vaak IL)", "", False),
             ("i0", "Btw-code inkoop 0%", "", False), ("status", "Boeken als", "status", True)]
    kinds = {"klant", "leverancier", "verkoop", "inkoop"}
    can_find = False
    account = "Twinfield-abonnement en een client ID/secret die u aanvraagt via de Twinfield developer portal."
    limits = ("Betalingen en pdf-bestanden gaan niet mee: de bank loopt via Twinfield zelf. Inkoop met verlegde btw of uit het buitenland boekt u in Twinfield. "
              "Als een antwoord uitblijft, vraagt het programma u eerst in Twinfield te kijken.")

    def auth_extra(self, state):
        return {"nonce": hashlib.sha256(state.encode()).hexdigest()[:32]}

    def cluster(self) -> str:
        r = self.request("GET", f"{self.login}/accesstokenvalidation", params={"token": self.token()}).json()
        url = r["twf.clusterUrl"].rstrip("/")
        p = urlparse(url)
        if p.scheme != "https" or not (p.hostname or "").endswith(".twinfield.com"):
            raise ProviderError("Onverwacht antwoord van Twinfield")
        return url

    def xml(self, body: str) -> ET.Element:
        env = ('<?xml version="1.0" encoding="utf-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:twin="http://www.twinfield.com/">'
               f"<soapenv:Header><twin:Header><twin:AccessToken>{escape(self.token())}</twin:AccessToken><twin:CompanyCode>{escape(self.admin)}</twin:CompanyCode></twin:Header></soapenv:Header>"
               f"<soapenv:Body><twin:ProcessXmlString><twin:xmlRequest>{escape(body)}</twin:xmlRequest></twin:ProcessXmlString></soapenv:Body></soapenv:Envelope>")
        r = self.request("POST", f"{self.cluster()}/webservices/processxml.asmx", content=env.encode(),
                         headers={"Content-Type": "text/xml; charset=utf-8", "SOAPAction": '"http://www.twinfield.com/ProcessXmlString"'})
        res = next((e for e in ET.fromstring(r.content).iter() if e.tag.endswith("ProcessXmlStringResult")), None)
        if res is None or not res.text:
            raise Uncertain("Twinfield gaf geen leesbaar antwoord")
        root = ET.fromstring(res.text.encode())
        if root.get("result") == "0":
            msgs = [e.get("msg") for e in root.iter() if e.get("msg")]
            raise ProviderError("Twinfield meldt: " + ("; ".join(msgs)[:400] or "boeking geweigerd"))
        return root

    def test(self):
        return ", ".join(o["naam"] for o in self.options()["administraties"]) or "geen administratie"

    def options(self):
        root = self.xml("<list><type>offices</type></list>")
        return {"administraties": opts(root.iter("office"), lambda o: o.text, lambda o: f"{o.text} {o.get('name', '')}"),
                "status": [{"id": "temporary", "naam": "Concept (boekhouder controleert)"}, {"id": "final", "naam": "Definitief"}]}

    def contact(self, kind, c, remote):
        sale = kind == "klant"
        code = remote or str(int(self.need("debiteur_vanaf" if sale else "crediteur_vanaf")) + c["id"])

        def el(tag, v): return f"<{tag}>{escape(str(v))}</{tag}>" if v else ""
        self.xml(f'<dimension>{el("office", self.admin)}<type>{"DEB" if sale else "CRD"}</type>{el("code", code)}{el("name", c["naam"][:80])}'
                 f'<addresses><address id="1" type="invoice" default="true">{el("name", c["naam"][:80])}{el("country", c["land"])}{el("city", c["plaats"])}'
                 f'{el("postcode", c["postcode"])}{el("telephone", c["telefoon"])}{el("email", c["email"])}{el("field2", c["adres"])}{el("field4", c["btw_nummer"])}</address></addresses></dimension>')
        return code

    def _tx(self, d, sale: bool):
        led = (lambda l: self.need("omzet")) if sale else (lambda l: self.cost(l["categorie"]))

        def side(amount, main):  # negatief bedrag (credit) draait debet en credit om
            deb = (main if amount >= 0 else not main)
            return f"<debitcredit>{'debit' if deb else 'credit'}</debitcredit><value>{abs(amount):.2f}</value>"
        x, n = [f'<line type="total" id="1"><dim1>{escape(self.need("debiteuren" if sale else "crediteuren"))}</dim1><dim2>{escape(d["relatie"])}</dim2>{side(d["incl"], sale)}</line>'], 1
        for l in d["regels"]:
            n += 1
            x.append(f'<line type="detail" id="{n}"><dim1>{escape(led(l))}</dim1>{side(l["bedrag"], not sale)}<description>{escape(l["omschrijving"][:40])}</description>'
                     f'<vatcode>{escape(self.need(l["btw_soort"]))}</vatcode></line>')
        for k, (base, vat) in d["btw"].items():
            if vat:
                n += 1
                x.append(f'<line type="vat" id="{n}"><dim1>{escape(self.need("btw_verkoop" if sale else "btw_inkoop"))}</dim1>{side(vat, not sale)}'
                         f'<vatturnover>{abs(base):.2f}</vatturnover><vatcode>{escape(self.need(k))}</vatcode></line>')
        root = self.xml(f'<transaction destiny="{"final" if self.map.get("status") == "final" else "temporary"}" autobalancevat="true"><header><office>{escape(self.admin)}</office>'
                        f'<code>{escape(self.need("verkoopdagboek" if sale else "inkoopdagboek"))}</code><currency>EUR</currency><date>{d["datum"]:%Y%m%d}</date>'
                        f'<duedate>{d["vervaldatum"]:%Y%m%d}</duedate><invoicenumber>{escape(d["nummer"][:40])}</invoicenumber></header><lines>{"".join(x)}</lines></transaction>')
        return next((e.text for e in root.iter("number") if e.text), None) or "geboekt"

    def sale(self, d):
        return self._tx(d, True)

    def purchase(self, d):
        if any(l["btw_soort"] not in ("i21", "i9", "i0") for l in d["regels"]):
            raise ProviderError("Inkoop met verlegde btw of uit het buitenland boekt u zelf in Twinfield")
        return self._tx(d, False)


# ================================================================== AFAS
class Afas(Provider):
    key, name = "afas", "AFAS Profit"
    fields = [("omgeving", "Omgevingsnummer (5 cijfers)", False, "Staat in uw AFAS-webadres"), ("token", "App Connector-token", True, "AFAS: Algemeen > Beheer > App connector")]
    needs = [("omzet", "Omzetrekening (nummer)", "", True), ("kosten", "Standaard kostenrekening (nummer)", "", True),
             ("btw_verkoop", "Rekening af te dragen btw (nummer)", "", True), ("btw_inkoop", "Rekening te vorderen btw (nummer)", "", True),
             ("verkoopdagboek", "Verkoopdagboek (code)", "", True), ("inkoopdagboek", "Inkoopdagboek (code)", "", True),
             ("v21", "Btw-code verkoop 21%", "", True), ("v9", "Btw-code verkoop 9%", "", False), ("v0", "Btw-code verkoop 0%", "", False), ("vverlegd", "Btw-code verkoop verlegd", "", False),
             ("i21", "Btw-code inkoop 21%", "", True), ("i9", "Btw-code inkoop 9%", "", False), ("i0", "Btw-code inkoop 0%", "", False)]
    kinds = {"verkoop", "inkoop"}
    can_find = False
    account = "AFAS Profit met een app connector (token) waarin de UpdateConnector FiEntries is toegestaan; dit richt uw AFAS-beheerder of boekhouder in."
    limits = ("Debiteuren en crediteuren hebben in AFAS verplichte velden die per omgeving verschillen. Daarom maakt u ze in AFAS aan en vult u hier per relatie één keer "
              "het AFAS-nummer in. Betalingen en pdf-bestanden gaan niet mee. Inkoop met verlegde btw of uit het buitenland boekt u in AFAS.")

    @property
    def base(self):
        nr = self.field("omgeving")
        if not re.fullmatch(r"\d{4,7}", nr):
            raise ProviderError("Het omgevingsnummer bestaat alleen uit cijfers")
        return f"https://{nr}.rest.afas.online/ProfitRestServices"

    def call(self, method, path, **kw):
        t = self.field("token")
        if not t.startswith("<token>"):
            t = f"<token><version>1</version><data>{escape(t)}</data></token>"
        r = self.request(method, f"{self.base}/{path}", headers={"Authorization": "AfasToken " + base64.b64encode(t.encode()).decode()}, **kw)
        return r.json() if r.content else None

    def test(self):
        upd = [c["id"] for c in self.call("GET", "metainfo").get("updateConnectors", [])]
        if "FiEntries" not in upd:
            raise ProviderError("De verbinding werkt, maar de app connector heeft geen recht op FiEntries. Laat dit in AFAS toevoegen.")
        return "verbinding werkt en FiEntries is toegestaan"

    def _entry(self, d, sale):
        def f(vaas, acc, amount, debit, **x):
            deb = debit if amount >= 0 else not debit
            return {"Fields": {"VaAs": vaas, "AcNr": acc, "EnDa": str(d["datum"]), "BpDa": str(d["datum"]), "InId": d["nummer"],
                               "AmDe": f"{abs(amount) if deb else 0:.2f}", "AmCr": f"{0 if deb else abs(amount):.2f}", **x}}
        el = [f("2" if sale else "3", d["relatie"], d["incl"], sale, Ds=d["omschrijving"][:50], DaEx=str(d["vervaldatum"]))]
        el += [f("1", self.need("omzet") if sale else self.cost(l["categorie"]), l["bedrag"], not sale, Ds=l["omschrijving"][:50], VaId=self.need(l["btw_soort"])) for l in d["regels"]]
        el += [f("1", self.need("btw_verkoop" if sale else "btw_inkoop"), v, not sale, Ds="Btw", VaId=self.need(k)) for k, (_, v) in d["btw"].items() if v]
        if not self.admin:
            raise ProviderError("Vul eerst het administratienummer in")
        r = self.call("POST", "connectors/FiEntries", json={"FiEntryPar": {"Element": {
            "Fields": {"Year": d["datum"].year, "Peri": d["datum"].month, "UnId": self.admin, "JoCo": self.need("verkoopdagboek" if sale else "inkoopdagboek")},
            "Objects": [{"FiEntries": {"Element": el}}]}}})
        return str(((r or {}).get("FiEntryPar") or {}).get("EnNo") or "geboekt")

    def sale(self, d):
        return self._entry(d, True)

    def purchase(self, d):
        if any(l["btw_soort"] not in ("i21", "i9", "i0") for l in d["regels"]):
            raise ProviderError("Inkoop met verlegde btw of uit het buitenland boekt u zelf in AFAS")
        return self._entry(d, False)


# ================================================================== Yuki
class Yuki(Provider):
    key, name = "yuki", "Yuki"
    base = "https://api.yukiworks.nl/ws"
    fields = [("access_key", "Webservice-toegangssleutel", True, "Yuki: Instellingen > Webservices")]
    needs = [("omzet", "Omzetrekening (code)", "", False), ("v21", "Btw-type verkoop 21% (nummer uit Yuki)", "", True), ("v9", "Btw-type verkoop 9%", "", False),
             ("v0", "Btw-type verkoop 0%", "", False), ("vverlegd", "Btw-type verkoop verlegd", "", False), ("map", "Archiefmap voor inkoop (nummer)", "", True)]
    kinds = {"klant", "verkoop", "inkoop"}
    can_find = False
    account = "Yuki-abonnement met een webservice-toegangssleutel (vaak via uw accountant). Yuki staat standaard 1.000 aanroepen per dag toe."
    limits = ("Klantgegevens en de pdf gaan met elke verkoopfactuur mee. Inkoopfacturen komen als bestand in het Yuki-archief; Yuki boekt ze. "
              "Betalingen lopen via de bankkoppeling van Yuki.")
    NS = "http://www.theyukicompany.com/"
    _sid = None

    def soap(self, service, method, **args) -> ET.Element:
        body = "".join(f"<{k}>{v if k == 'xmlDoc' else escape(str(v))}</{k}>" for k, v in args.items())
        env = (f'<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><{method} xmlns="{self.NS}">{body}</{method}></soap:Body></soap:Envelope>')
        try:
            r = self.http.post(f"{self.base}/{service}.asmx", content=env.encode(), headers={"Content-Type": "text/xml; charset=utf-8", "SOAPAction": f'"{self.NS}{method}"'})
        except (httpx.ConnectError, httpx.ConnectTimeout):
            raise ProviderError("Yuki is niet bereikbaar")
        except httpx.HTTPError:
            raise Uncertain("Yuki gaf geen antwoord")
        try:
            root = ET.fromstring(r.content)
        except ET.ParseError:
            raise Uncertain(f"Yuki gaf geen leesbaar antwoord ({r.status_code})")
        fault = next((e for e in root.iter() if e.tag.endswith("faultstring")), None)
        if fault is not None:  # SOAP-fout: verzoek geweigerd
            raise ProviderError(f"Yuki meldt: {(fault.text or '')[:400]}")
        res = next((e for e in root.iter() if e.tag.endswith(f"{method}Result")), None)
        if res is None:
            raise Uncertain(f"Yuki gaf een onverwacht antwoord ({r.status_code})")
        return res

    def sid(self):
        self._sid = self._sid or (self.soap("Sales", "Authenticate", accessKey=self.field("access_key")).text or "")
        return self._sid

    def _admins(self):
        return [e for e in self.soap("Sales", "Administrations", sessionID=self.sid()).iter() if e.tag.rsplit("}", 1)[-1] == "Administration"]

    def options(self):
        def child(e, n): return next((c.text or "" for c in e if c.tag.rsplit("}", 1)[-1] == n), "")
        return {"administraties": opts(self._admins(), lambda a: a.get("ID") or child(a, "ID"), lambda a: child(a, "Name"))}

    def test(self):
        return ", ".join(o["naam"] for o in self.options()["administraties"]) or "verbinding werkt"

    def contact(self, kind, c, remote):
        return remote or f"CP{c['id']}"  # Yuki maakt of herkent de klant aan deze code bij de factuur

    def sale(self, d):
        c, credit = d["contact"], d["incl"] < 0

        def el(tag, v): return f"<{tag}>{escape(str(v))}</{tag}>" if v not in (None, "") else ""
        lines = "".join(
            f"<InvoiceLine><ProductQuantity>{-1 if l['bedrag'] < 0 else 1}</ProductQuantity><Product>{el('Description', l['omschrijving'][:200])}"
            f"<SalesPrice>{abs(l['bedrag']):.2f}</SalesPrice><VATPercentage>{l['pct']:.2f}</VATPercentage><VATIncluded>false</VATIncluded>{el('VATType', self.need(l['btw_soort']))}"
            f"{el('GLAccountCode', self.map.get('omzet'))}</Product></InvoiceLine>" for l in d["regels"])
        pdf = el("DocumentFileName", d["nummer"] + ".pdf") + el("DocumentBase64", base64.b64encode(d["pdf"]).decode()) if d.get("pdf") else ""
        xml = (f'<SalesInvoices xmlns="urn:xmlns:http://www.theyukicompany.com:salesinvoices" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><SalesInvoice>'
               f"{el('Reference', d['nummer'])}{el('Subject', ('Creditfactuur ' if credit else 'Factuur ') + d['nummer'])}<PaymentMethod>Transfer</PaymentMethod><Process>true</Process>"
               f"<EmailToCustomer>false</EmailToCustomer><Date>{d['datum']}</Date><DueDate>{d['vervaldatum']}</DueDate><Currency>EUR</Currency>{pdf}"
               f"<Contact>{el('ContactCode', d['relatie'])}{el('FullName', c['naam'])}{el('CountryCode', c['land'])}{el('City', c['plaats'])}{el('Zipcode', c['postcode'])}"
               f"{el('AddressLine_1', c['adres'])}{el('EmailAddress', c['email'])}{el('VATNumber', c['btw_nummer'])}<ContactType>Company</ContactType></Contact>"
               f"<InvoiceLines>{lines}</InvoiceLines></SalesInvoice></SalesInvoices>")
        res = self.soap("Sales", "ProcessSalesInvoices", sessionId=self.sid(), administrationId=self.admin, xmlDoc=xml)
        if not len(res) and (res.text or "").lstrip().startswith("<"):
            res = ET.fromstring(res.text.strip().encode())
        text = {e.tag.rsplit("}", 1)[-1]: (e.text or "") for e in res.iter()}
        if text.get("TotalSkipped") == "1":  # Yuki kent dit factuurnummer al
            return "stond al in Yuki"
        if text.get("TotalSucceeded") != "1":
            raise ProviderError(f"Yuki weigert de factuur: {text.get('Message', '')[:400] or 'geen reden opgegeven'}")
        return "verwerkt"

    def purchase(self, d):
        if not d.get("pdf"):
            raise ProviderError("Voeg eerst de pdf of foto van deze inkoopfactuur toe; Yuki boekt inkoop vanaf het bestand")
        r = self.soap("Archive", "UploadDocumentWithData", sessionID=self.sid(), fileName=d["pdf_naam"], data=base64.b64encode(d["pdf"]).decode(), folder=int(self.need("map")),
                      administrationID=self.admin, currency="EUR", amount=f"{d['incl']:.2f}", costCategory="", paymentMethod=0, project="", remarks=d["eigen_nummer"])
        return (r.text or "geupload").strip()


# ================================================================== Visma eAccounting
class Visma(Provider):
    key, name, auth, basic = "visma", "Visma eAccounting", "oauth", True
    base = "https://eaccountingapi.vismaonline.com/v2"
    auth_url, token_url = "https://identity.vismaonline.com/connect/authorize", "https://identity.vismaonline.com/connect/token"
    scopes = "ea:api offline_access ea:sales ea:purchase ea:accounting"
    fields = [("client_id", "Client ID", False, "Aan te vragen bij Visma (developer.visma.com)"), ("client_secret", "Client secret", True, "")]
    needs = [("betaaltermijn", "Betalingsvoorwaarde", "termijnen", True), ("v21", "Artikel verkoop 21%", "artikelen", True), ("v9", "Artikel verkoop 9%", "artikelen", False),
             ("v0", "Artikel verkoop 0%", "artikelen", False), ("vverlegd", "Artikel verkoop btw verlegd", "artikelen", False),
             ("kosten", "Standaard kostenrekening", "rekeningen", True), ("crediteuren", "Crediteurenrekening", "rekeningen", True), ("btw_inkoop", "Rekening te vorderen btw", "rekeningen", True)]
    kinds = {"klant", "leverancier", "verkoop", "inkoop", "document"}
    admins = False
    account = "Visma eAccounting-abonnement en API-toegang (client ID/secret) die Visma op aanvraag verstrekt."
    limits = ("Facturen komen als concept in Visma, met uw factuurnummer als referentie; Visma geeft bij definitief maken een eigen nummer. "
              "Pdf's gaan mee bij inkoop. Betalingen verwerkt u in Visma. Inkoop met verlegde btw of uit het buitenland boekt u in Visma.")

    def auth_extra(self, state):
        return {"prompt": "select_account", "acr_values": "service:44643EB1-3F76-4C1C-A672-402AE8085934"}

    def call(self, method, path, **kw):
        r = self.request(method, f"{self.base}/{path}", headers={"Authorization": f"Bearer {self.token()}"}, **kw)
        return r.json() if r.content else None

    def rows(self, path, **params):
        out, page = [], 1
        while True:
            d = self.call("GET", path, params={**params, "$page": page, "$pagesize": 1000})
            out += d["Data"]
            if page >= (d.get("Meta") or {}).get("TotalNumberOfPages", 1):
                return out
            page += 1

    def test(self):
        return self.call("GET", "companysettings").get("Name") or "verbinding werkt"

    def options(self):
        return {"termijnen": opts(self.rows("termsofpayments"), lambda t: t["Id"], lambda t: t["Name"]),
                "artikelen": opts(self.rows("articles"), lambda a: a["Id"], lambda a: f"{a['Number']} {a['Name']}"),
                "rekeningen": opts(self.rows("accounts"), lambda a: a["Number"], lambda a: f"{a['Number']} {a['Name']}")}

    def find_contact(self, kind, c):
        r = self.rows("customers" if kind == "klant" else "suppliers", **{"$filter": "Name eq '" + c["naam"].replace("'", "''") + "'"})
        return r[0]["Id"] if len(r) == 1 else None

    def contact(self, kind, c, remote):
        path = "customers" if kind == "klant" else "suppliers"
        if kind == "klant":
            if not c["postcode"] or not c["plaats"]:
                raise ProviderError(f"Vul bij {c['naam']} de postcode en plaats in; Visma vereist die")
            b = {"Name": c["naam"][:50], "InvoiceAddress1": c["adres"], "InvoicePostalCode": c["postcode"], "InvoiceCity": c["plaats"], "InvoiceCountryCode": c["land"],
                 "EmailAddress": c["email"], "Telephone": c["telefoon"], "VatNumber": c["btw_nummer"], "CorporateIdentityNumber": c["kvk"]}
        else:
            b = {"Name": c["naam"][:50], "Address1": c["adres"], "PostalCode": c["postcode"], "City": c["plaats"], "CountryCode": c["land"], "EmailAddress": c["email"],
                 "Telephone": c["telefoon"], "VatNumber": c["btw_nummer"], "CorporateIdentityNumber": c["kvk"]}
        b = {**{k: v for k, v in b.items() if v}, "TermsOfPaymentId": self.need("betaaltermijn"), **({"IsPrivatePerson": False} if kind == "klant" else {})}
        if remote:
            self.call("PUT", f"{path}/{remote}", json={**self.call("GET", f"{path}/{remote}"), **b})
            return remote
        return self.call("POST", path, json=b)["Id"]

    def find_invoice(self, kind, number, contact):
        path, field, who = ("customerinvoicedrafts", "YourReference", "CustomerId") if kind == "verkoop" else ("supplierinvoicedrafts", "InvoiceNumber", "SupplierId")
        return next((r["Id"] for r in self.rows(path) if r.get(field) == number and r.get(who) == contact), None)

    def sale(self, d):
        c, credit = d["contact"], d["incl"] < 0
        s = -1 if credit else 1
        return self.call("POST", "customerinvoicedrafts", json={
            "CustomerId": d["relatie"], "RotReducedInvoicingType": 0, "InvoiceCustomerName": c["naam"][:50], "InvoicePostalCode": c["postcode"], "InvoiceCity": c["plaats"],
            "InvoiceCountryCode": c["land"], "EuThirdParty": False, "CustomerIsPrivatePerson": False, "IsCreditInvoice": credit, "YourReference": d["nummer"], "InvoiceDate": str(d["datum"]),
            "Rows": [{"LineNumber": i, "ArticleId": self.need(l["btw_soort"]), "IsTextRow": False, "Text": l["omschrijving"], "UnitPrice": abs(l["bedrag"]),
                      "Quantity": s * (1 if l["bedrag"] >= 0 else -1)} for i, l in enumerate(d["regels"], 1)]})["Id"]

    def purchase(self, d):
        if any(l["btw_soort"] not in ("i21", "i9", "i0") for l in d["regels"]):
            raise ProviderError("Inkoop met verlegde btw of uit het buitenland boekt u zelf in Visma")

        def row(n, acc, amount, debit, text):
            deb = debit if amount >= 0 else not debit
            return {"LineNumber": n, "AccountNumber": int(acc), "DebitAmount": abs(amount) if deb else 0, "CreditAmount": 0 if deb else abs(amount), "TransactionText": text[:100]}
        rows = [row(1, self.need("crediteuren"), d["incl"], False, d["nummer"])]
        rows += [row(i, self.cost(l["categorie"]), l["bedrag"], True, l["omschrijving"]) for i, l in enumerate(d["regels"], 2)]
        if d["incl"] != d["excl"]:
            rows.append(row(len(rows) + 1, self.need("btw_inkoop"), round(d["incl"] - d["excl"], 2), True, "Btw"))
        return self.call("POST", "supplierinvoicedrafts", json={
            "SupplierId": d["relatie"], "InvoiceNumber": d["nummer"][:50], "InvoiceDate": str(d["datum"]), "DueDate": str(d["vervaldatum"]), "CurrencyCode": "EUR",
            "TotalAmount": abs(d["incl"]), "Vat": abs(round(d["incl"] - d["excl"], 2)), "IsCreditInvoice": d["incl"] < 0, "Rows": rows})["Id"]

    def document(self, kind, d):
        if kind == "verkoop":
            return "niet ondersteund"
        a = self.call("POST", "attachments", json={"ContentType": d["mime"], "FileName": d["naam"], "Data": base64.b64encode(d["inhoud"]).decode()})
        self.call("POST", "attachmentlinks", json={"DocumentId": d["factuur"], "DocumentType": 4, "AttachmentIds": [a["Id"]]})
        return a["Id"]


# ================================================================== eigen boekhoud-API
class Eigen(Provider):
    key, name = "eigen", "Eigen boekhoud-API"
    fields = [("url", "Webadres van de API", False, "Begint met https://"), ("token", "API-sleutel", True, ""), ("ondertekensleutel", "Ondertekensleutel (HMAC)", True, "Minstens 16 tekens; dezelfde bij de ontvanger")]
    admins = False
    account = "Een eigen API die het formaat uit docs/BOEKHOUDING.md volgt."
    limits = "De ontvanger moet dezelfde Idempotency-Key maximaal één keer verwerken."

    def call(self, method, path, body: dict | None = None, idem: str = ""):
        raw, ts = json.dumps(body, default=str, ensure_ascii=False).encode() if body is not None else b"", str(int(time.time()))
        sig = hmac.new(self.field("ondertekensleutel").encode(), f"{ts}.{method}.{path}.".encode() + raw, hashlib.sha256).hexdigest()
        h = {"Authorization": f"Bearer {self.field('token')}", "X-Clean-Timestamp": ts, "X-Clean-Signature": f"sha256={sig}", "Content-Type": "application/json"}
        if idem:
            h["Idempotency-Key"] = idem
        r = self.request(method, f"{self.field('url').rstrip('/')}{path}", headers=h, content=raw)
        return r.json()

    def test(self):
        return str(self.call("GET", "/status").get("naam") or "verbinding werkt")

    def _post(self, path, body, idem):
        rid = self.call("POST", path, body, idem).get("id")
        if not rid:
            raise Uncertain("De eigen API gaf geen id terug")
        return str(rid)

    def contact(self, kind, c, remote):
        if remote:
            self.call("PUT", f"/relaties/{remote}", {"soort": kind, **c})
            return remote
        return self._post("/relaties", {"soort": kind, **c}, f"{kind}-{c['id']}")

    def find_invoice(self, kind, number, contact):
        r = self.call("GET", f"/{kind}facturen?{urlencode({'nummer': number, 'relatie': contact})}")
        return str(r["facturen"][0]["id"]) if r.get("facturen") else None

    @staticmethod
    def _clean(d): return {k: v for k, v in d.items() if k not in ("pdf", "pdf_naam", "contact")}

    def sale(self, d): return self._post("/verkoopfacturen", self._clean(d), f"verkoop-{d['nummer']}")
    def purchase(self, d): return self._post("/inkoopfacturen", self._clean(d), f"inkoop-{d['eigen_nummer']}")
    def payment(self, kind, p): return self._post("/betalingen", {"soort": kind, **p}, f"betaling-{kind}-{p['id']}")

    def document(self, kind, d):
        return self._post("/documenten", {**d, "soort": kind, "inhoud": base64.b64encode(d["inhoud"]).decode()}, f"document-{kind}-{d['id']}")


PROVIDERS = {p.key: p for p in (Exact, Moneybird, EBoekhouden, Twinfield, SnelStart, Afas, Yuki, Visma, Eigen)}
