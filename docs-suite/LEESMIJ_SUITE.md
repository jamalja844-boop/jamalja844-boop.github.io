# CLEAN SOFTWARE SUITE PRO – Clean Schoonmaakbedrijf B.V.

Laan van Vollenhove 2081, 3706 GS Zeist · 030-2378037 · info@cleanschoonmaakbedrijf.nl · www.cleanschoonmaakbedrijf.nl

Drie zelfstandige applicaties, elk met een eigen database, poort, installatie en handleiding. Ze werken los van elkaar
en kunnen via API-sleutels aan elkaar en aan CLEAN BUSINESS PRO gekoppeld worden.

| Map | Applicatie | Poort | Handleidingen |
|---|---|---|---|
| `CleanSMTP_PRO/` | E-mailserver-beheer, campagnes met toestemming en afmelden | 8110 | `docs/` in de map |
| `CleanTijdregistratie_PRO/` | Klokken, planning, weekstaten, verlof, loonperiode | 8120 | `docs/` in de map |
| `CleanRittenregistratie_PRO/` | Rittenregistratie (Belastingdienst), vloot, kosten, **automatische ritten**, live-kaart | 8130 | `docs/` in de map |
| `CleanSuite_Common/` | Gedeelde basis (login, rollen, 2FA, back-ups, logboek, PDF/Excel) en bouwscripts | – | – |

**Installeren op Windows:** start `<App>_Setup.exe` of pak de ZIP uit en start `Installeren.bat`. Op Linux:
`scripts/install-linux.sh`. Met Docker: `docker compose up -d`. Details in `docs/INSTALLATIE.md` van elke app.

## Koppelingen

- Rittenregistratie → Tijdregistratie: na een rit of bij aankomst bij een klant vraagt de app om in te klokken
  (API-sleutel met `inklokken` en `locaties:lezen`). Reistijd en werktijd blijven gescheiden.
- Rittenregistratie ← CLEAN BUSINESS PRO: *Klanten → Locaties exporteren (CSV)* en in Rittenregistratie
  *Locaties → Importeren*.
- Tijdregistratie/Rittenregistratie → SMTP PRO: e-mail versturen via de API van SMTP PRO.

## Wat heeft wat nodig

| Nodig | Waarvoor |
|---|---|
| Alleen de software + PostgreSQL (gratis) | Alle basisfuncties. Geen betaalde API's, geen abonnementen, geen externe AI-diensten |
| Server bereikbaar via internet (HTTPS) | Direct live meekijken onderweg en GPS-boxen. Zonder internetserver bewaart de telefoon ritten en verzendt ze op de kantoor-wifi |
| Android-/iOS-app | Automatische ritten (browser kan niet op de achtergrond meten) |
| Fysiek toestel + auto | Testen van automatische ritten in de praktijk (nog niet gedaan) |
| Eigen Apple ID + sideload-programma (gratis, 7 dagen) of Apple Developer Program | iPhone-app (.ipa uit GitHub Actions) installeren |
| Google Play-ontwikkelaarsaccount | App in de Play Store (de debug-APK kan zonder) |
| Code-ondertekeningscertificaat (betaald) | Setup.exe zonder SmartScreen-waarschuwing |
| Eigen domein met DNS (SPF, DKIM, DMARC) | E-mail versturen via SMTP PRO |
| Tesseract OCR (gratis) | Voorstellen uit foto's (km-teller, bonnen); zonder Tesseract vult de gebruiker zelf in |

**Beginnen met testen:** volg `TESTPLAN_PROEFRIT.md`. Testresultaten: zie `TESTRAPPORT.md`.
