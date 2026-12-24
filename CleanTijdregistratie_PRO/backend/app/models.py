"""Tabellen van CLEAN TIJDREGISTRATIE PRO."""
import secrets
from datetime import date, datetime

from sqlalchemy import (JSON, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, Numeric, String, Text,
                        UniqueConstraint, text)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .core.db import Base, now
from .core.models import *  # noqa: F401,F403  (gedeelde tabellen registreren)


class Employee(Base):
    __tablename__ = "employees"
    id: Mapped[int] = mapped_column(primary_key=True)
    personnel_number: Mapped[str] = mapped_column(String(30), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(200), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    function: Mapped[str] = mapped_column(String(100), default="Schoonmaakmedewerker")
    contract_hours_week: Mapped[float] = mapped_column(Float, default=0)
    hourly_wage: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    travel_km_single: Mapped[float] = mapped_column(Float, default=0)  # enkele reis woon-werk (voor reiskosten)
    travel_allowance: Mapped[bool] = mapped_column(Boolean, default=False)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class WageHistory(Base):
    __tablename__ = "wage_history"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    valid_from: Mapped[date] = mapped_column(Date)
    hourly_wage: Mapped[float] = mapped_column(Numeric(10, 2))
    changed_by: Mapped[str] = mapped_column(String(200), default="")


class Customer(Base):
    __tablename__ = "customers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    contact: Mapped[str] = mapped_column(String(200), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    email: Mapped[str] = mapped_column(String(200), default="")
    external_ref: Mapped[str] = mapped_column(String(60), default="")  # id in CLEAN BUSINESS PRO
    active: Mapped[bool] = mapped_column(Boolean, default=True)


def _qr() -> str:
    return secrets.token_urlsafe(16)


class Location(Base):
    """Object/locatie van een klant. Elke locatie heeft een eigen QR-code (willekeurig token, niet te raden)."""
    __tablename__ = "locations"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    address: Mapped[str] = mapped_column(String(300), default="")
    postal_code: Mapped[str] = mapped_column(String(10), default="")
    city: Mapped[str] = mapped_column(String(100), default="")
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    radius_m: Mapped[int | None] = mapped_column(Integer, nullable=True)
    qr_token: Mapped[str] = mapped_column(String(40), unique=True, default=_qr)
    instructions: Mapped[str] = mapped_column(Text, default="")
    checklist: Mapped[list] = mapped_column(JSON, default=list)  # ["Prullenbakken legen", ...]
    budget_hours_week: Mapped[float] = mapped_column(Float, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    customer = relationship(Customer)


class LocationCode(Base):
    """QR- of NFC-sticker bij een locatie: een zelf geprogrammeerde NFC-tag of een bestaande sticker. Codes die met 'nfc-'
    beginnen zijn het chipnummer van een sticker zonder eigen adres; die werkt alleen terwijl de app open is."""
    __tablename__ = "location_codes"
    id: Mapped[int] = mapped_column(primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(100), unique=True)
    kind: Mapped[str] = mapped_column(String(10), default="qr")  # qr|nfc
    label: Mapped[str] = mapped_column(String(100), default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    serial: Mapped[str] = mapped_column(String(40), default="")  # chipnummer, om een kopie op een andere chip te herkennen
    programmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    tested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_scan_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    replaced_by: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    location = relationship(Location)


class Shift(Base):
    """Geplande dienst. 'concept' is alleen zichtbaar voor planners; pas na 'publiceren' ziet de medewerker hem."""
    __tablename__ = "shifts"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), nullable=True, index=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    date: Mapped[date] = mapped_column(Date, index=True)
    start: Mapped[str] = mapped_column(String(5))  # HH:MM
    end: Mapped[str] = mapped_column(String(5))
    pause_min: Mapped[int] = mapped_column(Integer, default=0)
    task: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="concept")  # concept|gepubliceerd|geannuleerd
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(200), default="")
    location = relationship(Location)
    employee = relationship(Employee)


class TimeEntry(Base):
    __tablename__ = "time_entries"
    __table_args__ = (
        # databasegarantie: per medewerker maximaal één lopende registratie (dus nooit dubbel of op twee locaties)
        Index("uq_one_active_entry", "employee_id", unique=True, postgresql_where=text("end_at IS NULL")),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="RESTRICT"), index=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id", ondelete="RESTRICT"), index=True)
    shift_id: Mapped[int | None] = mapped_column(ForeignKey("shifts.id", ondelete="SET NULL"), nullable=True)
    work_date: Mapped[date] = mapped_column(Date, index=True)
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pause_min: Mapped[int] = mapped_column(Integer, default=0)  # handmatig opgegeven pauze (naast geregistreerde pauzes)
    source: Mapped[str] = mapped_column(String(20), default="app")  # qr|nfc|app|handmatig|offline|koppeling|correctie
    status: Mapped[str] = mapped_column(String(20), default="actief")  # actief|afgerond|ingediend|goedgekeurd|afgekeurd
    remarks: Mapped[str] = mapped_column(Text, default="")
    manual_reason: Mapped[str] = mapped_column(Text, default="")
    start_distance_m: Mapped[int | None] = mapped_column(Integer, nullable=True)
    end_distance_m: Mapped[int | None] = mapped_column(Integer, nullable=True)
    location_check: Mapped[str] = mapped_column(String(20), default="")  # ''|binnen|buiten|geen_toestemming
    checklist: Mapped[dict] = mapped_column(JSON, default=dict)
    approved_by: Mapped[str] = mapped_column(String(200), default="")
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    external_ref: Mapped[str] = mapped_column(String(80), default="")  # bv. ritnummer uit Rittenregistratie
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    breaks = relationship("Break", cascade="all, delete-orphan", order_by="Break.start_at")
    location = relationship(Location)
    employee = relationship(Employee)


class Break(Base):
    __tablename__ = "breaks"
    id: Mapped[int] = mapped_column(primary_key=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("time_entries.id", ondelete="CASCADE"), index=True)
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EntryChange(Base):
    """Correctiegeschiedenis: elke wijziging aan een registratie met reden."""
    __tablename__ = "entry_changes"
    id: Mapped[int] = mapped_column(primary_key=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("time_entries.id", ondelete="CASCADE"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    actor: Mapped[str] = mapped_column(String(200))
    reason: Mapped[str] = mapped_column(Text)
    before: Mapped[dict] = mapped_column(JSON, default=dict)
    after: Mapped[dict] = mapped_column(JSON, default=dict)


class ClientAction(Base):
    """Idempotentie voor offline acties: elke actie van een toestel heeft een uniek id en wordt één keer verwerkt."""
    __tablename__ = "client_actions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    employee_id: Mapped[int] = mapped_column(Integer, index=True)
    kind: Mapped[str] = mapped_column(String(30))
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[int] = mapped_column(primary_key=True)
    location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="CASCADE"), nullable=True)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    done_by: Mapped[str] = mapped_column(String(200), default="")
    done_note: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class LeaveRequest(Base):
    __tablename__ = "leave_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20), default="vakantie")  # vakantie|bijzonder|onbetaald|ziek
    date_from: Mapped[date] = mapped_column(Date)
    date_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    hours: Mapped[float] = mapped_column(Float, default=0)
    note: Mapped[str] = mapped_column(Text, default="")  # bij ziekmelding: GEEN medische informatie
    status: Mapped[str] = mapped_column(String(20), default="aangevraagd")  # aangevraagd|goedgekeurd|afgewezen|gemeld|hersteld
    decided_by: Mapped[str] = mapped_column(String(200), default="")
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PayRate(Base):
    """Toeslagen en vergoedingen, geldig vanaf een datum (zodat oude perioden met oude tarieven blijven rekenen)."""
    __tablename__ = "pay_rates"
    id: Mapped[int] = mapped_column(primary_key=True)
    valid_from: Mapped[date] = mapped_column(Date, unique=True)
    saturday_pct: Mapped[float] = mapped_column(Float, default=0)
    sunday_pct: Mapped[float] = mapped_column(Float, default=0)
    holiday_pct: Mapped[float] = mapped_column(Float, default=0)
    night_pct: Mapped[float] = mapped_column(Float, default=0)
    night_start: Mapped[str] = mapped_column(String(5), default="22:00")
    night_end: Mapped[str] = mapped_column(String(5), default="06:00")
    overtime_pct: Mapped[float] = mapped_column(Float, default=0)
    overtime_after_week: Mapped[float] = mapped_column(Float, default=40)  # als contracturen 0 zijn
    overtime_basis: Mapped[str] = mapped_column(String(20), default="contract")  # contract|vast
    travel_per_km: Mapped[float] = mapped_column(Numeric(6, 3), default=0)
    travel_max_km_day: Mapped[float] = mapped_column(Float, default=0)  # 0 = geen maximum
    note: Mapped[str] = mapped_column(Text, default="")
    changed_by: Mapped[str] = mapped_column(String(200), default="")


class WeekSheet(Base):
    """Digitaal weekbriefje."""
    __tablename__ = "week_sheets"
    __table_args__ = (UniqueConstraint("employee_id", "year", "week"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    year: Mapped[int] = mapped_column(Integer)
    week: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open|ondertekend|goedgekeurd|afgekeurd|verzonden
    remarks: Mapped[str] = mapped_column(Text, default="")
    employee_signature_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    employee_signed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    manager_signature_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    manager_name: Mapped[str] = mapped_column(String(200), default="")
    manager_signed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reject_reason: Mapped[str] = mapped_column(Text, default="")
    totals: Mapped[dict] = mapped_column(JSON, default=dict)  # vastgelegd bij goedkeuring
    mail_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    employee = relationship(Employee)


class PayrollRun(Base):
    """Vastgestelde loonperiode (4 weken of maand). Na vaststellen zijn registraties in de periode vergrendeld."""
    __tablename__ = "payroll_runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(10))  # 4weken|maand
    label: Mapped[str] = mapped_column(String(60))
    date_from: Mapped[date] = mapped_column(Date)
    date_to: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="vastgesteld")
    totals: Mapped[dict] = mapped_column(JSON, default=dict)
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    employee_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="")
    link: Mapped[str] = mapped_column(String(200), default="")
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
