# Testrapport versie 1.4 (24-12-2026)

Alles is getest met fictieve gegevens in een afgesloten testomgeving. Er zijn geen echte betalingen, e-mails of boekingen gedaan.

| Test | Resultaat |
|---|---|
| Backendtests op PostgreSQL en op SQLite (bestaande functies 88, boekhouding 16, koppelingen 32) | 136 van 136 geslaagd, op beide databases |
| Upgrade van de vorige versie, op beide databases | 580 rijen in 42 tabellen ongewijzigd; automatische back-up gemaakt; daarna 6 tabellen erbij |
| Hulpprogramma voor Windows-programma's, met echt Kladblok onder Wine | 4 van 4 geslaagd |
| Browser: Windows-installatiebestand uploaden, installeren, openen, knop aanklikken, typen, twee programma's tegelijk, stoppen, herstarten, back-up, terugzetten, downloaden | geslaagd |
| Browser: inkoopfactuur, dubbele factuur weigeren, bankafschrift inlezen, automatisch koppelen, deelbetaling, losmaken, btw, winst en verlies, PDF en Excel | geslaagd |
| Browser: koppeling met een lokaal draaiende eigen boekhoud-API: foute sleutel, geweigerde factuur, herstel, drie keer synchroniseren | geslaagd, geen dubbele facturen |
| Browser: tweestapsverificatie, herstelcode, boekhoudersportaal; 13 niet-toegestane adressen | geslaagd; alle 13 geweigerd |
| 16 schermen op telefoon en tablet, licht en donker | geen schermen buiten beeld, geen fouten |
| Installatiescript van de testomgeving, volledig uitgevoerd met PowerShell op Linux | geslaagd |
| Installatiescripts voor de VPS (`windows-agent`) | alleen op opbouw gecontroleerd, niet uitgevoerd op een server |

## Niet getest

- **Echte accounts** van Exact, Moneybird, e-Boekhouden.nl, Twinfield, SnelStart, AFAS, Yuki en Visma. De koppelingen volgen de openbare documentatie en zijn getest tegen nagebouwde antwoorden. Begin bij uw eigen pakket met een proefadministratie.
- **Een echte VPS**, Windows Server en TightVNC. Het bedienen is getest op Linux met Wine.
- Commerciële Windows-programma's.
- Afschriften van uw eigen bank. CAMT.053 en MT940 zijn getest met zelfgemaakte bestanden.

## Bekend

- `npm audit` meldt twee kwetsbaarheden in PostCSS, een onderdeel van Next.js 15. Dat verwerkt alleen onze eigen stijlbestanden tijdens het bouwen, geen invoer van gebruikers. De oplossing vraagt een overstap naar Next.js 16 en is niet meegenomen.
