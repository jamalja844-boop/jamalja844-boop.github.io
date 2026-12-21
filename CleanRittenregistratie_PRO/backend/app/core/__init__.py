# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Gedeelde kern van de CLEAN Software Suite PRO (Clean Schoonmaakbedrijf B.V.).

Deze map wordt met `CleanSuite_Common/sync.py` gekopieerd naar `backend/app/core/` van elk project,
zodat iedere applicatie volledig zelfstandig blijft. Wijzig de bron in CleanSuite_Common en synchroniseer.

Elke applicatie levert `app/config.py` met:
  settings  – een subklasse van core.config.CoreSettings
  APP       – {"key", "name", "short", "port"}
  PERMS     – {rol: set(rechten)}; "eigenaar" krijgt altijd alles ("*")
"""
