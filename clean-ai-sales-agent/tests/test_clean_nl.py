"""Dutch additions: opt-out wording, the opt-out line, and the nl_b2b rules."""

import os
import tempfile

import pytest
import pytest_asyncio

from sellbird.agents.handler import _escalates, _flat, _opt_out_reason
from sellbird.config import ComplianceConfig, compliance_footer_lines
from sellbird.models.prospect import Prospect
from sellbird.nl_compliance import NOT_APPROVED, basis_problem, legal_form, record_basis
from sellbird.state import StateManager


@pytest.mark.parametrize("reply", [
    "Meld mij af aub.",
    "Wilt u mij verwijderen uit uw mailinglijst?",
    "Verwijder mij.",
    "Haal ons van de lijst.",
    "Graag geen e-mails meer.",
    "Wij hebben geen interesse.",
    "Geen interesse, bedankt.",
    "Niet geïnteresseerd.",
    "Stop met mailen alstublieft.",
    "Nee bedankt",
    "Nee, dank u wel.",
    "afmelden",
    "Neem geen contact meer met ons op.",
    "Wij willen niet meer benaderen worden. Niet meer mailen.",
])
def test_dutch_opt_outs_are_honoured(reply):
    assert _opt_out_reason(reply, reply), reply


@pytest.mark.parametrize("reply", [
    "Als u geen interesse heeft hoor ik het graag.",
    "Geen interesse in een jaarcontract, maar wel in een eenmalige schoonmaak.",
    "Kunt u een offerte sturen voor 400 m2 kantoor?",
    "Verwijder de vloerbehandeling uit de offerte.",
    "Nee, bedankt voor uw snelle reactie! Dinsdag past prima.",
    "Wat kost glasbewassing per maand?",
])
def test_dutch_questions_are_not_opt_outs(reply):
    assert _opt_out_reason(reply, reply) is None, reply


def test_dutch_legal_threats_go_to_a_human():
    assert _escalates(_flat("Ik schakel mijn advocaat in."))
    assert _escalates(_flat("Ik dien een klacht in bij de Autoriteit Persoonsgegevens."))
    assert not _escalates(_flat("De deur rechterkant mag ook mee."))


def test_dutch_opt_out_line_is_accepted_and_footer_has_source():
    c = ComplianceConfig(
        opt_out_line="Geen interesse? Laat het me weten, dan mail ik u niet meer.",
        postal_address="Voorbeeld B.V., Straat 1, 1234 AB Plaats",
        source_line="Uw zakelijke gegevens komen van uw eigen website.",
        nl_b2b=True,
    )

    class Cfg:
        compliance = c
    lines = compliance_footer_lines(Cfg())
    assert lines == [c.postal_address, c.source_line, c.opt_out_line]
    with pytest.raises(ValueError):
        ComplianceConfig(opt_out_line="Klik hier om af te melden")


@pytest.mark.parametrize("name,form", [
    ("Voorbeeld Kantoren B.V.", "rechtspersoon"),
    ("Voorbeeld BV", "rechtspersoon"),
    ("Stichting Voorbeeld", "rechtspersoon"),
    ("VvE Voorbeeldflat", "rechtspersoon"),
    ("Coöperatie Voorbeeld U.A.", "rechtspersoon"),
    ("Jansen & Zn V.O.F.", "natuurlijk"),
    ("Voorbeeld C.V.", "natuurlijk"),
    ("Jansen CV-service", ""),
    ("Bakkerij Voorbeeld", ""),
    ("ABV Kantoor", ""),
])
def test_legal_form_from_name(name, form):
    assert legal_form(name) == form


@pytest_asyncio.fixture
async def state():
    with tempfile.TemporaryDirectory() as tmpdir:
        sm = StateManager(os.path.join(tmpdir, "test.db"))
        await sm.init_db()
        yield sm


@pytest.mark.asyncio
async def test_basis_unknown_until_recorded(state):
    pid = await state.add_prospect(Prospect(first_name="Sam", company="Bakkerij Voorbeeld",
                                            email="sam@bakkerij.example", email_status="verified"))
    prospect = await state.get_prospect(pid)
    assert "rechtsvorm onbekend" in await basis_problem(state, prospect)
    await record_basis(state, pid, "rechtspersoon")
    assert await basis_problem(state, prospect) == ""
    with pytest.raises(ValueError):
        await record_basis(state, pid, "omdat het kan")


@pytest.mark.asyncio
async def test_nl_rules_hold_cold_email_until_basis_and_your_approval(state):
    from tests.test_outbox_native import FakeProvider, _now_iso, make_sender
    pid = await state.add_prospect(Prospect(first_name="Sam", company="Bakkerij Voorbeeld",
                                            email="sam@bakkerij.example", email_status="verified",
                                            email_verified=True))
    provider = FakeProvider()
    sender = make_sender(state, provider, require_approval=False)
    sender.config.compliance = ComplianceConfig(nl_b2b=True)
    await state.add_outbox_item(prospect_id=pid, to_email="sam@bakkerij.example",
                                subject="schoonmaak", body="Hallo Sam, een vraag?",
                                send_at=_now_iso(), status="approved", campaign_id="c1", step=1,
                                approved_by="autopilot")
    await sender._drain_due()
    held = await state.get_outbox(status="pending_review")
    assert provider.sent == [] and "rechtsvorm onbekend" in held[0]["error"]

    await record_basis(state, pid, "rechtspersoon")
    await state.update_outbox_item(held[0]["id"], status="approved")
    await sender._drain_due()
    held = await state.get_outbox(status="pending_review")
    assert provider.sent == [] and held[0]["error"] == NOT_APPROVED

    await state.approve_outbox(held[0]["id"])
    await sender._drain_due()
    assert [m["to"] for m in provider.sent] == ["sam@bakkerij.example"]


@pytest.mark.parametrize("text,expected", [
    ("Kunt u een offerte sturen voor ons kantoor van 400 m2?", True),
    ("Wat kost glasbewassing per maand?", True),
    ("Graag een vrijblijvende prijsopgave.", True),
    ("Kom gerust langs voor een bezichtiging.", True),
    ("Bedankt, we zijn tevreden met onze huidige schoonmaker.", False),
    ("Wij hebben geen interesse.", False),
])
def test_quote_requests_are_recognised(text, expected):
    from sellbird.agents.handler import is_quote_request
    assert is_quote_request(text) is expected
