"""Openbare pagina's zonder inloggen: afmelden (ook RFC 8058 one-click), aanmelding bevestigen, afbeeldingen.
Een GET-verzoek wijzigt niets (linkscanners van virusscanners klikken soms automatisch); de actie volgt na de knop (POST)."""
import html as H

from fastapi import APIRouter, Depends, Request
from fastapi.responses import FileResponse, HTMLResponse, Response
from sqlalchemy.orm import Session

from ..core.config import COMPANY, LOGO
from ..core.crypto import load_bytes
from ..core.db import get_db, now
from ..core.models import StoredFile
from ..core.security import client_ip
from ..models import Contact, Suppression
from ..sender import event, unsubscribe

router = APIRouter(tags=["openbaar"])


def page(title: str, body: str, status: int = 200) -> HTMLResponse:
    c = COMPANY
    return HTMLResponse(status_code=status, headers={"Cache-Control": "no-store", "X-Robots-Tag": "noindex"}, content=f"""<!DOCTYPE html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{H.escape(title)}</title>
<style>body{{margin:0;font-family:Arial,Helvetica,sans-serif;background:#f3f6fa;color:#1f2937}}.k{{max-width:520px;margin:40px auto;background:#fff;
border-top:6px solid #0B2545;border-radius:8px;padding:28px;box-shadow:0 2px 10px rgba(0,0,0,.06)}}h1{{color:#0B2545;font-size:22px}}
button{{background:#0B2545;color:#fff;border:0;border-radius:6px;padding:12px 20px;font-size:16px;cursor:pointer}}
.ok{{color:#16A34A}}small{{color:#6b7280}}img{{max-width:200px}}</style></head><body><div class="k">
<img src="/img/logo.png" alt="{H.escape(c['name'])}"><h1>{H.escape(title)}</h1>{body}
<p><small>{H.escape(c['name'])} · {H.escape(c['address'])}, {H.escape(c['postal'])} {H.escape(c['city'])} · {H.escape(c['phone'])} ·
{H.escape(c['email'])}</small></p></div></body></html>""")


def _contact(db, token) -> Contact | None:
    return db.query(Contact).filter_by(token=token).first() if token and len(token) < 80 else None


def _mask(e: str) -> str:
    user, _, dom = e.partition("@")
    return (user[:2] + "•••@" + dom) if dom else e


@router.get("/u/{token}", include_in_schema=False)
def unsubscribe_page(token: str, db: Session = Depends(get_db)):
    c = _contact(db, token)
    if not c:
        return page("Link ongeldig", "<p>Deze afmeldlink is niet (meer) geldig. Neem contact met ons op als u geen e-mail meer wilt ontvangen.</p>", 404)
    if c.status == "afgemeld":
        return page("U bent afgemeld", f"<p class='ok'>{H.escape(_mask(c.email))} ontvangt geen nieuwsbrieven of campagnes meer.</p>")
    return page("Afmelden", f"<p>Wilt u <b>{H.escape(_mask(c.email))}</b> afmelden voor nieuwsbrieven en campagnes van "
                f"{H.escape(COMPANY['name'])}?</p><form method='post'><button type='submit'>Ja, afmelden</button></form>"
                "<p><small>Berichten over lopende opdrachten (zoals facturen) blijft u ontvangen.</small></p>")


@router.post("/u/{token}", include_in_schema=False)
async def unsubscribe_do(token: str, request: Request, db: Session = Depends(get_db)):
    c = _contact(db, token)
    if not c:
        return page("Link ongeldig", "<p>Deze afmeldlink is niet (meer) geldig.</p>", 404)
    form = (await request.body()).decode(errors="replace")
    how = "one-click (List-Unsubscribe-Post)" if "List-Unsubscribe=One-Click" in form else "afmeldpagina"
    unsubscribe(db, c, how, client_ip(request))
    return page("U bent afgemeld", f"<p class='ok'>Gelukt. {H.escape(_mask(c.email))} ontvangt geen nieuwsbrieven of campagnes meer.</p>")


@router.get("/c/{token}", include_in_schema=False)
def confirm_page(token: str, db: Session = Depends(get_db)):
    c = _contact(db, token)
    if not c or c.status not in ("wacht_op_bevestiging", "actief"):
        return page("Link ongeldig", "<p>Deze bevestigingslink is niet (meer) geldig.</p>", 404)
    if c.status == "actief":
        return page("Al bevestigd", "<p class='ok'>Uw aanmelding is al bevestigd.</p>")
    return page("Aanmelding bevestigen", f"<p>Bevestig dat <b>{H.escape(_mask(c.email))}</b> e-mail van {H.escape(COMPANY['name'])} "
                "wil ontvangen.</p><form method='post'><button type='submit'>Ja, ik wil e-mail ontvangen</button></form>"
                "<p><small>Heeft u zich niet aangemeld? Dan kunt u dit bericht negeren; u ontvangt dan niets.</small></p>")


@router.post("/c/{token}", include_in_schema=False)
def confirm_do(token: str, request: Request, db: Session = Depends(get_db)):
    c = _contact(db, token)
    if not c or c.status != "wacht_op_bevestiging":
        return page("Link ongeldig", "<p>Deze bevestigingslink is niet (meer) geldig.</p>", 404)
    c.status, c.basis, c.consent_at, c.consent_ip, c.unsubscribed_at = "actief", "toestemming", now(), client_ip(request), None
    # een eigen, bevestigde heraanmelding heft een eerdere afmelding op
    db.query(Suppression).filter_by(email=c.email, reason="afgemeld").delete()
    c.consent_text = (c.consent_text + " | bevestigd via e-maillink (dubbele opt-in)").strip(" |")
    event(db, "aangemeld", email=c.email, detail="dubbele opt-in bevestigd")
    db.commit()
    return page("Bedankt!", "<p class='ok'>Uw aanmelding is bevestigd. U kunt zich altijd afmelden via de link onder elke e-mail.</p>")


@router.get("/img/logo.png", include_in_schema=False)
def logo():
    return FileResponse(LOGO, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


@router.get("/img/{sha}", include_in_schema=False)
def image(sha: str, db: Session = Depends(get_db)):
    f = db.query(StoredFile).filter_by(sha256=sha, owner_type="afbeelding").first() if len(sha) == 64 else None
    if not f:
        return Response(status_code=404)
    return Response(load_bytes(f.path), media_type=f.mime, headers={"Cache-Control": "public, max-age=604800"})
