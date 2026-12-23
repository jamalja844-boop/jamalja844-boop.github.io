"""Centrale configuratie. Waarden komen uit omgevingsvariabelen of backend/.env."""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(BASE_DIR / ".env"), extra="ignore")

    app_name: str = "CLEAN AI OFFICE PRO"
    database_url: str = "postgresql+psycopg://cleanoffice:cleanoffice@localhost:5432/cleanoffice"
    data_dir: Path = BASE_DIR / "data"
    timezone: str = "Europe/Amsterdam"
    jwt_secret: str = ""  # wordt automatisch gegenereerd en bewaard als leeg
    jwt_expire_minutes: int = 60 * 12
    app_env: str = "productie"  # "proef" = afgeschermde testomgeving (zie controle onderaan)
    admin_email: str = "directeur@cleanschoonmaakbedrijf.nl"
    admin_password: str = ""  # leeg = willekeurig wachtwoord, opgeslagen in data/EERSTE_WACHTWOORD.txt
    admin_name: str = "Jamal Aarab"
    enable_scheduler: bool = True
    # Veiligheid: standaard worden externe acties (mail, WhatsApp, publiceren) alleen gesimuleerd.
    dry_run: bool = True
    seed_demo_data: bool = True
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    public_url: str = "http://localhost:3000"  # adres waarop de gebruiker de app opent (voor OAuth-redirects)
    briefing_hour: int = 8
    briefing_minute: int = 0

    @property
    def uploads_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def documents_dir(self) -> Path:
        return self.data_dir / "documenten"

    @property
    def backups_dir(self) -> Path:
        return self.data_dir / "backups"


settings = Settings()

if settings.app_env == "proef":
    # De proefomgeving kan nooit iets echt versturen en nooit op de echte database draaien.
    settings.dry_run = True
    if not (settings.database_url.startswith("sqlite") or "proef" in settings.database_url.rsplit("/", 1)[-1]):
        raise RuntimeError("Proefomgeving geweigerd: DATABASE_URL moet SQLite zijn of een database met 'proef' in de naam.")

COMPANY = {
    "naam": "Clean Schoonmaakbedrijf B.V.",
    "adres": "Laan van Vollenhove 2081",
    "postcode": "3706 GS",
    "plaats": "Zeist",
    "website": "www.cleanschoonmaakbedrijf.nl",
    "directeur": "Jamal Aarab",
    "lat": 52.0907,
    "lng": 5.2330,
}

LOGO_PATH = BASE_DIR.parent / "branding" / "clean-schoonmaakbedrijf-logo.png"


def ensure_dirs() -> None:
    for d in (settings.data_dir, settings.uploads_dir, settings.documents_dir, settings.backups_dir):
        d.mkdir(parents=True, exist_ok=True)
