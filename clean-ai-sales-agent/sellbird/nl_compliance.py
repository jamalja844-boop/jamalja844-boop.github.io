"""Dutch rules for cold business email (compliance.nl_b2b).

Telecommunicatiewet art. 11.7: unsolicited commercial email to a natural
person (an eenmanszaak, v.o.f., c.v. or maatschap is run by natural persons)
needs prior consent; to a rechtspersoon (B.V., N.V., stichting, vereniging,
VvE, coöperatie) it may go without consent, provided every email says who
sends it and how to stop. The AVG still applies to a named contact person:
legitimate interest, telling them where their details came from (art. 14),
and honouring an objection at once.

So with nl_b2b on, a first cold email goes out only when
  * the company is recognisably a rechtspersoon by its name, or you recorded
    the basis for this person yourself (``sellbird grondslag``), and
  * you approved it by hand: autopilot never sends cold email.
Everything else waits in the Outbox with the reason in Dutch.

shortcut: the legal form is read from the company name; a B.V. that doesn't
say so in its name waits for you to record the basis. A KvK lookup would
settle it automatically but needs a paid KvK API key.
"""

from __future__ import annotations

import re

BASIS_KEY = "nl_basis:"
BASES = {
    "rechtspersoon": "Rechtspersoon (B.V., N.V., stichting, vereniging, VvE): opt-outregime",
    "toestemming": "Vooraf gegeven toestemming van deze persoon",
    "klant": "Bestaande klantrelatie (eigen vergelijkbare diensten)",
}
NL_PREFIX = "NL-regels: "
NOT_APPROVED = (NL_PREFIX + "koude e-mail gaat alleen weg na uw eigen goedkeuring "
                "(autopilot verstuurt geen acquisitiemail).")

_RECHTSPERSOON_RE = re.compile(
    r"(?<![a-z])(?:b\.?\s?v\.?|n\.?\s?v\.?|stichting|vereniging|vve|cooperatie|u\.a\.?"
    r"|gemeente|provincie|waterschap|ziekenhuis|kerkgenootschap)(?![a-z])")
_NATUURLIJK_RE = re.compile(
    r"(?<![a-z])(?:eenmanszaak|v\.?\s?o\.?\s?f\.?|vennootschap onder firma|c\.v\.|"
    r"commanditaire vennootschap|maatschap)(?![a-z])")


def _fold(text: str) -> str:
    return (text or "").lower().replace("ö", "o").replace("é", "e")


def legal_form(company_name: str) -> str:
    """'rechtspersoon', 'natuurlijk' or '' (can't tell) from a company name."""
    name = _fold(company_name)
    if _NATUURLIJK_RE.search(name):
        return "natuurlijk"
    if _RECHTSPERSOON_RE.search(name):
        return "rechtspersoon"
    return ""


async def basis_problem(state, prospect) -> str:
    """Why this person may not get a cold email under Dutch rules, or ""."""
    recorded = await state.get_setting(BASIS_KEY + prospect.id)
    if recorded in BASES:
        return ""
    form = legal_form(getattr(prospect, "company", ""))
    if form == "rechtspersoon":
        return ""
    if form == "natuurlijk":
        return (NL_PREFIX + "dit bedrijf lijkt een eenmanszaak, v.o.f. of c.v. (natuurlijke "
                "personen): koude e-mail mag alleen met voorafgaande toestemming (Tw art. 11.7). "
                "Leg toestemming vast met 'Grondslag vastleggen' of verwijder deze e-mail.")
    return (NL_PREFIX + "rechtsvorm onbekend. Controleer bij de KvK of dit een rechtspersoon is "
            "(B.V., N.V., stichting, vereniging, VvE) en leg de grondslag vast met "
            "'Grondslag vastleggen'; daarna kunt u opnieuw goedkeuren.")


async def record_basis(state, prospect_id: str, basis: str) -> None:
    if basis not in BASES:
        raise ValueError(f"onbekende grondslag '{basis}': kies uit {', '.join(BASES)}")
    await state.set_setting(BASIS_KEY + prospect_id, basis)
    await state.log_action("nl_basis_recorded", "you", {"prospect_id": prospect_id, "basis": basis})
