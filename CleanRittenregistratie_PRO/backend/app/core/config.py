# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

COMPANY = {
    "name": "Clean Schoonmaakbedrijf B.V.",
    "address": "Laan van Vollenhove 2081",
    "postal": "3706 GS",
    "city": "Zeist",
    "phone": "030-2378037",
    "email": "info@cleanschoonmaakbedrijf.nl",
    "website": "www.cleanschoonmaakbedrijf.nl",
}
ASSETS = Path(__file__).parent / "assets"
LOGO = ASSETS / "clean-schoonmaakbedrijf-logo.png"
LOGO_WHITE = ASSETS / "clean-schoonmaakbedrijf-logo-wit.png"

ROLES = {
    "eigenaar": "Eigenaar",
    "administrator": "Administrator",
    "planner": "Planner",
    "leidinggevende": "Leidinggevende",
    "administratie": "Administratie",
    "boekhouder": "Boekhouder",
    "medewerker": "Medewerker",
    "chauffeur": "Chauffeur",
}
LANGUAGES = {"nl": "Nederlands", "en": "English", "ar": "العربية", "tr": "Türkçe", "pl": "Polski", "fr": "Français"}


class CoreSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "postgresql+psycopg://clean:clean@localhost:5432/clean"
    data_dir: Path = Path("data")
    public_url: str = "http://localhost:8000"
    admin_email: str = "eigenaar@cleanschoonmaakbedrijf.nl"
    admin_name: str = "Jamal Aarab"
    admin_password: str = ""  # leeg = willekeurig, opgeslagen in data/EERSTE_WACHTWOORD.txt
    jwt_minutes: int = 600
    device_token_days: int = 90
    enable_scheduler: bool = True
    backup_hour: int = 2
    backup_keep: int = 14
    timezone: str = "Europe/Amsterdam"
    cors_origins: str = ""  # komma-gescheiden, bv. capacitor://localhost,https://localhost
