"""Tabellen van CLEAN RITTENREGISTRATIE PRO.

Privacy: GPS-punten worden alleen opgeslagen tijdens een actieve, niet-privé rit (afgedwongen in services.add_points).
Kentekenbewijs: er is bewust geen veld voor de tenaamstellingscode; OCR-tekst wordt niet bewaard.
"""
import secrets
from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .core.db import Base, now
from .core.models import *  # noqa: F401,F403  (gedeelde tabellen registreren)


class Driver(Base):
    __tablename__ = "drivers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(200), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    personnel_number: Mapped[str] = mapped_column(String(30), default="")  # koppeling met Tijdregistratie
    license_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)  # rijbewijs geldig tot (herinnering)
    reimburse_own_car: Mapped[bool] = mapped_column(Boolean, default=False)  # km-vergoeding bij eigen auto
    # automatische rittenregistratie: alleen na uitdrukkelijke keuze van de bestuurder in de app (zichtbaar, uit te zetten)
    auto_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    auto_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    auto_consent_version: Mapped[str] = mapped_column(String(20), default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Vehicle(Base):
    __tablename__ = "vehicles"
    id: Mapped[int] = mapped_column(primary_key=True)
    plate: Mapped[str] = mapped_column(String(12), unique=True)  # zonder streepjes, hoofdletters
    brand: Mapped[str] = mapped_column(String(80), default="")
    model: Mapped[str] = mapped_column(String(120), default="")  # handelsbenaming / type
    vehicle_type: Mapped[str] = mapped_column(String(60), default="Personenauto")
    fuel: Mapped[str] = mapped_column(String(60), default="")
    color: Mapped[str] = mapped_column(String(40), default="")
    vin: Mapped[str] = mapped_column(String(17), default="")
    first_admission: Mapped[date | None] = mapped_column(Date, nullable=True)
    apk_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)
    catalog_price: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    co2: Mapped[int | None] = mapped_column(Integer, nullable=True)
    seats: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mass_empty: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ownership: Mapped[str] = mapped_column(String(20), default="eigendom")  # eigendom|lease|huur|prive
    lessor: Mapped[str] = mapped_column(String(120), default="")
    contract_number: Mapped[str] = mapped_column(String(60), default="")
    lease_end: Mapped[date | None] = mapped_column(Date, nullable=True)
    insurer: Mapped[str] = mapped_column(String(120), default="")
    policy_number: Mapped[str] = mapped_column(String(60), default="")
    insurance_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)
    fuel_card: Mapped[str] = mapped_column(String(60), default="")  # alleen laatste cijfers bewaren
    available_from: Mapped[date | None] = mapped_column(Date, nullable=True)  # Belastingdienst: beschikbaar vanaf
    available_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    driver_id: Mapped[int | None] = mapped_column(ForeignKey("drivers.id", ondelete="SET NULL"), nullable=True)
    start_km: Mapped[int] = mapped_column(Integer, default=0)
    service_due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    service_due_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    bijtelling_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    no_private_use: Mapped[bool] = mapped_column(Boolean, default=False)  # verklaring geen privégebruik
    rdw: Mapped[dict] = mapped_column(JSON, default=dict)  # laatste RDW-gegevens (open data, geen persoonsgegevens)
    rdw_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    driver: Mapped[Driver | None] = relationship()


class VehicleDocument(Base):
    __tablename__ = "vehicle_documents"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(40))  # kentekenbewijs|verzekering|lease|apk|onderhoud|schade|overig
    title: Mapped[str] = mapped_column(String(200))
    file_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    expires: Mapped[date | None] = mapped_column(Date, nullable=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Trip(Base):
    __tablename__ = "trips"
    __table_args__ = (
        Index("uq_active_trip_vehicle", "vehicle_id", unique=True, postgresql_where=text("status = 'actief'")),
        Index("uq_active_trip_driver", "driver_id", unique=True, postgresql_where=text("status = 'actief'")),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(20), unique=True)  # ritnummer, bv. R2026-000123
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), index=True)
    driver_id: Mapped[int] = mapped_column(ForeignKey("drivers.id"), index=True)
    status: Mapped[str] = mapped_column(String(12), default="actief")  # actief|afgerond|geannuleerd
    kind: Mapped[str] = mapped_column(String(30), default="zakelijk")
    fiscal: Mapped[str] = mapped_column(String(10), default="zakelijk")  # vastgelegd bij afronden: zakelijk|prive
    trip_date: Mapped[date] = mapped_column(Date, index=True)
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    start_km: Mapped[int] = mapped_column(Integer)
    end_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    start_address: Mapped[str] = mapped_column(String(300), default="")
    end_address: Mapped[str] = mapped_column(String(300), default="")
    purpose: Mapped[str] = mapped_column(String(300), default="")  # doel / klant
    customer: Mapped[str] = mapped_column(String(200), default="")
    route_deviation: Mapped[str] = mapped_column(String(300), default="")  # afwijkende route (verplicht indien zo)
    private_detour_km: Mapped[int] = mapped_column(Integer, default=0)
    gps_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    gps_km: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(20), default="app")  # app|handmatig|hardware
    warnings: Mapped[list] = mapped_column(JSON, default=list)
    approved: Mapped[bool] = mapped_column(Boolean, default=False)
    approved_by: Mapped[str] = mapped_column(String(200), default="")
    time_entry_ref: Mapped[str] = mapped_column(String(40), default="")  # verwijzing naar Tijdregistratie
    # automatische registratie
    auto: Mapped[bool] = mapped_column(Boolean, default=False)
    via: Mapped[str] = mapped_column(String(20), default="")  # bluetooth|carplay|android_auto|activiteit|gps-box|gps
    start_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    start_lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    end_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    end_lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    start_place_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    end_place_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    # 'gemeten' = afgelezen (foto, handmatig, OBD-teller); 'berekend' = vorige eindstand + GPS-afstand
    start_km_source: Mapped[str] = mapped_column(String(10), default="gemeten")
    end_km_source: Mapped[str] = mapped_column(String(10), default="gemeten")
    temp_stops: Mapped[int] = mapped_column(Integer, default=0)
    temp_stop_min: Mapped[int] = mapped_column(Integer, default=0)
    confirm: Mapped[list] = mapped_column(JSON, default=list)  # open vragen aan de bestuurder (klant, vervoermiddel, adres)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    vehicle: Mapped[Vehicle] = relationship()
    driver: Mapped[Driver] = relationship()

    @property
    def km(self) -> int:
        return (self.end_km - self.start_km) if self.end_km is not None else 0


class TripStop(Base):
    __tablename__ = "trip_stops"
    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), index=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    address: Mapped[str] = mapped_column(String(300))
    note: Mapped[str] = mapped_column(String(300), default="")


class TripPoint(Base):
    """GPS-punt; alleen tijdens een actieve zakelijke rit, verwijderd na de bewaartermijn (standaard 90 dagen)."""
    __tablename__ = "trip_points"
    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), index=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    speed: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(12), default="app")


class OdometerReading(Base):
    __tablename__ = "odometer_readings"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id", ondelete="SET NULL"), nullable=True, index=True)
    kind: Mapped[str] = mapped_column(String(10))  # start|eind|tank|los|hardware
    km: Mapped[int] = mapped_column(Integer)
    file_id: Mapped[int | None] = mapped_column(Integer, nullable=True)  # versleutelde foto
    photo_hash: Mapped[str] = mapped_column(String(64), default="", index=True)
    ocr_value: Mapped[int | None] = mapped_column(Integer, nullable=True)  # wat OCR voorstelde
    ocr_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    corrected: Mapped[bool] = mapped_column(Boolean, default=False)  # gebruiker week af van OCR
    warnings: Mapped[list] = mapped_column(JSON, default=list)
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Expense(Base):
    __tablename__ = "expenses"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("vehicles.id", ondelete="SET NULL"), nullable=True, index=True)
    driver_id: Mapped[int | None] = mapped_column(ForeignKey("drivers.id", ondelete="SET NULL"), nullable=True, index=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id", ondelete="SET NULL"), nullable=True)
    expense_date: Mapped[date] = mapped_column(Date, index=True)
    category: Mapped[str] = mapped_column(String(20))  # brandstof|laden|parkeren|tol|wassen|onderhoud|reparatie|banden|verzekering|lease|belasting|overig
    amount: Mapped[float] = mapped_column(Numeric(12, 2))  # incl. btw
    vat: Mapped[float] = mapped_column(Numeric(12, 2), default=0)
    liters: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)  # of kWh bij laden
    odometer: Mapped[int | None] = mapped_column(Integer, nullable=True)
    supplier: Mapped[str] = mapped_column(String(200), default="")
    payment: Mapped[str] = mapped_column(String(20), default="tankpas")  # tankpas|zelf_betaald|factuur
    file_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ocr: Mapped[dict] = mapped_column(JSON, default=dict)  # voorstel van OCR (ter vergelijking)
    status: Mapped[str] = mapped_column(String(12), default="ingediend")  # ingediend|goedgekeurd|afgewezen
    decided_by: Mapped[str] = mapped_column(String(200), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    vehicle: Mapped[Vehicle | None] = relationship()
    driver: Mapped[Driver | None] = relationship()


class Favorite(Base):
    __tablename__ = "favorites"
    id: Mapped[int] = mapped_column(primary_key=True)
    driver_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)  # leeg = voor iedereen
    name: Mapped[str] = mapped_column(String(120))
    address: Mapped[str] = mapped_column(String(300))
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    tijd_location_id: Mapped[int | None] = mapped_column(Integer, nullable=True)  # klantlocatie in Tijdregistratie


class HardwareDevice(Base):
    """Aparte hardwaremodule: GPS-box / OBD-II-dongle die via het OsmAnd/Traccar-protocol posities stuurt."""
    __tablename__ = "hardware_devices"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(20), default="gps-box")  # gps-box|obd-ii
    device_ident: Mapped[str] = mapped_column(String(64), unique=True)  # id zoals de box die meestuurt
    token_hash: Mapped[str] = mapped_column(String(128))
    vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("vehicles.id", ondelete="SET NULL"), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    accepted: Mapped[int] = mapped_column(Integer, default=0)
    discarded: Mapped[int] = mapped_column(Integer, default=0)  # buiten een actieve zakelijke rit: niet opgeslagen
    auto_trips: Mapped[bool] = mapped_column(Boolean, default=False)  # ritten automatisch starten/stoppen
    driver_id: Mapped[int | None] = mapped_column(ForeignKey("drivers.id", ondelete="SET NULL"), nullable=True)
    auto_state: Mapped[dict] = mapped_column(JSON, default=dict)  # toestand van de detector (geen historie)
    last_odometer_km: Mapped[float | None] = mapped_column(Float, nullable=True)  # OBD-teller, indien meegestuurd
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    @staticmethod
    def new_token() -> str:
        return secrets.token_urlsafe(24)


class ClientAction(Base):
    """Idempotentie voor offline acties uit de app."""
    __tablename__ = "client_actions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    driver_id: Mapped[int] = mapped_column(Integer, index=True)
    kind: Mapped[str] = mapped_column(String(30))
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    driver_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="")
    link: Mapped[str] = mapped_column(String(200), default="")
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


PLACE_CATEGORIES = ["klant", "kantoor", "prive", "leverancier", "tankstation", "laadstation", "garage", "magazijn",
                    "favoriet", "overig"]


class Place(Base):
    """Locatiedatabase voor herkenning van vertrek- en aankomstadressen (geofence).
    Categorie 'prive' is altijd van één bestuurder en wordt nooit aan kantoor getoond."""
    __tablename__ = "places"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(20), default="klant", index=True)
    company: Mapped[str] = mapped_column(String(200), default="")
    street: Mapped[str] = mapped_column(String(200), default="")
    house_number: Mapped[str] = mapped_column(String(20), default="")
    postcode: Mapped[str] = mapped_column(String(10), default="")
    city: Mapped[str] = mapped_column(String(100), default="")
    object_number: Mapped[str] = mapped_column(String(40), default="")
    location_type: Mapped[str] = mapped_column(String(60), default="")  # bv. kantoorpand, school, woning
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    radius_m: Mapped[int | None] = mapped_column(Integer, nullable=True)  # leeg = standaardstraal uit de instellingen
    driver_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)  # alleen voor deze bestuurder
    source: Mapped[str] = mapped_column(String(20), default="handmatig")  # handmatig|import|business|tijd|app
    external_ref: Mapped[str] = mapped_column(String(60), default="", index=True)
    tijd_location_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    visit_days: Mapped[list] = mapped_column(JSON, default=list)  # vaste bezoekdagen 0=ma … 6=zo (planning)
    visit_start: Mapped[str] = mapped_column(String(5), default="")  # HH:MM
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    visits: Mapped[int] = mapped_column(Integer, default=0)
    last_visit: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    @property
    def address(self) -> str:
        street = " ".join(x for x in (self.street, self.house_number) if x).strip()
        city = " ".join(x for x in (self.postcode, self.city) if x).strip()
        return ", ".join(x for x in (street, city) if x)

    @property
    def label(self) -> str:
        return " – ".join(x for x in (self.name, self.address) if x)


class PlannedVisit(Base):
    """Werkplanning: helpt kiezen tussen meerdere klanten dicht bij elkaar (zelfde straat)."""
    __tablename__ = "planned_visits"
    id: Mapped[int] = mapped_column(primary_key=True)
    place_id: Mapped[int] = mapped_column(ForeignKey("places.id", ondelete="CASCADE"), index=True)
    driver_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)  # leeg = iedereen
    visit_date: Mapped[date] = mapped_column(Date, index=True)
    start_time: Mapped[str] = mapped_column(String(5), default="")  # HH:MM
    end_time: Mapped[str] = mapped_column(String(5), default="")
    note: Mapped[str] = mapped_column(String(300), default="")
    source: Mapped[str] = mapped_column(String(20), default="handmatig")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class VehicleLink(Base):
    """Herkenning van de auto: de Bluetooth van de auto (of CarPlay / Android Auto) of een GPS-box."""
    __tablename__ = "vehicle_links"
    __table_args__ = (UniqueConstraint("kind", "identifier", name="uq_vehicle_link"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20), default="bluetooth")  # bluetooth|carplay|android_auto
    identifier: Mapped[str] = mapped_column(String(120))  # Bluetooth-adres of naam van het audiosysteem
    label: Mapped[str] = mapped_column(String(120), default="")
    created_by: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class VehicleDriver(Base):
    """Welke bestuurders welke voertuigen mogen gebruiken (meerdere auto's per persoon, meerdere personen per auto)."""
    __tablename__ = "vehicle_drivers"
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), primary_key=True)
    driver_id: Mapped[int] = mapped_column(ForeignKey("drivers.id", ondelete="CASCADE"), primary_key=True)


class LiveState(Base):
    """Actuele status voor het live-dashboard. Alleen tijdens zakelijke ritten (en direct erna) met positie;
    bij privé-modus of buiten registratietijd wordt de positie gewist."""
    __tablename__ = "live_states"
    driver_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    trip_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="wacht")
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    speed_kmh: Mapped[float | None] = mapped_column(Float, nullable=True)
    place_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    problem: Mapped[str] = mapped_column(String(200), default="")
    at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
