"""Instellingen van CLEAN TIJDREGISTRATIE PRO (eigen database, eigen poort 8120)."""
from .core.config import CoreSettings


class Settings(CoreSettings):
    database_url: str = "postgresql+psycopg://clean_tijd:clean_tijd@localhost:5432/clean_tijd"
    public_url: str = "http://localhost:8120"
    port: int = 8120


settings = Settings()

APP = {
    "key": "tijd",
    "name": "CLEAN TIJDREGISTRATIE PRO",
    "short": "Tijdregistratie",
    "version": "1.2.0",
    "permissions_policy": "geolocation=(self), camera=(self)",
    "api_scopes": {
        "registraties:lezen": "Uren en registraties lezen (bv. CLEAN BUSINESS PRO)",
        "inklokken": "In- en uitklokken namens een gekoppelde app (bv. Rittenregistratie)",
        "medewerkers:lezen": "Medewerkerslijst lezen",
        "locaties:lezen": "Klantlocaties lezen",
    },
}

_ALL = {"dashboard", "medewerkers", "klanten", "planning", "registraties", "goedkeuren", "loon", "rapporten", "verlof",
        "mail", "instellingen", "logboek", "gebruikers", "api_sleutels", "backups"}
PERMS = {
    "administrator": _ALL,
    "planner": {"dashboard", "planning", "klanten:lezen", "medewerkers:lezen", "registraties:lezen", "verlof:lezen"},
    "leidinggevende": {"dashboard", "registraties", "goedkeuren", "planning:lezen", "medewerkers:lezen", "klanten:lezen",
                       "rapporten", "verlof"},
    "administratie": {"dashboard", "medewerkers", "klanten", "registraties", "rapporten", "mail", "verlof", "loon:lezen"},
    "boekhouder": {"loon", "rapporten", "registraties:lezen", "medewerkers:lezen"},
    "medewerker": {"eigen"},
    "chauffeur": {"eigen"},
}

SETTINGS_DEFAULTS = {
    "mail": {"route": "uit", "smtp_pro_url": "", "smtp_pro_key": None, "host": "", "port": 587, "security": "starttls",
             "username": "", "password": None, "from_email": "", "from_name": "Clean Schoonmaakbedrijf B.V."},
    "beveiliging": {"verplicht_2fa_rollen": ["eigenaar", "administrator"]},
    "urenbriefjes": {"ontvanger": "uren@cleanschoonmaakbedrijf.nl", "handtekening_medewerker_verplicht": True,
                     "handtekening_leidinggevende_verplicht": True},
    "registratie": {"locatiecontrole": "uit", "straal_meter": 250, "te_laat_na_minuten": 5,
                    "vergeten_uitklokken_na_uren": 14, "offline_max_uren": 72, "pauze_waarschuwing_na_uren": 5.5,
                    "pauze_minimaal_minuten": 30, "handmatig_max_dagen_terug": 14,
                    "nfc_dubbele_scan_seconden": 60},
    "app_koppeling": {"apple_team_id": "", "android_sha256": ""},
    "koppelingen": {"ritten_url": "", "business_url": ""},
}
