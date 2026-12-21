"""E-mailopmaak: blokken -> e-mailveilige HTML (tabellen, inline stijl), HTML -> platte tekst, personalisatie.

Er worden bewust geen trackingpixels of omgeleide links toegevoegd.
"""
import html as H
import re

from .config import settings

NAVY, BLUE, GREEN = "#0B2545", "#1D6FD8", "#16A34A"
FIELDS = {"voornaam": "first_name", "achternaam": "last_name", "bedrijf": "company", "email": "email"}
SAMPLE = {"first_name": "Voornaam", "last_name": "Achternaam", "company": "Voorbeeld B.V.", "email": "ontvanger@voorbeeld.nl",
          "token": "voorbeeld"}
_SAFE_URL = re.compile(r"^(https?://|mailto:|tel:|\{\{)", re.I)


def safe_url(u: str) -> str:
    u = (u or "").strip()
    return u if _SAFE_URL.match(u) else ""


def sanitize_html(src: str) -> str:
    """Verwijdert scripts, event-handlers en javascript:-links (de editor-preview draait daarnaast in een sandbox)."""
    s = re.sub(r"<\s*(script|iframe|object|embed|form)\b.*?<\s*/\s*\1\s*>", "", src or "", flags=re.I | re.S)
    s = re.sub(r"<\s*(script|iframe|object|embed|form|meta|base)\b[^>]*>", "", s, flags=re.I)
    s = re.sub(r"\son\w+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", s, flags=re.I)
    s = re.sub(r"(href|src)\s*=\s*([\"'])\s*(javascript|vbscript|data):[^\"']*\2", r'\1="#"', s, flags=re.I)
    return s


def _inline(text: str) -> str:
    """Eenvoudige opmaak in tekstblokken: **vet**, *cursief*, [tekst](https://...), regeleinden."""
    t = H.escape(text or "")
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)", r"<em>\1</em>", t)

    def link(m):
        url = safe_url(H.unescape(m.group(2)))
        return f'<a href="{H.escape(url)}" style="color:{BLUE}">{m.group(1)}</a>' if url else m.group(1)
    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, t)
    return t.replace("\n", "<br>")


def block_html(b: dict) -> str:
    t = b.get("type")
    align = b.get("uitlijning") if b.get("uitlijning") in ("left", "center", "right") else "left"
    if t == "kop":
        size = 26 if b.get("niveau", 1) == 1 else 20
        return (f'<tr><td style="padding:16px 32px 4px;text-align:{align}"><h{1 if size == 26 else 2} style="margin:0;font-size:{size}px;'
                f'line-height:1.25;color:{NAVY};font-family:Arial,Helvetica,sans-serif">{_inline(b.get("tekst", ""))}</h{1 if size == 26 else 2}></td></tr>')
    if t == "tekst":
        return (f'<tr><td style="padding:8px 32px;text-align:{align};font-size:16px;line-height:1.55;color:#1f2937;'
                f'font-family:Arial,Helvetica,sans-serif">{_inline(b.get("tekst", ""))}</td></tr>')
    if t == "afbeelding":
        url = safe_url(b.get("url", ""))
        if not url:
            return ""
        w = max(10, min(100, int(b.get("breedte") or 100)))
        img = (f'<img src="{H.escape(url)}" alt="{H.escape(b.get("alt", ""))}" width="{int(536 * w / 100)}" '
               f'style="display:block;width:{w}%;max-width:100%;height:auto;border:0;margin:0 auto">')
        link = safe_url(b.get("link", ""))
        if link:
            img = f'<a href="{H.escape(link)}">{img}</a>'
        return f'<tr><td style="padding:8px 32px;text-align:center">{img}</td></tr>'
    if t == "knop":
        url = safe_url(b.get("url", ""))
        color = b.get("kleur") if re.fullmatch(r"#[0-9a-fA-F]{6}", b.get("kleur") or "") else GREEN
        return (f'<tr><td style="padding:12px 32px;text-align:{align if align != "left" else "center"}">'
                f'<a href="{H.escape(url or "#")}" style="display:inline-block;background:{color};color:#ffffff;text-decoration:none;'
                f'font-weight:bold;font-size:16px;padding:12px 24px;border-radius:6px;font-family:Arial,Helvetica,sans-serif">'
                f'{H.escape(b.get("tekst", "Lees meer"))}</a></td></tr>')
    if t == "scheiding":
        return '<tr><td style="padding:12px 32px"><hr style="border:0;border-top:1px solid #e5e7eb;margin:0"></td></tr>'
    if t == "ruimte":
        h = max(4, min(120, int(b.get("hoogte") or 24)))
        return f'<tr><td style="height:{h}px;line-height:{h}px;font-size:0">&nbsp;</td></tr>'
    if t == "logo":
        return (f'<tr><td style="padding:20px 32px 8px;text-align:{align}"><img src="{settings.public_url.rstrip("/")}/img/logo.png" '
                f'alt="Clean Schoonmaakbedrijf" width="200" style="width:200px;max-width:60%;height:auto;border:0"></td></tr>')
    if t == "kolommen":
        cell = ('<td class="col" width="50%" valign="top" style="padding:8px 16px;font-size:15px;line-height:1.5;color:#1f2937;'
                'font-family:Arial,Helvetica,sans-serif">{}</td>')
        return (f'<tr><td style="padding:0 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>'
                f'{cell.format(_inline(b.get("links", "")))}{cell.format(_inline(b.get("rechts", "")))}</tr></table></td></tr>')
    if t == "html":
        return f'<tr><td style="padding:8px 32px">{sanitize_html(b.get("html", ""))}</td></tr>'
    return ""


def wrap(inner_rows: str, preheader: str = "") -> str:
    pre = (f'<div style="display:none;max-height:0;overflow:hidden;opacity:0">{H.escape(preheader)}</div>' if preheader else "")
    return ('<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="color-scheme" content="light"><style>@media (max-width:620px){.container{width:100%!important}'
            '.col{display:block!important;width:100%!important}}</style></head>'
            f'<body style="margin:0;padding:0;background:#f3f6fa">{pre}<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
            'style="background:#f3f6fa"><tr><td align="center" style="padding:24px 8px"><table role="presentation" class="container" '
            'width="600" cellspacing="0" cellpadding="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:8px;'
            f'border-top:6px solid {NAVY}">{inner_rows}<tr><td style="height:16px"></td></tr></table></td></tr></table></body></html>')


def footer_html(footer: str, unsub_text: str) -> str:
    return (f'<tr><td style="padding:16px 32px;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.5;color:#6b7280;'
            f'font-family:Arial,Helvetica,sans-serif;text-align:center">{H.escape(footer)}<br>{H.escape(unsub_text)}: '
            f'<a href="{{{{afmeldlink}}}}" style="color:#6b7280">{{{{afmeldlink}}}}</a></td></tr>')


def build_html(mode: str, blocks: list, raw_html: str, footer: dict | None = None) -> str:
    """footer=None: transactioneel (geen afmeldvoet). Bij campagnes wordt de afmeldvoet altijd toegevoegd als de
    inhoud zelf geen {{afmeldlink}} bevat (afmelden moet altijd mogelijk zijn)."""
    if mode == "html":
        out = sanitize_html(raw_html)
        if footer and "{{afmeldlink}}" not in out:
            foot = ('<div style="padding:16px;font-size:12px;color:#6b7280;text-align:center;font-family:Arial,sans-serif">'
                    f'{H.escape(footer["voettekst"])}<br>{H.escape(footer["afmeldtekst"])}: <a href="{{{{afmeldlink}}}}">{{{{afmeldlink}}}}</a></div>')
            out = out.replace("</body>", foot + "</body>") if "</body>" in out.lower() else out + foot
        return out
    rows = "".join(block_html(b) for b in blocks or [])
    if footer:
        has_link = any("{{afmeldlink}}" in str(b) for b in blocks or [])
        rows += footer_html(footer["voettekst"], footer["afmeldtekst"]) if not has_link else ""
    return wrap(rows)


def html_to_text(src: str) -> str:
    s = re.sub(r"<\s*(style|head|script)\b.*?<\s*/\s*\1\s*>", "", src or "", flags=re.I | re.S)
    s = re.sub(r'<div style="display:none[^>]*>.*?</div>', "", s, flags=re.S)
    s = re.sub(r'<a\s[^>]*href="([^"]+)"[^>]*>(.*?)</a>',
               lambda m: m.group(2) if re.sub("<[^>]+>", "", m.group(2)).strip() == m.group(1) else f"{m.group(2)} ({m.group(1)})", s,
               flags=re.I | re.S)
    s = re.sub(r"<\s*br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"<\s*/\s*(p|h[1-6]|tr|div|li|table)\s*>", "\n\n", s, flags=re.I)
    s = re.sub(r"<\s*hr[^>]*>", "\n----------------------------------------\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = H.unescape(s).replace("\xa0", " ")
    s = "\n".join(line.strip() for line in s.splitlines())
    return re.sub(r"\n{3,}", "\n\n", s).strip()


def unsubscribe_url(token: str) -> str:
    return f"{settings.public_url.rstrip('/')}/u/{token}"


def personalize(text: str, contact: dict | None, is_html: bool) -> str:
    c = contact or {}

    def val(key):
        if key == "afmeldlink":
            return unsubscribe_url(c.get("token", "")) if c.get("token") else ""
        if key == "naam":
            v = f"{c.get('first_name', '')} {c.get('last_name', '')}".strip()
        else:
            v = c.get(FIELDS.get(key, ""), "") if key in FIELDS else None
            if v is None:
                return "{{" + key + "}}"
        return H.escape(v or "") if is_html else (v or "")
    return re.sub(r"\{\{\s*(\w+)\s*\}\}", lambda m: val(m.group(1)), text or "")
