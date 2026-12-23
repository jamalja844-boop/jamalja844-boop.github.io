"""Lokale instellingen van de connector en veilige opslag van de eigen koppelsleutel (cbp_...).

De sleutel staat in de beveiligde opslag van het besturingssysteem (Windows Referentiebeheer,
macOS Sleutelhanger, Linux Secret Service) via 'keyring'. Lukt dat niet, dan in een bestand dat
alleen de gebruiker kan lezen. Deze connector leest NOOIT wachtwoorden, cookies of tokens van
andere applicaties (zoals ChatGPT, Codex of Claude).
"""
import json
import os
import sys
from pathlib import Path

from . import TEST

SERVICE = "CleanBusinessPRO-Test" if TEST else "CleanBusinessPRO"
USERNAME = "connector"


def config_dir() -> Path:
    if os.environ.get("CLEAN_CONFIG_DIR"):
        p = Path(os.environ["CLEAN_CONFIG_DIR"])
    elif sys.platform == "win32":
        p = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming")) / SERVICE
    elif sys.platform == "darwin":
        p = Path.home() / "Library" / "Application Support" / SERVICE
    else:
        p = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / SERVICE.lower()
    p.mkdir(parents=True, exist_ok=True)
    return p


def _cfg_file() -> Path:
    return config_dir() / "connector.json"


def load_config() -> dict:
    f = _cfg_file()
    if f.exists():
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
    return {}


def save_config(data: dict) -> None:
    cfg = {**load_config(), **data}
    tmp = _cfg_file().with_suffix(".tmp")
    tmp.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    tmp.replace(_cfg_file())


def _keyring():
    if os.environ.get("CLEAN_NO_KEYRING"):
        return None
    try:
        import keyring
        from keyring.backends import fail
        if isinstance(keyring.get_keyring(), fail.Keyring):
            return None
        return keyring
    except Exception:  # noqa: BLE001
        return None


def _token_file() -> Path:
    return config_dir() / "token"


def save_token(token: str) -> str:
    kr = _keyring()
    if kr:
        try:
            kr.set_password(SERVICE, USERNAME, token)
            _token_file().unlink(missing_ok=True)
            return "beveiligde opslag van het besturingssysteem"
        except Exception:  # noqa: BLE001
            pass
    f = _token_file()
    f.write_text(token, encoding="utf-8")
    try:
        os.chmod(f, 0o600)
    except OSError:
        pass
    return f"bestand {f} (alleen leesbaar voor uw gebruikersaccount)"


def get_token() -> str | None:
    kr = _keyring()
    if kr:
        try:
            t = kr.get_password(SERVICE, USERNAME)
            if t:
                return t
        except Exception:  # noqa: BLE001
            pass
    f = _token_file()
    return f.read_text(encoding="utf-8").strip() if f.exists() else None


def delete_token() -> None:
    kr = _keyring()
    if kr:
        try:
            kr.delete_password(SERVICE, USERNAME)
        except Exception:  # noqa: BLE001
            pass
    _token_file().unlink(missing_ok=True)
