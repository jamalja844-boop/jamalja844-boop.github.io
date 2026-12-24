"""Databasemodellen (PostgreSQL via SQLAlchemy 2.0).

AVG-principe: alleen gegevens die nodig zijn voor planning, HR-administratie en
facturatie. Er is bewust GEEN veld voor medische informatie of BSN.
"""
from datetime import date, datetime, time, timezone

from sqlalchemy import (JSON, Boolean, Date, Float, ForeignKey, Integer,
                        String, Text, Time, UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base
from .db import UtcDateTime as DateTime


def now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(200), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    password_hash: Mapped[str] = mapped_column(String(200))
    # directeur | planner | hr | administratie | kantoor | boekhouder | medewerker
    role: Mapped[str] = mapped_column(String(30), default="directeur")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Tweestapsverificatie (TOTP). Het geheim is versleuteld; herstelcodes zijn gehasht.
    totp_enabled: Mapped[bool | None] = mapped_column(Boolean, default=False, nullable=True)
    totp_secret: Mapped[str | None] = mapped_column(Text, nullable=True)
    totp_last_step: Mapped[int | None] = mapped_column(Integer, nullable=True)  # tegen hergebruik van een code
    recovery_codes: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Onderdelen die een externe boekhouder mag zien (zie services/bookkeeping.PORTAL_PARTS)
    permissions: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Rol medewerker: hoort bij deze persoon en ziet alleen het eigen portaal
    employee_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    must_change_password: Mapped[bool | None] = mapped_column(Boolean, default=False, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    def public(self) -> dict:
        return self.to_dict(exclude=("password_hash", "totp_secret", "totp_last_step", "recovery_codes"))


class Agent(Base):
    __tablename__ = "agents"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    title: Mapped[str] = mapped_column(String(120))
    color: Mapped[str] = mapped_column(String(20))
    icon: Mapped[str] = mapped_column(String(20))
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="beschikbaar")  # beschikbaar|bezig|wachtend|gereed
    current_task: Mapped[str | None] = mapped_column(String(300), nullable=True)
    progress: Mapped[int] = mapped_column(Integer, default=0)
    permissions: Mapped[list] = mapped_column(JSON, default=list)
    llm_provider: Mapped[str] = mapped_column(String(20), default="auto")  # auto|none|openai|claude|ollama
    llm_model: Mapped[str | None] = mapped_column(String(80), nullable=True)
    monthly_budget_eur: Mapped[float] = mapped_column(Float, default=25.0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Workflow(Base):
    __tablename__ = "workflows"
    id: Mapped[int] = mapped_column(primary_key=True)
    type: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(20), default="bezig")  # bezig|wachtend|gereed|mislukt
    entity: Mapped[str | None] = mapped_column(String(40), nullable=True)
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    current_step: Mapped[int] = mapped_column(Integer, default=0)
    steps: Mapped[list] = mapped_column(JSON, default=list)
    # AI-team (type "team", zie services/team.py)
    goal: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class AgentTask(Base):
    __tablename__ = "agent_tasks"
    id: Mapped[int] = mapped_column(primary_key=True)
    agent_key: Mapped[str] = mapped_column(String(40), index=True)
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="open")  # open|bezig|wachtend|gereed|mislukt|afgewezen|geannuleerd
    priority: Mapped[str] = mapped_column(String(10), default="normaal")  # laag|normaal|hoog|spoed
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    progress: Mapped[int] = mapped_column(Integer, default=0)
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    workflow_id: Mapped[int | None] = mapped_column(ForeignKey("workflows.id"), nullable=True)
    assigned_by: Mapped[str] = mapped_column(String(40), default="directeur")
    # AI-team: taken met een 'action' worden zelfstandig uitgevoerd door services/team.py
    action: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    params: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    depends_on: Mapped[list | None] = mapped_column(JSON, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    reviewer: Mapped[str | None] = mapped_column(String(40), nullable=True)
    review: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    approval_ids: Mapped[list | None] = mapped_column(JSON, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    run_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    channel: Mapped[str] = mapped_column(String(60), index=True)  # agent:<key> | groep
    sender: Mapped[str] = mapped_column(String(40))  # user | <agent key> | systeem
    content: Mapped[str] = mapped_column(Text)
    meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Approval(Base):
    __tablename__ = "approvals"
    id: Mapped[int] = mapped_column(primary_key=True)
    # email_send|whatsapp_send|roster_change|quote_send|payment|contract_change|data_delete|social_publish
    action_type: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(300))
    summary: Mapped[str] = mapped_column(Text, default="")
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    requested_by: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(20), default="in_afwachting")  # in_afwachting|goedgekeurd|afgewezen|uitgevoerd|mislukt
    decided_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ActivityLog(Base):
    __tablename__ = "activity_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    actor: Mapped[str] = mapped_column(String(200))
    action: Mapped[str] = mapped_column(String(80))
    entity: Mapped[str | None] = mapped_column(String(40), nullable=True)
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    level: Mapped[str] = mapped_column(String(15), default="info")  # info|waarschuwing|fout


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    level: Mapped[str] = mapped_column(String(15), default="info")  # info|waarschuwing|kritiek
    title: Mapped[str] = mapped_column(String(300))
    body: Mapped[str] = mapped_column(Text, default="")
    link: Mapped[str | None] = mapped_column(String(200), nullable=True)
    agent_key: Mapped[str | None] = mapped_column(String(40), nullable=True)
    read: Mapped[bool] = mapped_column(Boolean, default=False)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Secret(Base):
    """Versleutelde API-sleutels/tokens (Fernet). Waarden worden nooit teruggegeven aan de UI."""
    __tablename__ = "secrets"
    name: Mapped[str] = mapped_column(String(80), primary_key=True)
    encrypted_value: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Integration(Base):
    __tablename__ = "integrations"
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(30), default="niet_gekoppeld")  # niet_gekoppeld|gekoppeld|fout
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    last_check: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_message: Mapped[str | None] = mapped_column(Text, nullable=True)


class CostEntry(Base):
    __tablename__ = "cost_entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    agent_key: Mapped[str] = mapped_column(String(40), index=True)
    provider: Mapped[str] = mapped_column(String(20))
    model: Mapped[str] = mapped_column(String(80))
    tokens_in: Mapped[int] = mapped_column(Integer, default=0)
    tokens_out: Mapped[int] = mapped_column(Integer, default=0)
    cost_eur: Mapped[float] = mapped_column(Float, default=0.0)
    purpose: Mapped[str] = mapped_column(String(200), default="")


# ---------------------------------------------------------------- klanten

class Customer(Base):
    __tablename__ = "customers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    type: Mapped[str] = mapped_column(String(20), default="zakelijk")  # zakelijk|particulier|overheid
    contact_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    address: Mapped[str | None] = mapped_column(String(200), nullable=True)
    postal_code: Mapped[str | None] = mapped_column(String(10), nullable=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    language: Mapped[str] = mapped_column(String(5), default="nl")
    agreements: Mapped[str] = mapped_column(Text, default="")  # eerdere klantafspraken
    notes: Mapped[str] = mapped_column(Text, default="")
    vat_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    kvk: Mapped[str | None] = mapped_column(String(20), nullable=True)
    vat_reverse: Mapped[bool | None] = mapped_column(Boolean, default=False, nullable=True)  # btw verlegd (onderaanneming)
    status: Mapped[str] = mapped_column(String(20), default="actief")  # actief|prospect|inactief
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    locations: Mapped[list["Location"]] = relationship(back_populates="customer", cascade="all, delete-orphan")


class Location(Base):
    __tablename__ = "locations"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    name: Mapped[str] = mapped_column(String(200))
    address: Mapped[str] = mapped_column(String(200), default="")
    postal_code: Mapped[str | None] = mapped_column(String(10), nullable=True)
    city: Mapped[str] = mapped_column(String(100), default="")
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    building_type: Mapped[str] = mapped_column(String(20), default="kantoor")
    surface_m2: Mapped[float] = mapped_column(Float, default=0)
    visit_days: Mapped[list] = mapped_column(JSON, default=lambda: [0, 1, 2, 3, 4])  # 0=ma
    preferred_start: Mapped[time] = mapped_column(Time, default=time(18, 0))
    contract_hours_per_week: Mapped[float] = mapped_column(Float, default=0)
    hourly_rate: Mapped[float] = mapped_column(Float, default=0)
    contract_start: Mapped[date | None] = mapped_column(Date, nullable=True)
    contract_end: Mapped[date | None] = mapped_column(Date, nullable=True)
    access_notes: Mapped[str] = mapped_column(Text, default="")
    work_program: Mapped[list] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    clock_token: Mapped[str | None] = mapped_column(String(40), nullable=True)  # code in de QR-poster
    customer: Mapped[Customer] = relationship(back_populates="locations")


# ---------------------------------------------------------------- personeel

class Employee(Base):
    __tablename__ = "employees"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    home_city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    language: Mapped[str] = mapped_column(String(5), default="nl")
    contract_hours_week: Mapped[float] = mapped_column(Float, default=20)
    hourly_wage: Mapped[float] = mapped_column(Float, default=15.0)
    contract_start: Mapped[date | None] = mapped_column(Date, nullable=True)
    contract_end: Mapped[date | None] = mapped_column(Date, nullable=True)
    has_car: Mapped[bool] = mapped_column(Boolean, default=False)
    skills: Mapped[list] = mapped_column(JSON, default=list)
    whatsapp_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class EmployeeNote(Base):
    """Personeelsdossier. Alleen toegankelijk voor rol directeur/hr en de HR-agent."""
    __tablename__ = "employee_notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    category: Mapped[str] = mapped_column(String(30), default="algemeen")  # contract|functioneren|algemeen|opleiding
    content: Mapped[str] = mapped_column(Text)
    created_by: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Availability(Base):
    __tablename__ = "availability"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    weekday: Mapped[int] = mapped_column(Integer)  # 0=maandag
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)


class Absence(Base):
    """Verlof en ziekte. Geen medische details: alleen type en periode."""
    __tablename__ = "absences"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    type: Mapped[str] = mapped_column(String(20))  # verlof|ziek|bijzonder_verlof
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)  # leeg = nog ziek
    status: Mapped[str] = mapped_column(String(20), default="goedgekeurd")  # aangevraagd|goedgekeurd|afgewezen
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Shift(Base):
    __tablename__ = "shifts"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id"))
    date: Mapped[date] = mapped_column(Date, index=True)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    status: Mapped[str] = mapped_column(String(20), default="concept")  # concept|definitief|geannuleerd
    travel_minutes: Mapped[int] = mapped_column(Integer, default=0)
    note: Mapped[str] = mapped_column(Text, default="")
    proposed_employee_id: Mapped[int | None] = mapped_column(Integer, nullable=True)


class TimeEntry(Base):
    """Weekbriefje-regel: gewerkte uren per medewerker per locatie per dag."""
    __tablename__ = "time_entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id"))
    date: Mapped[date] = mapped_column(Date, index=True)
    hours: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(20), default="ingediend")  # ingediend|goedgekeurd|afgekeurd
    note: Mapped[str] = mapped_column(Text, default="")
    external_id: Mapped[str | None] = mapped_column(String(80), nullable=True, index=True)  # id in Clean Tijdregistratie
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)



class ClockSession(Base):
    """Eén keer in- en uitklokken. Bij uitklokken ontstaat een TimeEntry ter goedkeuring.
    Van de locatie wordt alleen de afstand tot het object bewaard, geen coördinaten (AVG)."""
    __tablename__ = "clock_sessions"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id"))
    shift_id: Mapped[int | None] = mapped_column(ForeignKey("shifts.id"), nullable=True)
    # Gelijk aan employee_id zolang de sessie open is; uniek, dus nooit twee keer tegelijk ingeklokt
    open_key: Mapped[int | None] = mapped_column(Integer, unique=True, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    break_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    break_minutes: Mapped[float] = mapped_column(Float, default=0)
    method: Mapped[str] = mapped_column(String(20), default="rooster")  # rooster|qr|zelf_gekozen
    ended_by: Mapped[str | None] = mapped_column(String(200), nullable=True)  # "medewerker" (eindtijd achteraf) of wie op kantoor uitklokte
    start_distance_m: Mapped[int | None] = mapped_column(Integer, nullable=True)
    end_distance_m: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tasks: Mapped[list] = mapped_column(JSON, default=list)  # [{"ruimte","taak","klaar"}]
    note: Mapped[str] = mapped_column(Text, default="")
    time_entry_id: Mapped[int | None] = mapped_column(ForeignKey("time_entries.id"), nullable=True)


# ---------------------------------------------------------------- offertes & service

class QuoteRequest(Base):
    __tablename__ = "quote_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("customers.id"), nullable=True)
    source: Mapped[str] = mapped_column(String(20), default="email")
    sender_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    sender_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    company: Mapped[str | None] = mapped_column(String(200), nullable=True)
    raw_text: Mapped[str] = mapped_column(Text, default="")
    address: Mapped[str | None] = mapped_column(String(200), nullable=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    building_type: Mapped[str] = mapped_column(String(20), default="kantoor")
    surface_m2: Mapped[float | None] = mapped_column(Float, nullable=True)
    visits_per_week: Mapped[int | None] = mapped_column(Integer, nullable=True)
    extras: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(30), default="nieuw")
    security_flags: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Quote(Base):
    __tablename__ = "quotes"
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(30), unique=True)
    request_id: Mapped[int | None] = mapped_column(ForeignKey("quote_requests.id"), nullable=True)
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("customers.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(30), default="concept")
    # concept|wacht_op_goedkeuring|goedgekeurd|verzonden|geaccepteerd|afgewezen|verlopen
    calculation: Mapped[dict] = mapped_column(JSON, default=dict)
    lines: Mapped[list] = mapped_column(JSON, default=list)
    hours_per_week: Mapped[float] = mapped_column(Float, default=0)
    hourly_rate: Mapped[float] = mapped_column(Float, default=0)
    subtotal_month: Mapped[float] = mapped_column(Float, default=0)
    vat_rate: Mapped[float] = mapped_column(Float, default=21)
    vat_month: Mapped[float] = mapped_column(Float, default=0)
    total_month: Mapped[float] = mapped_column(Float, default=0)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    follow_up_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    docx_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    pdf_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ServiceTicket(Base):
    """Klantmelding (uit e-mail, telefoon of formulier)."""
    __tablename__ = "service_tickets"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("customers.id"), nullable=True)
    source: Mapped[str] = mapped_column(String(20), default="email")
    from_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    from_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    from_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)  # WhatsApp
    external_id: Mapped[str | None] = mapped_column(String(200), nullable=True, index=True)  # voorkomt dubbele verwerking
    subject: Mapped[str] = mapped_column(String(300), default="")
    body: Mapped[str] = mapped_column(Text, default="")
    language: Mapped[str] = mapped_column(String(5), default="nl")
    category: Mapped[str] = mapped_column(String(20), default="vraag")  # klacht|spoed|offerteaanvraag|vraag|facturatie|overig
    priority: Mapped[str] = mapped_column(String(10), default="normaal")
    status: Mapped[str] = mapped_column(String(20), default="nieuw")  # nieuw|concept_klaar|wacht_op_goedkeuring|beantwoord|gesloten
    draft_reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    security_flags: Mapped[list] = mapped_column(JSON, default=list)
    analysis: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


# ---------------------------------------------------------------- kwaliteit

class Checklist(Base):
    __tablename__ = "checklists"
    id: Mapped[int] = mapped_column(primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id"))
    name: Mapped[str] = mapped_column(String(200))
    items: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class QualityCheck(Base):
    __tablename__ = "quality_checks"
    id: Mapped[int] = mapped_column(primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id"))
    date: Mapped[date] = mapped_column(Date)
    inspector: Mapped[str] = mapped_column(String(200), default="")
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    results: Mapped[list] = mapped_column(JSON, default=list)
    photos: Mapped[list] = mapped_column(JSON, default=list)
    findings: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="gepland")  # gepland|uitgevoerd
    recheck_of: Mapped[int | None] = mapped_column(Integer, nullable=True)


class Complaint(Base):
    __tablename__ = "complaints"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("customers.id"), nullable=True)
    location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id"), nullable=True)
    ticket_id: Mapped[int | None] = mapped_column(ForeignKey("service_tickets.id"), nullable=True)
    description: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(40), default="algemeen")  # sanitair|vloeren|stof|afval|glas|keuken|algemeen
    severity: Mapped[str] = mapped_column(String(10), default="normaal")
    status: Mapped[str] = mapped_column(String(20), default="open")
    recheck_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


# ---------------------------------------------------------------- sales & marketing

class Prospect(Base):
    __tablename__ = "prospects"
    __table_args__ = (UniqueConstraint("dedupe_key"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    company: Mapped[str] = mapped_column(String(200))
    sector: Mapped[str | None] = mapped_column(String(100), nullable=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    website: Mapped[str | None] = mapped_column(String(200), nullable=True)
    contact_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    contact_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source: Mapped[str] = mapped_column(String(100), default="handmatig")
    consent_status: Mapped[str] = mapped_column(String(20), default="geen")  # geen|gevraagd|gegeven|afgemeld
    stage: Mapped[str] = mapped_column(String(20), default="lead")  # lead|gekwalificeerd|voorstel|onderhandeling|gewonnen|verloren
    value_estimate: Mapped[float] = mapped_column(Float, default=0)
    last_contact: Mapped[date | None] = mapped_column(Date, nullable=True)
    next_action: Mapped[str] = mapped_column(String(300), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    dedupe_key: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Tender(Base):
    __tablename__ = "tenders"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(300))
    buyer: Mapped[str] = mapped_column(String(200), default="")
    deadline: Mapped[date | None] = mapped_column(Date, nullable=True)
    estimated_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    url: Mapped[str | None] = mapped_column(String(400), nullable=True)
    source: Mapped[str] = mapped_column(String(100), default="handmatig")
    status: Mapped[str] = mapped_column(String(20), default="nieuw")  # nieuw|beoordelen|inschrijven|afgewezen|ingediend
    relevance: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str] = mapped_column(Text, default="")


class ContentPost(Base):
    __tablename__ = "content_posts"
    id: Mapped[int] = mapped_column(primary_key=True)
    platform: Mapped[str] = mapped_column(String(20))  # facebook|instagram|linkedin|website
    title: Mapped[str] = mapped_column(String(300), default="")
    body: Mapped[str] = mapped_column(Text)
    hashtags: Mapped[list] = mapped_column(JSON, default=list)
    keywords: Mapped[list] = mapped_column(JSON, default=list)
    image: Mapped[str] = mapped_column(String(300), default="logo")
    scheduled_for: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(25), default="concept")  # concept|wacht_op_goedkeuring|gepubliceerd
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Competitor(Base):
    __tablename__ = "competitors"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    website: Mapped[str | None] = mapped_column(String(200), nullable=True)
    region: Mapped[str] = mapped_column(String(100), default="")
    services: Mapped[list] = mapped_column(JSON, default=list)
    price_indication: Mapped[float | None] = mapped_column(Float, nullable=True)
    strengths: Mapped[str] = mapped_column(Text, default="")
    weaknesses: Mapped[str] = mapped_column(Text, default="")
    last_analysis: Mapped[dict | None] = mapped_column(JSON, nullable=True)


# ---------------------------------------------------------------- financieel

class Invoice(Base):
    __tablename__ = "invoices"
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(30), unique=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id"), nullable=True)
    period: Mapped[str] = mapped_column(String(20), default="")  # 2026-11
    invoice_date: Mapped[date] = mapped_column(Date)
    due_date: Mapped[date] = mapped_column(Date)
    amount_excl: Mapped[float] = mapped_column(Float)
    vat_amount: Mapped[float] = mapped_column(Float)
    amount_incl: Mapped[float] = mapped_column(Float)
    paid_amount: Mapped[float] = mapped_column(Float, default=0)
    status: Mapped[str] = mapped_column(String(20), default="open")
    # concept|wacht_op_goedkeuring|open|deels_betaald|betaald|vervallen
    reminders_sent: Mapped[int] = mapped_column(Integer, default=0)
    last_reminder: Mapped[date | None] = mapped_column(Date, nullable=True)
    # factuurregels: [{omschrijving, aantal, eenheid, prijs, btw_pct, bedrag}]
    lines: Mapped[list | None] = mapped_column(JSON, nullable=True)
    vat_rate: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reference: Mapped[str | None] = mapped_column(String(200), nullable=True)  # bv. PO-nummer klant
    email_to: Mapped[str | None] = mapped_column(String(200), nullable=True)
    pdf_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    quote_id: Mapped[int | None] = mapped_column(ForeignKey("quotes.id"), nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    vat_reverse: Mapped[bool | None] = mapped_column(Boolean, default=False, nullable=True)


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    invoice_id: Mapped[int | None] = mapped_column(ForeignKey("invoices.id"), nullable=True)
    amount: Mapped[float] = mapped_column(Float)
    date: Mapped[date] = mapped_column(Date)
    source: Mapped[str] = mapped_column(String(30), default="handmatig")  # handmatig|bankafschrift|bank_api
    reference: Mapped[str] = mapped_column(String(300), default="")
    counterparty: Mapped[str] = mapped_column(String(200), default="")
    matched: Mapped[bool] = mapped_column(Boolean, default=False)
    bank_tx_id: Mapped[int | None] = mapped_column(Integer, nullable=True)  # bank_transactions.id


# ---------------------------------------------------------------- boekhouding: inkoop, bank en koppeling

class Supplier(Base):
    __tablename__ = "suppliers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    contact_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    address: Mapped[str | None] = mapped_column(String(200), nullable=True)
    postal_code: Mapped[str | None] = mapped_column(String(10), nullable=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    country: Mapped[str] = mapped_column(String(2), default="NL")
    vat_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    kvk: Mapped[str | None] = mapped_column(String(20), nullable=True)
    iban: Mapped[str | None] = mapped_column(String(34), nullable=True)
    payment_days: Mapped[int] = mapped_column(Integer, default=30)
    default_category: Mapped[str | None] = mapped_column(String(40), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PurchaseInvoice(Base):
    __tablename__ = "purchase_invoices"
    __table_args__ = (UniqueConstraint("supplier_id", "invoice_key"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(30), unique=True)  # eigen boekstuknummer I2026-0001
    supplier_id: Mapped[int] = mapped_column(ForeignKey("suppliers.id"))
    invoice_number: Mapped[str] = mapped_column(String(80))  # nummer van de leverancier
    invoice_key: Mapped[str] = mapped_column(String(80))  # genormaliseerd nummer: voorkomt dubbel boeken
    invoice_date: Mapped[date] = mapped_column(Date, index=True)
    due_date: Mapped[date] = mapped_column(Date)
    # [{omschrijving, categorie, bedrag, btw_pct, btw}]
    lines: Mapped[list] = mapped_column(JSON, default=list)
    amount_excl: Mapped[float] = mapped_column(Float)
    vat_amount: Mapped[float] = mapped_column(Float)
    amount_incl: Mapped[float] = mapped_column(Float)
    vat_type: Mapped[str] = mapped_column(String(20), default="normaal")  # normaal|verlegd|eu|buiten_eu
    vat_deductible: Mapped[bool] = mapped_column(Boolean, default=True)
    paid_amount: Mapped[float] = mapped_column(Float, default=0)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open|deels_betaald|betaald|vervallen
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    file_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SupplierPayment(Base):
    __tablename__ = "supplier_payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    purchase_id: Mapped[int] = mapped_column(ForeignKey("purchase_invoices.id"))
    amount: Mapped[float] = mapped_column(Float)
    date: Mapped[date] = mapped_column(Date)
    source: Mapped[str] = mapped_column(String(30), default="handmatig")
    reference: Mapped[str] = mapped_column(String(300), default="")
    bank_tx_id: Mapped[int | None] = mapped_column(Integer, nullable=True)


class BankTransaction(Base):
    __tablename__ = "bank_transactions"
    id: Mapped[int] = mapped_column(primary_key=True)
    dedupe_key: Mapped[str] = mapped_column(String(64), unique=True)
    iban: Mapped[str] = mapped_column(String(34), default="")
    date: Mapped[date] = mapped_column(Date, index=True)
    amount: Mapped[float] = mapped_column(Float)  # positief = ontvangen, negatief = betaald
    counterparty: Mapped[str] = mapped_column(String(200), default="")
    counterparty_iban: Mapped[str] = mapped_column(String(34), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="nieuw")  # nieuw|gekoppeld|geboekt
    # verdeling van het bedrag: [{soort: verkoop|inkoop|categorie|geen, id|code, bedrag}]
    allocations: Mapped[list | None] = mapped_column(JSON, nullable=True)
    matched_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AccountingLink(Base):
    """Welk lokaal record hoort bij welk record in het boekhoudpakket. Voorkomt dubbel aanmaken."""
    __tablename__ = "accounting_links"
    __table_args__ = (UniqueConstraint("provider", "administration", "kind", "local_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    provider: Mapped[str] = mapped_column(String(30))
    administration: Mapped[str] = mapped_column(String(80), default="")
    kind: Mapped[str] = mapped_column(String(20))  # klant|leverancier|verkoop|inkoop|betaling|inkoopbetaling|document
    local_id: Mapped[int] = mapped_column(Integer)
    remote_id: Mapped[str] = mapped_column(String(200), default="")
    fingerprint: Mapped[str] = mapped_column(String(64), default="")
    # bezig = verzoek verstuurd, antwoord nog niet verwerkt: na een storing eerst controleren, niet opnieuw sturen
    status: Mapped[str] = mapped_column(String(20), default="ok")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class AccountingLog(Base):
    __tablename__ = "accounting_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    provider: Mapped[str] = mapped_column(String(30))
    kind: Mapped[str] = mapped_column(String(20), default="")
    ref: Mapped[str] = mapped_column(String(200), default="")
    status: Mapped[str] = mapped_column(String(20), default="ok")  # ok|info|fout
    message: Mapped[str] = mapped_column(Text, default="")


# ---------------------------------------------------------------- documenten, agenda, kennis

class Document(Base):
    __tablename__ = "documents"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(300))
    category: Mapped[str] = mapped_column(String(40), default="algemeen")
    path: Mapped[str] = mapped_column(String(400))
    mime: Mapped[str] = mapped_column(String(100), default="application/octet-stream")
    size: Mapped[int] = mapped_column(Integer, default=0)
    created_by: Mapped[str] = mapped_column(String(200), default="systeem")
    entity: Mapped[str | None] = mapped_column(String(40), nullable=True)
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    access_roles: Mapped[list] = mapped_column(JSON, default=lambda: ["directeur"])
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class CalendarEvent(Base):
    __tablename__ = "calendar_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(300))
    start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    location: Mapped[str] = mapped_column(String(200), default="")
    type: Mapped[str] = mapped_column(String(30), default="afspraak")  # afspraak|hercontrole|deadline|opvolging|briefing
    created_by: Mapped[str] = mapped_column(String(40), default="user")
    external_id: Mapped[str | None] = mapped_column(String(200), nullable=True)


class KnowledgeItem(Base):
    __tablename__ = "knowledge_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(300))
    content: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(40), default="algemeen")
    # Welke scopes/rollen mogen dit lezen, bv. ["algemeen"], ["hr"], ["financieel"]
    access_scopes: Mapped[list] = mapped_column(JSON, default=lambda: ["algemeen"])
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Briefing(Base):
    __tablename__ = "briefings"
    id: Mapped[int] = mapped_column(primary_key=True)
    date: Mapped[date] = mapped_column(Date, index=True)
    content: Mapped[str] = mapped_column(Text)
    data: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Backup(Base):
    __tablename__ = "backups"
    id: Mapped[int] = mapped_column(primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    path: Mapped[str] = mapped_column(String(400))
    kind: Mapped[str] = mapped_column(String(20))  # json|pg_dump
    size: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), default="ok")
    message: Mapped[str] = mapped_column(Text, default="")


# ---------------------------------------------------------------- AI-koppelingen (Codex / Claude via MCP / Ollama)

class AgentToken(Base):
    """Toegangssleutel voor de lokale AI-connector en de Clean Business MCP Server.
    Alleen de hash wordt opgeslagen; per sleutel een lijst toegestane functies (MCP-tools)."""
    __tablename__ = "agent_tokens"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(20), default="connector")  # connector
    prefix: Mapped[str] = mapped_column(String(16))
    token_hash: Mapped[str] = mapped_column(String(128), unique=True)
    allowed_tools: Mapped[list] = mapped_column(JSON, default=list)
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class PairingCode(Base):
    __tablename__ = "pairing_codes"
    id: Mapped[int] = mapped_column(primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(128), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str] = mapped_column(String(200), default="")


class Connector(Base):
    """Een gekoppelde pc met CleanAIConnector. Laatste hartslag bepaalt online/offline."""
    __tablename__ = "connectors"
    id: Mapped[int] = mapped_column(primary_key=True)
    token_id: Mapped[int] = mapped_column(ForeignKey("agent_tokens.id"), unique=True)
    hostname: Mapped[str] = mapped_column(String(200), default="")
    os: Mapped[str] = mapped_column(String(100), default="")
    version: Mapped[str] = mapped_column(String(40), default="")
    detection: Mapped[dict] = mapped_column(JSON, default=dict)  # wat is geïnstalleerd / ingelogd
    providers: Mapped[list] = mapped_column(JSON, default=list)  # providers die deze pc kan uitvoeren
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AiCommand(Base):
    """Opdracht uit de AI-chat (web of telefoon). Blijft in de wachtrij tot een connector hem oppakt."""
    __tablename__ = "ai_commands"
    id: Mapped[int] = mapped_column(primary_key=True)
    idempotency_key: Mapped[str] = mapped_column(String(80), unique=True)
    text: Mapped[str] = mapped_column(Text)
    agent_key: Mapped[str] = mapped_column(String(40), default="directie")
    provider: Mapped[str] = mapped_column(String(20), default="intern")  # intern|codex|ollama
    model: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="in_wachtrij")
    # in_wachtrij|bezig|gereed|mislukt|onderbroken|geannuleerd
    connector_id: Mapped[int | None] = mapped_column(ForeignKey("connectors.id"), nullable=True)
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    result: Mapped[str | None] = mapped_column(Text, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    tool_calls: Mapped[list] = mapped_column(JSON, default=list)
    source: Mapped[str] = mapped_column(String(20), default="web")  # web|mobiel|spraak
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ConnectorAction(Base):
    """Knop in het dashboard (bijv. 'Verbinden met Codex') die de connector op de pc uitvoert."""
    __tablename__ = "connector_actions"
    id: Mapped[int] = mapped_column(primary_key=True)
    connector_id: Mapped[int] = mapped_column(ForeignKey("connectors.id"))
    action: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(20), default="in_wachtrij")  # in_wachtrij|bezig|gereed|mislukt
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
