"""Instellingen van CLEAN RITTENREGISTRATIE PRO (eigen database, eigen poort 8130)."""
from .core.config import CoreSettings


class Settings(CoreSettings):
    database_url: str = "postgresql+psycopg://clean_ritten:clean_ritten@localhost:5432/clean_ritten"
    public_url: str = "http://localhost:8130"
    port: int = 8130
    tesseract_cmd: str = ""  # leeg = automatisch zoeken (PATH of C:\Program Files\Tesseract-OCR)


settings = Settings()

APP = {
    "key": "ritten",
    "name": "CLEAN RITTENREGISTRATIE PRO",
    "short": "Rittenregistratie",
    "version": "1.0.0",
    # locatie alleen voor de eigen pagina (tijdens een actieve rit), camera voor km-stand/bonnen
    "permissions_policy": "geolocation=(self), camera=(self)",
    "api_scopes": {
        "ritten:lezen": "Ritten en kilometers lezen (bv. CLEAN BUSINESS PRO)",
        "voertuigen:lezen": "Voertuigen lezen",
        "kosten:lezen": "Voertuigkosten lezen",
    },
}

_ALL = {"dashboard", "ritten", "voertuigen", "bestuurders", "kosten", "rapporten", "documenten", "hardware", "goedkeuren",
        "mail", "instellingen", "logboek", "gebruikers", "api_sleutels", "backups"}
PERMS = {
    "administrator": _ALL,
    "planner": {"dashboard", "ritten:lezen", "voertuigen:lezen", "bestuurders:lezen"},
    "leidinggevende": {"dashboard", "ritten", "goedkeuren", "voertuigen:lezen", "bestuurders:lezen", "kosten", "rapporten",
                       "documenten:lezen"},
    "administratie": {"dashboard", "ritten", "voertuigen", "bestuurders", "kosten", "rapporten", "documenten", "mail"},
    "boekhouder": {"dashboard", "ritten:lezen", "voertuigen:lezen", "kosten", "rapporten", "documenten:lezen"},
    "medewerker": {"eigen"},
    "chauffeur": {"eigen"},
}

SETTINGS_DEFAULTS = {
    "mail": {"route": "uit", "smtp_pro_url": "", "smtp_pro_key": None, "host": "", "port": 587, "security": "starttls",
             "username": "", "password": None, "from_email": "", "from_name": "Clean Schoonmaakbedrijf B.V."},
    "beveiliging": {"verplicht_2fa_rollen": ["eigenaar", "administrator"]},
    # Soorten rit met fiscale behandeling. Belastingdienst (gecontroleerd 20-12-2026, pagina bijgewerkt 15-12-2026):
    # woon-werkverkeer is een zakelijke rit; privéritten zijn alle ritten die niet voor het werk zijn.
    "ritsoorten": {"lijst": [
        {"code": "zakelijk", "naam": "Zakelijk", "fiscaal": "zakelijk", "vergoeding": True, "gps": True},
        {"code": "woon_werk", "naam": "Woon-werk", "fiscaal": "zakelijk", "vergoeding": True, "gps": False},
        {"code": "materiaal", "naam": "Materiaal halen/brengen", "fiscaal": "zakelijk", "vergoeding": True, "gps": True},
        {"code": "prive", "naam": "Privé", "fiscaal": "prive", "vergoeding": False, "gps": False},
    ]},
    # Maximale onbelaste kilometervergoeding per periode (instelbaar). Bron: belastingdienst.nl, gecontroleerd 20-12-2026.
    "kilometervergoeding": {"perioden": [
        {"vanaf": "2024-01-01", "onbelast_max": 0.23, "uitbetaald": 0.23, "bron": "Belastingdienst: 2024 en 2025 € 0,23"},
        {"vanaf": "2026-01-01", "onbelast_max": 0.25, "uitbetaald": 0.25, "bron": "Belastingdienst: 2026 € 0,25"},
    ]},
    "gps": {"modus": "tijdens_rit", "interval_seconden": 30, "max_nauwkeurigheid_m": 100},
    "kmstand": {"max_km_per_rit": 1500, "max_gemiddelde_kmh": 150, "afwijking_gps_procent": 25, "max_gat_km": 1,
                "prive_limiet_km_jaar": 500},
    "herinneringen": {"dagen_vooraf": 30, "onderhoud_km_vooraf": 1000},
    "kaart": {"tegels": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
              "bron": "© OpenStreetMap-bijdragers"},
    "koppelingen": {"tijd_url": "", "tijd_key": None},
}
