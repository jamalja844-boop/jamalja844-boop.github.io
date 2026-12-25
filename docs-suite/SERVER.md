# Alle apps op uw eigen server (VPS)

Met de server werken alle apps altijd, ook als uw computer uitstaat. Telefoons, tablets en computers gebruiken dan dezelfde gegevens.

## Nodig

- Een Linux-server met Ubuntu 24.04 of nieuwer, minimaal 2 processorkernen, 4 GB geheugen en 40 GB schijf.
- Vier adressen die naar het IP-adres van de server wijzen (A-records bij uw domein):
  `office`, `uren`, `ritten` en `mail`, bijvoorbeeld `uren.cleanschoonmaakbedrijf.nl`.
- Poort 80 en 443 open. Draait er al een website op de server, gebruik dan een aparte server.
- Gebruikt u `mail.` al voor uw e-mail, kies dan eerst een ander adres in `deploy-vps/Caddyfile` en `docker-compose.yml`.

## Installeren

Pak de broncode uit op de server en voer in die map uit:

```
sudo bash deploy-vps/install.sh
```

Het programma vraagt uw domein en e-mailadres, maakt zelf sterke wachtwoorden en regelt het https-certificaat. Aan het eind ziet u de adressen en de eerste
wachtwoorden. Wijzig die meteen.

Daarna vult u in de telefoon-app het adres in:

| App | Adres |
|---|---|
| Clean Business PRO | `https://office.uwdomein.nl` |
| Clean Tijdregistratie | `https://uren.uwdomein.nl` |
| Clean Rittenregistratie | `https://ritten.uwdomein.nl` |
| Clean SMTP | `https://mail.uwdomein.nl` |

## Bijwerken en back-up

- **Bijwerken:** pak de nieuwe broncode over de oude uit en voer hetzelfde commando uit. Er wordt eerst een back-up gemaakt.
- **Back-up:** elke nacht om 03.00 uur in `/var/backups/clean`, 14 dagen bewaard. Kopieer deze map ook versleuteld naar een andere plek.
- **Echt versturen:** Clean Business PRO staat op veilig (niets wordt echt verstuurd). Zet `DRY_RUN=false` in `deploy-vps/.env` als u dat wilt.

Iedere app heeft een eigen database op dezelfde server. Gegevens uit uw testversie worden niet automatisch overgezet.
