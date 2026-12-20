# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Uitbreidingspunten die elke applicatie vult (privacy-export, bewaartermijnen, statuscontroles)."""
from typing import Callable

PRIVACY_EXPORTERS: list[Callable] = []      # f(db, user) -> dict
RETENTION_RULES: list[tuple] = []           # (sleutel, omschrijving, standaard_dagen, f(db, cutoff) -> int)
STATUS_CHECKS: list[Callable] = []          # f(db) -> dict(naam, ok, detail)
USER_DELETE_GUARDS: list[Callable] = []     # f(db, user) -> str | None (reden om niet te verwijderen)


def retention(key: str, label: str, default_days: int):
    def deco(f):
        RETENTION_RULES.append((key, label, default_days, f))
        return f
    return deco
