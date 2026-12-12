"""Beheeropdrachten: python -m app.cli <opdracht>

  gen-key                 Genereer ENCRYPTION_KEY en JWT_SECRET
  create-admin E-MAIL     Maak een beheerder aan (wachtwoord wordt gevraagd)
  check-integrations      Toon welke providers/API's daadwerkelijk geconfigureerd zijn
  check-integrations --live  Voer ook een gratis live verbindingstest uit (modellen opvragen)
"""
from __future__ import annotations

import getpass
import secrets
import shutil
import sys

from cryptography.fernet import Fernet


def gen_key() -> None:
    print(f"ENCRYPTION_KEY={Fernet.generate_key().decode()}")
    print(f"JWT_SECRET={secrets.token_urlsafe(48)}")


def create_admin(email: str) -> None:
    from .db import SessionLocal
    from .models import User
    from .security import hash_password, validate_password_strength

    pw = getpass.getpass("Wachtwoord: ")
    validate_password_strength(pw)
    with SessionLocal() as db:
        if db.query(User).filter_by(email=email.lower()).first():
            sys.exit("Gebruiker bestaat al")
        db.add(User(email=email.lower(), password_hash=hash_password(pw), role="admin", full_name="Beheerder"))
        db.commit()
    print("Beheerder aangemaakt.")


def check_integrations(live: bool) -> None:
    from .providers import youtube
    from .providers.registry import PROVIDERS

    print("Provider".ljust(16), "Type".ljust(16), "Geconfigureerd", " Live-test" if live else "")
    for p in PROVIDERS.values():
        line = f"{p.name.ljust(16)} {','.join(p.kinds).ljust(16)} {'ja' if p.is_configured() else 'nee':14}"
        if live and p.is_configured():
            r = p.check()
            line += f" {'OK' if r['ok'] else 'FOUT'} {r.get('detail', '')}"
        print(line)
    print(f"{'youtube-data':16} {'onderzoek':16} {'ja' if youtube.data_api_available() else 'nee'}")
    print(f"{'youtube-oauth':16} {'upload/analytics':16} {'ja' if youtube.oauth_available() else 'nee'}")
    for b in ("ffmpeg", "ffprobe", "espeak-ng"):
        print(f"{b:16} {'binary':16} {'ja' if shutil.which(b) else 'nee'}")


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help"):
        print(__doc__)
    elif args[0] == "gen-key":
        gen_key()
    elif args[0] == "create-admin" and len(args) == 2:
        create_admin(args[1])
    elif args[0] == "check-integrations":
        check_integrations("--live" in args)
    else:
        sys.exit(__doc__)
