# Optioneel: draaien op een VPS

Voor toegang van buitenaf (telefoon, tweede kantoor) kunt u het platform op een eigen server draaien
met automatische HTTPS.

Benodigd: een Linux-VPS (2 vCPU, 4 GB RAM) met Docker en Docker Compose, en een (sub)domein
(bijv. `office.cleanschoonmaakbedrijf.nl`) dat naar het IP-adres van de server wijst.

```bash
git clone <deze repository> cleanoffice && cd cleanoffice/clean-ai-office-pro
cp deploy/.env.vps.example deploy/.env
nano deploy/.env            # DOMAIN en een lang POSTGRES_PASSWORD invullen
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
docker compose -f deploy/docker-compose.yml logs backend | grep -i wachtwoord   # of zet ADMIN_PASSWORD
```

- Caddy vraagt automatisch een Let's Encrypt-certificaat aan.
- Het eerste wachtwoord staat in het volume `appdata` (`/app/backend/data/EERSTE_WACHTWOORD.txt`):
  `docker compose -f deploy/docker-compose.yml exec backend cat data/EERSTE_WACHTWOORD.txt`
- Registreer bij Google/Microsoft de redirect-URL `https://<DOMAIN>/api/oauth/callback`.
- Back-ups staan in het volume `appdata` (`data/backups`); kopieer ze naar externe opslag.
- Op een VPS staat `SEED_DEMO_DATA` standaard op `false`.

Windows-programma's op een VPS: zie [WINDOWS-PROGRAMMAS.md](WINDOWS-PROGRAMMAS.md).

Let op: de Docker-configuratie is in deze versie gecontroleerd op geldigheid, maar nog niet
op een echte server gebouwd en getest.
