# Beveiliging

## Toegang
- Wachtwoorden: **Argon2id**; minimaal 10 tekens met hoofdletter en cijfer.
- Sessie: JWT in een **httpOnly, SameSite=Strict** cookie (`Secure` met `COOKIE_SECURE=true`); 12 uur geldig.
- **CSRF**: muterende verzoeken moeten een `Origin` uit `CORS_ORIGINS` hebben.
- **Rate limiting** op inloggen (5 pogingen / 15 min per e-mail+IP, via Redis).
- Rollen: **admin** (gebruikers, API-sleutels, live tests, auditlog), **editor** (kanalen, projecten, runs,
  goedkeuringen), **viewer** (alleen lezen). Een admin kan zijn eigen beheerrechten niet intrekken.
- Security headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`.

## Geheimen
- Nooit in code of git: `.env` staat in `.gitignore`.
- API-sleutels via het dashboard en YouTube OAuth-tokens worden met **Fernet** (`ENCRYPTION_KEY`) versleuteld opgeslagen
  en nooit teruggestuurd naar de browser; het auditlog registreert alleen *dat* een sleutel is gewijzigd.
- OAuth `state` is een ondertekende, kortlevende JWT (gebonden aan gebruiker en kanaal).

## Goedkeuringen en kosten
- **Geen betaalde API-aanroep zonder kostengoedkeuring** (schatting vooraf, per run).
- **Harde limieten**: projectbudget en maandbudget — de run stopt in plaats van overschrijden.
- **Geen publicatie zonder publicatiegoedkeuring**; standaard *privé*; *openbaar* vereist een expliciete extra bevestiging.
  Video's worden gemarkeerd als synthetische media en de beschrijving bevat een AI-vermelding.
- De MCP-server kan runs starten maar **niets goedkeuren**.
- Kwaliteitscontrole blokkeert publicatie bij kritieke fouten (ontbrekende video, verkeerde resolutie, te lange titel, …).

## Bestanden
- Artefacten worden alleen geserveerd na authenticatie en met bescherming tegen *path traversal*.
- Containers draaien als niet-root gebruiker.

## Logging
- `AuditLog`: inloggen, gebruikers, sleutels, kanalen, projecten, runs, goedkeuringen.
- `RunEvent`: volledig productielogboek per run, zichtbaar in het dashboard.
