# Loopwave-server

Dit is de echte Loopwave. De server bewaart accounts en video's, zet uploads om en
streamt je playlists dag en nacht naar YouTube, Twitch, Kick, Facebook en elk ander
RTMP-adres.

GitHub Pages en gewone WordPress-hosting kunnen niet 24/7 streamen. Daarvoor heb je
een eigen server (VPS) nodig, waar dit programma blijft draaien.

## Wat je nodig hebt

- Een VPS met Ubuntu 24.04, minimaal 2 vCPU en 4 GB RAM, bijvoorbeeld een Hetzner CX22
  (rond de € 5 per maand). Elke stream in 720p kost ongeveer 1 CPU-kern; 1080p kost
  bijna niets, omdat de video al bij het uploaden is omgezet.
- Een (sub)domein, bijvoorbeeld `stream.jouwdomein.nl`. Maak bij je domeinbeheer een
  **A-record** dat naar het IP-adres van je VPS wijst.

## Installeren (ongeveer 10 minuten)

Log in op je VPS (`ssh root@IP-ADRES`) en voer uit:

```bash
# 1. Docker installeren
curl -fsSL https://get.docker.com | sh

# 2. De code ophalen
git clone https://github.com/jamalja844-boop/jamalja844-boop.github.io.git
cd jamalja844-boop.github.io/server

# 3. Instellingen invullen
cp .env.example .env
nano .env        # vul DOMAIN en GOOGLE_CLIENT_ID in, opslaan met Ctrl+O, Enter, Ctrl+X

# 4. Starten
docker compose up -d --build
```

Open daarna `https://stream.jouwdomein.nl`. Het HTTPS-certificaat wordt automatisch
geregeld; de eerste keer kan dat een minuut duren.

## Google en YouTube koppelen

1. Ga in Google Cloud naar **APIs & Services → Credentials** en open je OAuth-client.
2. Zet bij **Authorized JavaScript origins**: `https://stream.jouwdomein.nl`
3. Zet de **Client ID** in `.env` bij `GOOGLE_CLIENT_ID` en voer opnieuw
   `docker compose up -d` uit.
4. Controleer dat de **YouTube Data API v3** aan staat (APIs & Services → Library).
5. Zolang je app op "Testing" staat, kunnen alleen de testgebruikers die je in Google
   Cloud hebt toegevoegd inloggen met Google. Andere bezoekers loggen in met e-mail.

Het **Client Secret is niet nodig**. Zet het nergens in.

Op YouTube moet live streamen aan staan. Dat zet je aan in YouTube Studio; de eerste
keer kan het tot 24 uur duren.

## Dagelijks gebruik

| Wat | Commando (in de map `server`) |
| --- | --- |
| Logboek bekijken | `docker compose logs -f loopwave` |
| Herstarten | `docker compose restart loopwave` |
| Bijwerken naar nieuwe versie | `git pull && docker compose up -d --build` |
| Back-up maken | kopieer de map `data` (database, video's en sleutel) |

Livestreams gaan na een herstart of update vanzelf verder.

**Bewaar `data/secret.key` goed.** Daarmee zijn de stream keys versleuteld. Zonder dit
bestand moeten alle gebruikers hun keys opnieuw invullen.

## WordPress

Installeer `loopwave.zip` (in de hoofdmap van de repo) als plugin en vul bij
**Instellingen → Loopwave** het adres van je server in. De website draait dan op
WordPress, en de knoppen sturen bezoekers naar het dashboard op je server.

## Goed om te weten

- **Betalen zit er nog niet in.** Iedereen begint met Starter en kan in het dashboard
  gratis van pakket wisselen. Zet `ALLOW_PLAN_SWITCH=false` in `.env` zodra je dat
  niet meer wilt. Een pakket wijzig je dan zelf in de database.
- Uploads worden omgezet naar 1080p30 (H.264 + AAC). Daardoor speelt elke playlist
  soepel achter elkaar door, ook met video's van verschillende formaten.
- Upload alleen video's waarvan je de rechten hebt, en houd je aan de regels van elk
  platform.

## Zonder Docker draaien (voor ontwikkelaars)

Nodig: Node.js 22.13 of nieuwer en ffmpeg.

```bash
npm install
GOOGLE_CLIENT_ID=... npm start      # draait op http://localhost:8080
```

Instellingen (omgevingsvariabelen): `PORT`, `DATA_DIR`, `GOOGLE_CLIENT_ID`,
`ALLOW_PLAN_SWITCH`, `MAX_UPLOAD_MB`, `ALLOWED_ORIGINS`, `SECURE_COOKIES`,
`FFMPEG_PATH`, `FFPROBE_PATH`.

De webpagina's staan in `public/`. De kopieën in de hoofdmap van de repo zijn voor
GitHub Pages: kopieer ze na een wijziging (`cp public/app.html public/stream.html ..`).
