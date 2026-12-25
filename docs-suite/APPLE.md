# iPhone en iPad: naar TestFlight

De vier apps zijn klaar om te worden gebouwd op een Mac bij GitHub. Alleen u kunt het Apple-account regelen.

## Wat u eenmalig doet

1. Meld het bedrijf aan bij het Apple Developer Program (developer.apple.com, ongeveer € 99 per jaar). Hiervoor vraagt Apple een
   D-U-N-S-nummer; dat is gratis aan te vragen.
2. Open App Store Connect en maak onder **Apps** vier nieuwe apps met deze bundelnamen. Registreer die zo nodig eerst onder **Identifiers**:

| App | Bundelnaam | Extra vinkjes bij Identifiers |
|---|---|---|
| Clean Business PRO | `nl.cleanschoonmaakbedrijf.office` | geen |
| Clean Tijdregistratie | `nl.cleanschoonmaakbedrijf.tijdregistratie` | NFC Tag Reading, Associated Domains |
| Clean Rittenregistratie | `nl.cleanschoonmaakbedrijf.rittenregistratie` | geen |
| Clean SMTP | `nl.cleanschoonmaakbedrijf.smtp` | geen |

3. Maak onder **Gebruikers en toegang, Integraties** een App Store Connect API-sleutel met de rol *Admin*.
4. Zet deze vier gegevens in GitHub onder **Settings, Secrets and variables, Actions**. Stuur ze nooit via chat of e-mail:

| Naam | Inhoud |
|---|---|
| `ASC_KEY_ID` | Key ID van de sleutel |
| `ASC_ISSUER_ID` | Issuer ID |
| `ASC_KEY_P8` | de volledige tekst van het .p8-bestand |
| `IOS_TEAM_ID` | Team ID van het bedrijf |

## Daarna

Start in GitHub de actie **Clean Suite – testen en bouwen** met onderdeel **testflight**. Apple maakt de certificaten en profielen dan zelf aan.
De apps komen in TestFlight; medewerkers installeert u daar via een uitnodiging. Er komt niets openbaar in de App Store.

Deze laatste stap is nog niet getest, omdat er nog geen Apple-account is. De niet-ondertekende IPA-bestanden kunt u niet rechtstreeks op een iPhone zetten.
