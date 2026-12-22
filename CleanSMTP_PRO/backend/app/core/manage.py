# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Beheeropdrachten: python -m app.manage <opdracht>

  init-db                  tabellen aanmaken + eerste eigenaar
  schema-sql               SQL-installatiescript van alle tabellen tonen
  backup                   back-up maken
  restore <zip>            back-up terugzetten (vraagt bevestiging)
  reset-password <email>   nieuw tijdelijk wachtwoord
"""
import secrets
import sys
from pathlib import Path

from sqlalchemy.schema import CreateIndex, CreateTable

from . import backup as bk
from .db import Base, SessionLocal, engine
from .factory import init_db
from .models import User
from .security import hash_password


def main(argv=None):
    argv = argv or sys.argv[1:]
    if not argv:
        print(__doc__)
        return 1
    cmd = argv[0]
    if cmd == "init-db":
        init_db()
        print("Database klaar.")
    elif cmd == "schema-sql":
        for t in Base.metadata.sorted_tables:
            print(str(CreateTable(t).compile(engine)).strip() + ";\n")
            for ix in t.indexes:
                print(str(CreateIndex(ix).compile(engine)).strip() + ";")
    elif cmd == "backup":
        print(bk.create_backup("handmatig"))
    elif cmd == "restore":
        p = Path(argv[1])
        if input(f"Huidige gegevens overschrijven met {p.name}? Typ JA: ") != "JA":
            print("Afgebroken.")
            return 1
        bk.create_backup("voor-herstel")
        bk.restore_backup(p)
        print("Hersteld.")
    elif cmd == "reset-password":
        with SessionLocal() as db:
            u = db.query(User).filter_by(email=argv[1].lower()).first()
            if not u:
                print("Onbekend e-mailadres")
                return 1
            pw = secrets.token_urlsafe(9) + "7a"
            u.password_hash, u.must_change_password, u.failed_logins, u.locked_until = hash_password(pw), True, 0, None
            db.commit()
            print(f"Tijdelijk wachtwoord: {pw}")
    else:
        print(__doc__)
        return 1
    return 0
