# Projectinstructies

Antwoord in het Nederlands. Teksten in de interface zijn Nederlands, met `je`.

## Ontwerp

Gebruik bij elk werk aan een interface eerst de skill `premium-design`, ook als er niet om gevraagd wordt. Die kiest zelf tussen Hallmark, Unslop, Frontend Design, 21st.dev en Emil Kowalski. Voor Loopwave geldt `DESIGN.md`.

## Wat staat waar

- `stream.html`: landingspagina van Loopwave. `app.html`: dashboard. `studio.html`: losse TikTok-videomaker.
- `index.html`, `terms.html`, `privacy.html`: startpagina en juridische pagina's. De juridische tekst niet wijzigen zonder opdracht.
- `server/`: Node-server (Express, SQLite, ffmpeg). `wordpress-plugin/`: WordPress-versie van de landingspagina.

## Kopieën gelijk houden

`stream.html` en `app.html` in de hoofdmap zijn de bron. Na een wijziging:

```bash
cp stream.html server/public/stream.html && cp stream.html server/public/index.html
cp app.html server/public/app.html
bash wordpress-plugin/build.sh
```

De WordPress-plugin vervangt letterlijk `href="app.html"`, `href="app.html?mode=register"`, `href="stream.html"`, `href="privacy.html"` en `href="terms.html"`. Schrijf die links precies zo.

## Regels

- GitHub Pages publiceert deze repository. Zet er nooit sleutels, wachtwoorden of klantgegevens in. Serverinstellingen horen in `server/.env`.
- `main` staat live. Werk op een branch.
- De pagina's zijn losse HTML-bestanden zonder bouwstap. Houd dat zo.
