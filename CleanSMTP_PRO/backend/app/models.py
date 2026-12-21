"""Tabellen van CLEAN SMTP PRO.

- Wachtwoorden van SMTP-accounts en DKIM-sleutels worden versleuteld opgeslagen (core.crypto, Fernet).
- Er worden geen open- of klikgegevens bijgehouden: er zijn geen trackingpixels of omgeleide links.
  Het dashboard toont uitsluitend wat de SMTP-server werkelijk heeft geantwoord.
"""
import secrets
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .core.db import Base, now
from .core.models import *  # noqa: F401,F403  (gedeelde tabellen registreren)


def _token() -> str:
    return secrets.token_urlsafe(24)


class SmtpAccount(Base):
    __tablename__ = "smtp_accounts"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    host: Mapped[str] = mapped_column(String(200))
    port: Mapped[int] = mapped_column(Integer, default=587)
    security: Mapped[str] = mapped_column(String(10), default="starttls")  # starttls|ssl|geen
    username: Mapped[str] = mapped_column(String(200), default="")
    password: Mapped[str | None] = mapped_column(Text, nullable=True)  # versleuteld
    from_email: Mapped[str] = mapped_column(String(200))
    from_name: Mapped[str] = mapped_column(String(200), default="Clean Schoonmaakbedrijf B.V.")
    reply_to: Mapped[str] = mapped_column(String(200), default="")
    return_path: Mapped[str] = mapped_column(String(200), default="")  # envelope-afzender voor bounces (leeg = afzender)
    limit_hour: Mapped[int] = mapped_column(Integer, default=100)
    limit_day: Mapped[int] = mapped_column(Integer, default=500)
    purpose: Mapped[str] = mapped_column(String(20), default="beide")  # transactioneel|nieuwsbrief|beide
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str] = mapped_column(Text, default="")
    last_test_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_test_ok: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    last_test_msg: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    def public(self) -> dict:
        d = self.to_dict(exclude=("password",))
        d["password_set"] = bool(self.password)
        return d


class SenderDomain(Base):
    __tablename__ = "sender_domains"
    id: Mapped[int] = mapped_column(primary_key=True)
    domain: Mapped[str] = mapped_column(String(200), unique=True)
    dkim_selector: Mapped[str] = mapped_column(String(63), default="clean")
    dkim_private: Mapped[str | None] = mapped_column(Text, nullable=True)  # versleuteld PEM
    dkim_public: Mapped[str] = mapped_column(Text, default="")  # base64 voor DNS (p=...)
    dkim_sign: Mapped[bool] = mapped_column(Boolean, default=False)  # pas aanzetten als DNS-record klopt
    check_result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    def public(self) -> dict:
        d = self.to_dict(exclude=("dkim_private",))
        d["dkim_dns_naam"] = f"{self.dkim_selector}._domainkey.{self.domain}"
        d["dkim_dns_waarde"] = f"v=DKIM1; k=rsa; p={self.dkim_public}" if self.dkim_public else ""
        return d


class ContactList(Base):
    __tablename__ = "contact_lists"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    description: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ListMember(Base):
    __tablename__ = "list_members"
    list_id: Mapped[int] = mapped_column(ForeignKey("contact_lists.id", ondelete="CASCADE"), primary_key=True)
    contact_id: Mapped[int] = mapped_column(ForeignKey("contacts.id", ondelete="CASCADE"), primary_key=True, index=True)
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Contact(Base):
    """Grondslag (Telecommunicatiewet art. 11.7 / AVG):
    - 'toestemming': aantoonbare opt-in (bron, datum, tekst worden vastgelegd)
    - 'klant': bestaande klantrelatie, alleen voor eigen gelijksoortige diensten, met afmeldmogelijkheid
    - 'geen': mag geen nieuwsbrieven/campagnes ontvangen (wel transactionele berichten)
    """
    __tablename__ = "contacts"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)  # altijd kleine letters
    first_name: Mapped[str] = mapped_column(String(100), default="")
    last_name: Mapped[str] = mapped_column(String(100), default="")
    company: Mapped[str] = mapped_column(String(200), default="")
    basis: Mapped[str] = mapped_column(String(20), default="geen")  # toestemming|klant|geen
    consent_source: Mapped[str] = mapped_column(String(200), default="")
    consent_text: Mapped[str] = mapped_column(Text, default="")
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_ip: Mapped[str] = mapped_column(String(64), default="")
    status: Mapped[str] = mapped_column(String(20), default="actief")  # actief|wacht_op_bevestiging|afgemeld|bounce
    token: Mapped[str] = mapped_column(String(64), unique=True, default=_token)  # afmelden/bevestigen
    unsubscribed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Suppression(Base):
    """Adressen waar nooit (meer) naar verzonden wordt. Geldt ook voor transactionele berichten bij hard bounces."""
    __tablename__ = "suppressions"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    reason: Mapped[str] = mapped_column(String(20))  # afgemeld|hard_bounce|klacht|handmatig
    detail: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Template(Base):
    __tablename__ = "templates"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    subject: Mapped[str] = mapped_column(String(300), default="")
    mode: Mapped[str] = mapped_column(String(10), default="blokken")  # blokken|html
    blocks: Mapped[list] = mapped_column(JSON, default=list)
    html: Mapped[str] = mapped_column(Text, default="")
    text: Mapped[str] = mapped_column(Text, default="")
    updated_by: Mapped[str] = mapped_column(String(200), default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Campaign(Base):
    """Status: concept -> ter_goedkeuring -> goedgekeurd (evt. met planning) -> verzenden -> verzonden.
    Alleen een gebruiker met het recht 'goedkeuren' kan goedkeuren; pas daarna worden berichten aangemaakt."""
    __tablename__ = "campaigns"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    subject: Mapped[str] = mapped_column(String(300))
    account_id: Mapped[int | None] = mapped_column(ForeignKey("smtp_accounts.id", ondelete="SET NULL"), nullable=True)
    template_id: Mapped[int | None] = mapped_column(ForeignKey("templates.id", ondelete="SET NULL"), nullable=True)
    mode: Mapped[str] = mapped_column(String(10), default="blokken")
    blocks: Mapped[list] = mapped_column(JSON, default=list)
    html: Mapped[str] = mapped_column(Text, default="")
    text: Mapped[str] = mapped_column(Text, default="")
    list_ids: Mapped[list] = mapped_column(JSON, default=list)
    attachments: Mapped[list] = mapped_column(JSON, default=list)  # [file_id]
    status: Mapped[str] = mapped_column(String(20), default="concept")
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(200), default="")
    submitted_by: Mapped[str] = mapped_column(String(200), default="")
    approved_by: Mapped[str] = mapped_column(String(200), default="")
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    recipients: Mapped[int] = mapped_column(Integer, default=0)
    skipped: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # redenen waarom contacten zijn overgeslagen
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    account = relationship("SmtpAccount")


class Message(Base):
    """Eén e-mail aan één ontvanger. Status: wachtrij|uitgesteld|verzonden|mislukt|onderdrukt|geannuleerd."""
    __tablename__ = "messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    campaign_id: Mapped[int | None] = mapped_column(ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=True, index=True)
    account_id: Mapped[int | None] = mapped_column(ForeignKey("smtp_accounts.id", ondelete="SET NULL"), nullable=True, index=True)
    contact_id: Mapped[int | None] = mapped_column(ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True)
    api_key_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    to_email: Mapped[str] = mapped_column(String(254), index=True)
    to_name: Mapped[str] = mapped_column(String(200), default="")
    subject: Mapped[str] = mapped_column(String(300))
    html: Mapped[str] = mapped_column(Text, default="")
    text: Mapped[str] = mapped_column(Text, default="")
    attachments: Mapped[list] = mapped_column(JSON, default=list)  # [file_id]
    transactional: Mapped[bool] = mapped_column(Boolean, default=True)
    ref: Mapped[str] = mapped_column(String(120), default="")
    status: Mapped[str] = mapped_column(String(20), default="wachtrij", index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    last_error: Mapped[str] = mapped_column(Text, default="")
    smtp_response: Mapped[str] = mapped_column(Text, default="")
    message_id: Mapped[str] = mapped_column(String(250), default="")
    bounced: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    __table_args__ = (Index("ix_messages_queue", "status", "next_attempt_at"),)

    def public(self, full: bool = False) -> dict:
        d = self.to_dict(exclude=() if full else ("html", "text"))
        return d


class Event(Base):
    """Werkelijke gebeurtenissen (verzonden, uitgesteld, mislukt, bounce, afgemeld, onderdrukt) voor dashboard en webhooks."""
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    message_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    campaign_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    account_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    email: Mapped[str] = mapped_column(String(254), default="")
    detail: Mapped[str] = mapped_column(Text, default="")


class Webhook(Base):
    __tablename__ = "webhooks"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    url: Mapped[str] = mapped_column(String(500))
    events: Mapped[list] = mapped_column(JSON, default=list)
    secret: Mapped[str | None] = mapped_column(Text, nullable=True)  # versleuteld, voor HMAC-handtekening
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    def public(self) -> dict:
        return self.to_dict(exclude=("secret",))


class WebhookDelivery(Base):
    __tablename__ = "webhook_deliveries"
    id: Mapped[int] = mapped_column(primary_key=True)
    webhook_id: Mapped[int] = mapped_column(ForeignKey("webhooks.id", ondelete="CASCADE"), index=True)
    event: Mapped[str] = mapped_column(String(30))
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(15), default="wachtrij", index=True)  # wachtrij|geleverd|mislukt
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    response_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
