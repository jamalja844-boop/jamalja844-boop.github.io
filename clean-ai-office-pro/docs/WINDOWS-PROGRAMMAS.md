# Windows-programma's op uw VPS

Bij **Beheer → Windows-programma's** installeert, opent en bedient u Windows-programma's (EXE en MSI) op de server.
Uw eigen computer hoeft daarvoor niet aan te staan. Alleen een directeur met tweestapsverificatie heeft toegang.

## Welke server?

| | Windows Server (aanbevolen) | Linux met Wine |
|---|---|---|
| Werkt met | vrijwel alle Windows-programma's | een deel; boekhoud- en kantoorprogramma's vaak niet |
| Snelheid | volledig | meestal goed |
| Kosten | licentie via uw VPS-aanbieder, als toeslag per maand | geen licentie |
| Onderhoud | Windows Update | na updates opnieuw testen |
| Advies | voor dagelijks zakelijk gebruik | voor een enkel eenvoudig programma, na een proef |

Neem minstens 4 GB geheugen, liever 8 GB. Niet elke aanbieder verkoopt een Windows-licentie. Vraag naar
**Windows Server 2019 of nieuwer met Desktop Experience**. Controleer ook of de licentie van elk programma gebruik op een server toestaat.

**Eerst controleren** (wijzigt niets):

- Windows: `powershell -ExecutionPolicy Bypass -File controleer-vps.ps1`
- Linux: `bash controleer-vps.sh`

Beide staan in de map `windows-agent`.

## Installeren op Windows Server

1. Maak een aparte gebruiker met beheerdersrechten, bijvoorbeeld `programmas`, met een lang wachtwoord. Meld u met die gebruiker aan.
2. Installeer Python 3.12 (64-bits) van python.org, inclusief de optie *py launcher*.
3. Download TightVNC (64-bits MSI) van www.tightvnc.com. Dit gratis programma geeft het scherm door.
4. Zet de map `windows-agent` op de server en start PowerShell **als administrator**:
   ```powershell
   powershell -ExecutionPolicy Bypass -File installeren-windows.ps1 -TightVnc C:\pad\naar\tightvnc.msi
   ```
   Het script controleert de handtekening van TightVNC en of het scherm alleen op de server zelf bereikbaar is. Is dat niet zo, dan stopt het.
5. Stel automatisch aanmelden in met **Autologon** van Microsoft Sysinternals, voor dezelfde gebruiker. Daardoor starten de programma's na een herstart
   van de server vanzelf. Autologon bewaart het wachtwoord versleuteld, maar een beheerder van de server kan het terughalen. Gebruik dit account daarom nergens anders voor.
6. Vul het getoonde adres en de sleutel in op het dashboard, tabblad **Server**.

Meld u via Extern bureaublad altijd met een **andere** beheerder aan. Doet u dat met de gebruiker `programmas`, dan neemt Windows het scherm over en blijft het in het dashboard zwart.

## Installeren op Linux (Ubuntu of Debian)

```bash
sudo bash windows-agent/installeren-linux.sh
```

Dit installeert Wine en start alles onder een eigen gebruiker zonder beheerdersrechten. Aan het eind ziet u het adres en de sleutel.

## Dashboard en programma's op verschillende servers

Het hulpprogramma luistert bewust alleen op de server zelf. Staat het dashboard ergens anders, zet er dan https voor, bijvoorbeeld met Caddy:

```
caddy reverse-proxy --from win.uwdomein.nl --to 127.0.0.1:8770
```

Sta in de firewall alleen het IP-adres van uw dashboardserver toe op poort 443. Voor het certificaat heeft Caddy poort 80 tijdelijk nodig. Open poort 5900 en 8770 nooit naar internet.

## Dagelijks gebruik

- **Installeren:** Bestanden → uploaden → Installeren. Klik de stappen door op het tabblad Scherm.
- **Toevoegen:** Programma's → Programma toevoegen. Gevonden programma's staan in de lijst.
- **Tegelijk werken:** open meer programma's; met **Wissel programma** gaat u naar het volgende venster. Iedereen die het scherm opent, ziet hetzelfde scherm.
- **Telefoon of tablet:** knop **Toetsenbord** opent het toetsenbord.
- **Back-up:** geef per programma de map met gegevens op. Back-ups draaien dagelijks; de laatste 14 blijven staan. Terugzetten gebeurt in een nieuwe map, uw huidige gegevens worden niet overschreven.
  De back-ups staan op dezelfde server. Download er regelmatig een naar een andere plek.
- Sluit een programma met een open database bij voorkeur af voor een back-up.

## Beperkingen

- Bestanden tot 4 GB per upload.
- Geluid, printers en usb-apparaten van uw eigen computer worden niet doorgegeven.
- Programma's met een eigen hardwarebeveiliging (dongle) werken meestal niet op een VPS.
