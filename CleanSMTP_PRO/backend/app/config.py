"""Instellingen van CLEAN SMTP PRO (eigen database, eigen poort 8110)."""
from .core.config import CoreSettings


class Settings(CoreSettings):
    database_url: str = "postgresql+psycopg://clean_smtp:clean_smtp@localhost:5432/clean_smtp"
    public_url: str = "http://localhost:8110"  # moet van buitenaf bereikbaar zijn voor afmeldlinks en afbeeldingen
    port: int = 8110


settings = Settings()

APP = {
    "key": "smtp",
    "name": "CLEAN SMTP PRO",
    "short": "SMTP",
    "version": "1.0.0",
    "permissions_policy": "geolocation=(), camera=()",
    "api_scopes": {
        "verzenden": "Transactionele e-mail verzenden via /api/v1/send (rapporten, facturen, systeemberichten)",
        "contacten": "Contacten aanmelden via /api/v1/contacts (met dubbele bevestiging)",
        "bounces": "Bounceberichten (DSN) aanleveren via /api/v1/bounces",
        "statistieken:lezen": "Verzendcijfers lezen via /api/v1/stats",
    },
}

_ALL = {"dashboard", "accounts", "domeinen", "contacten", "sjablonen", "campagnes", "goedkeuren", "berichten", "rapporten",
        "webhooks", "mail", "instellingen", "logboek", "gebruikers", "api_sleutels", "backups"}
PERMS = {
    "administrator": _ALL,
    "planner": {"dashboard", "campagnes:lezen", "sjablonen:lezen"},
    "leidinggevende": {"dashboard", "campagnes", "goedkeuren", "sjablonen", "contacten:lezen", "berichten:lezen", "rapporten"},
    "administratie": {"dashboard", "contacten", "sjablonen", "campagnes", "berichten:lezen", "rapporten"},
    "boekhouder": {"dashboard", "berichten:lezen", "rapporten"},
    "medewerker": set(),
    "chauffeur": set(),
}

SETTINGS_DEFAULTS = {
    "mail": {"route": "uit", "smtp_pro_url": "", "smtp_pro_key": None, "host": "", "port": 587, "security": "starttls",
             "username": "", "password": None, "from_email": "", "from_name": "Clean Schoonmaakbedrijf B.V."},
    "beveiliging": {"verplicht_2fa_rollen": ["eigenaar", "administrator"]},
    "verzending": {
        "transactioneel_account_id": None,       # SMTP-account voor /api/v1/send en bevestigingsmails
        "max_pogingen": 6,                       # daarna 'mislukt'
        "wachttijden_minuten": [1, 5, 15, 60, 240],  # tussen herhaalpogingen bij tijdelijke fouten (4xx)
        "batch_grootte": 50,                     # berichten per verzendronde
        "vier_ogen": False,                      # True = goedkeurder mag niet de maker van de campagne zijn
        "max_ontvangers_api": 50,
    },
    "afzender": {
        # Wettelijk verplicht in reclame-e-mail: identiteit afzender en een werkende afmeldmogelijkheid.
        "voettekst": "Clean Schoonmaakbedrijf B.V. · Laan van Vollenhove 2081, 3706 GS Zeist · 030-2378037 · "
                     "info@cleanschoonmaakbedrijf.nl · www.cleanschoonmaakbedrijf.nl",
        "afmeldtekst": "U ontvangt deze e-mail omdat u zich heeft aangemeld of klant bij ons bent. Afmelden",
    },
}
