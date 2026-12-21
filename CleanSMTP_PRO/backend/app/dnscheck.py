"""Controle van SPF, DKIM, DMARC en MX via DNS (dnspython, gratis). Er wordt niets aangepast: alleen gelezen en advies."""
import base64

import dns.exception
import dns.resolver
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa


def _txt(name: str) -> list[str]:
    try:
        ans = dns.resolver.resolve(name, "TXT", lifetime=6)
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return []
    return [b"".join(r.strings).decode(errors="replace") for r in ans]


def _mx(name: str) -> list[str]:
    try:
        ans = dns.resolver.resolve(name, "MX", lifetime=6)
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return []
    return [f"{r.preference} {str(r.exchange).rstrip('.')}" for r in ans]


def generate_dkim() -> tuple[str, str]:
    """RSA-2048-sleutelpaar. Geeft (private PEM, publieke sleutel base64 voor het DNS-record)."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.TraditionalOpenSSL,
                            serialization.NoEncryption()).decode()
    pub = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    return pem, base64.b64encode(pub).decode()


def _tags(rec: str) -> dict:
    out = {}
    for part in rec.split(";"):
        if "=" in part:
            k, _, v = part.strip().partition("=")
            out[k.strip().lower()] = v.strip()
    return out


def check(domain: str, selector: str, dkim_public: str, smtp_hosts: list[str] | None = None) -> dict:
    res: dict = {}
    try:
        spf = [r for r in _txt(domain) if r.lower().startswith("v=spf1")]
        if not spf:
            res["spf"] = {"ok": False, "record": "", "advies": f'Voeg een TXT-record toe op {domain}, bv. "v=spf1 mx include:<uw provider> -all".'}
        elif len(spf) > 1:
            res["spf"] = {"ok": False, "record": " | ".join(spf), "advies": "Er mag maar één SPF-record zijn; voeg ze samen."}
        else:
            r = spf[0]
            hint = ""
            if r.rstrip().endswith("+all"):
                hint = "'+all' staat iedereen toe; gebruik '-all' of '~all'."
            elif not (r.rstrip().endswith("-all") or r.rstrip().endswith("~all")):
                hint = "Sluit af met '-all' (of '~all')."
            missing = [h for h in smtp_hosts or [] if h and h not in ("localhost", "127.0.0.1") and ".".join(h.split(".")[-2:]) not in r]
            if missing:
                hint += (" Controleer of uw SMTP-server(s) " + ", ".join(missing) + " in het record zijn opgenomen "
                         "(via include:, a:, mx of ip4:).")
            res["spf"] = {"ok": not r.rstrip().endswith("+all") and r.rstrip()[-4:] in ("-all", "~all"), "record": r, "advies": hint.strip() or "In orde."}
        name = f"{selector}._domainkey.{domain}"
        dk = [r for r in _txt(name) if "p=" in r]
        if not dk:
            res["dkim"] = {"ok": False, "record": "", "naam": name,
                           "advies": f"Voeg een TXT-record toe op {name} met de waarde die hier bij het domein staat."}
        else:
            p = _tags(dk[0]).get("p", "").replace(" ", "")
            same = bool(dkim_public) and p == dkim_public
            res["dkim"] = {"ok": same, "record": dk[0][:120] + ("…" if len(dk[0]) > 120 else ""), "naam": name,
                           "advies": "In orde: de publieke sleutel komt overeen." if same else
                           ("Het record bevat een andere sleutel dan deze app gebruikt." if dkim_public else "Genereer eerst een DKIM-sleutel.")}
        dm = [r for r in _txt(f"_dmarc.{domain}") if r.lower().startswith("v=dmarc1")]
        if not dm:
            res["dmarc"] = {"ok": False, "record": "", "advies": f'Voeg een TXT-record toe op _dmarc.{domain}, bv. "v=DMARC1; p=none; rua=mailto:dmarc@{domain}" '
                                                                 "en verhoog later naar p=quarantine of p=reject."}
        else:
            pol = _tags(dm[0]).get("p", "")
            res["dmarc"] = {"ok": pol in ("none", "quarantine", "reject"), "record": dm[0], "beleid": pol,
                            "advies": "In orde." if pol in ("quarantine", "reject") else
                            "Beleid p=none controleert alleen; zet na controle op quarantine of reject." if pol == "none" else "Ongeldig beleid (p=)."}
        mx = _mx(domain)
        res["mx"] = {"ok": bool(mx), "record": ", ".join(mx), "advies": "In orde." if mx else "Geen MX-record: antwoorden en bounces komen niet aan."}
        res["fout"] = ""
    except dns.exception.DNSException as e:
        res["fout"] = f"DNS-opvraging mislukt ({type(e).__name__}). Is er internetverbinding/DNS beschikbaar?"
    return res
