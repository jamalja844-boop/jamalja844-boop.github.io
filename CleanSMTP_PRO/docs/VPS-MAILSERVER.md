# Eigen mailserver op een VPS (optioneel)

CLEAN SMTP PRO verstuurt via **ieder SMTP-account** dat u al heeft. Een eigen mailserver is alleen nodig als u
volledige controle wilt. De software (Ubuntu, Postfix, OpenDKIM, Caddy) is gratis; **de VPS zelf kost geld bij een
hostingpartij naar keuze**. Huur die alleen als u dat zelf besluit – deze handleiding koopt of activeert niets.

## Vooraf controleren

1. **Poort 25 uitgaand**: veel aanbieders blokkeren die standaard. Vraag het na vóór u een VPS kiest.
2. **Reverse DNS (PTR)**: het IP-adres van de VPS moet terugverwijzen naar bijv. `mail.cleanschoonmaakbedrijf.nl`.
   Dit stelt u in bij de VPS-aanbieder.
3. **Schoon IP-adres**: controleer het IP op bekende blokkeerlijsten. Een nieuw IP moet "opwarmen": begin met
   kleine aantallen per dag en verhoog geleidelijk. Stel de daglimiet in CLEAN SMTP PRO daarop in.
4. Grote aantallen marketingmail via een eigen server worden door mailboxaanbieders streng beoordeeld. Voor alleen
   transactionele mail en kleine nieuwsbrieven aan klanten is een eigen server goed te doen.

## 1. Postfix (alleen verzenden, alleen lokaal of met inlog)

```bash
sudo apt update && sudo apt install -y postfix opendkim opendkim-tools libsasl2-modules sasl2-bin
# kies "Internet Site", systeemnaam: cleanschoonmaakbedrijf.nl
sudo hostnamectl set-hostname mail.cleanschoonmaakbedrijf.nl
```

`/etc/postfix/main.cf` (aanvullingen):
```
myhostname = mail.cleanschoonmaakbedrijf.nl
myorigin = cleanschoonmaakbedrijf.nl
inet_interfaces = loopback-only        # alleen CLEAN SMTP PRO op dezelfde server
mydestination = localhost
smtpd_relay_restrictions = permit_mynetworks, reject
smtp_tls_security_level = may
smtp_tls_loglevel = 1
milter_default_action = accept
smtpd_milters = inet:127.0.0.1:8891
non_smtpd_milters = $smtpd_milters
```
Draait CLEAN SMTP PRO op een andere machine, gebruik dan `inet_interfaces = all`, poort 587 met SASL-inlog
(`submission` in `master.cf`, `smtpd_sasl_auth_enable = yes`, `smtpd_tls_security_level = encrypt`) en een
TLS-certificaat (bijv. van Let's Encrypt via `certbot certonly --standalone -d mail.cleanschoonmaakbedrijf.nl`).
**Zet nooit een open relay aan.**

In CLEAN SMTP PRO: account met host `127.0.0.1`, poort `25`, beveiliging *geen* (alleen lokaal!), geen inlog.

## 2. DKIM

U kunt kiezen:
- **CLEAN SMTP PRO ondertekent zelf** (eenvoudigst): *Domeinen → domein → DKIM-record* in DNS zetten, controleren
  en ondertekening aanzetten. OpenDKIM is dan niet nodig (laat de milter-regels weg).
- **OpenDKIM op de server** ondertekent alles wat Postfix verstuurt:
```bash
sudo mkdir -p /etc/opendkim/keys/cleanschoonmaakbedrijf.nl
sudo opendkim-genkey -b 2048 -d cleanschoonmaakbedrijf.nl -D /etc/opendkim/keys/cleanschoonmaakbedrijf.nl -s mail -v
sudo chown -R opendkim:opendkim /etc/opendkim
```
`/etc/opendkim.conf`: `Domain cleanschoonmaakbedrijf.nl`, `Selector mail`,
`KeyFile /etc/opendkim/keys/cleanschoonmaakbedrijf.nl/mail.private`, `Socket inet:8891@127.0.0.1`.
Het DNS-record staat in `mail.txt`. Herstart: `sudo systemctl restart opendkim postfix`.

## 3. DNS-records

| Naam | Type | Waarde |
|---|---|---|
| `mail` | A | IP-adres van de VPS |
| `@` | TXT | `v=spf1 ip4:<IP-van-de-VPS> include:<bestaande-mailprovider> ~all` (één SPF-record per domein!) |
| `<selector>._domainkey` | TXT | zoals getoond in CLEAN SMTP PRO of in `mail.txt` |
| `_dmarc` | TXT | `v=DMARC1; p=none; rua=mailto:info@cleanschoonmaakbedrijf.nl` – na enkele weken zonder problemen naar `p=quarantine` |

Controleer daarna in *Domeinen → Controleren*.

## 4. Bounces automatisch verwerken

Laat bounces naar een adres op deze server gaan en geef ze door aan CLEAN SMTP PRO:

1. Maak in CLEAN SMTP PRO een API-sleutel met **alleen** het recht `bounces`.
2. `/etc/clean-smtp-bounce.conf` (rechten `640`, groep `postfix`):
   ```
   URL=http://127.0.0.1:8110
   KEY=<de sleutel>
   ```
3. Postfix: `mydestination = localhost, bounces.cleanschoonmaakbedrijf.nl` en in `/etc/aliases`:
   `bounces: "|/usr/bin/python3 /opt/CleanSMTP_PRO/scripts/bounce_pipe.py"`, daarna `sudo newaliases`.
   (MX-record `bounces` → `mail.cleanschoonmaakbedrijf.nl`, en `inet_interfaces = all` voor inkomende poort 25.)
4. Gebruik in het SMTP-account in CLEAN SMTP PRO een *Return-Path*/afzender op dat domein, of laat het
   antwoordadres staan en verwerk bounces handmatig.

Harde weigeringen tijdens het verzenden (5xx) worden altijd direct herkend, ook zonder deze stap.

## 5. Onderhoud

- `sudo unattended-upgrades` aan, firewall (`ufw allow 22,80,443,25/tcp`; 587 alleen als nodig).
- Logboek: `journalctl -u postfix` en *Berichten* in CLEAN SMTP PRO (serverantwoord per bericht).
- Houd DMARC-rapporten in de gaten en verlaag het tempo als er veel weigeringen zijn.
