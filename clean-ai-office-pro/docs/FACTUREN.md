# Facturen maken en versturen

Ga naar **Financieel → Facturen**. Elke factuur begint als **concept** met een PDF (met logo).
Versturen gebeurt altijd via het **Goedkeuringscentrum**: zonder uw akkoord gaat er niets naar de klant.

## Eenmalig instellen

**Instellingen → Bedrijfsgegevens**: vul in

- **KvK-nummer**
- **btw-identificatienummer** (NL…B01)
- **IBAN**

Optioneel: BIC, e-mailadres voor facturen, telefoon, voettekst. KvK, btw-id en IBAN zijn wettelijke
factuurvereisten (art. 35a Wet OB). Zonder deze drie blokkeert het systeem het versturen.

Btw-tarief en betalingstermijn komen uit **Instellingen → Btw** en **Instellingen → Debiteuren**.

## Drie manieren om een factuur te maken

1. **+ Nieuwe factuur**: kies een bestaande klant of vul een **nieuwe klant** in (de klant wordt dan
   direct aangemaakt). Voeg regels toe (omschrijving, aantal, eenheid, prijs, btw 21/9/0%).
2. **Facturen uit uren**: kies een maand. Per klant ontstaat één conceptfactuur met de **goedgekeurde**
   uren per locatie maal het uurtarief, maximaal de contracturen. Meerwerk boven het contract wordt
   alleen vermeld ter beoordeling. Klanten die voor die maand al een factuur hebben worden overgeslagen,
   zodat er nooit dubbel gefactureerd wordt.
3. **Offerte geaccepteerd**: klik bij een verzonden offerte op **Geaccepteerd → klant + factuur**. Het
   systeem
   - maakt de **klant** aan uit de offerteaanvraag (naam, contactpersoon, e-mail, adres),
   - maakt een **locatie** met de contracturen, het uurtarief en de bezoekdagen uit de offerte,
   - maakt een **conceptfactuur** voor de eerste maand op basis van de offerteregels.

## Versturen

Klik bij een conceptfactuur op **Versturen**. De factuur gaat naar **Goedkeuringen** (u kunt daar de
PDF en de e-mailtekst bekijken). Na **Goedkeuren** wordt de e-mail met de PDF verstuurd via Gmail
of Outlook, krijgt de factuur status **open** en telt hij mee bij de debiteuren en herinneringen.
Bij **Afwijzen** wordt het weer een concept dat u kunt aanpassen.

Zonder gekoppeld e-mailaccount, of met `DRY_RUN=true`, wordt het versturen alleen gesimuleerd en gelogd.

## Correcties

Verstuurde facturen kunnen niet worden gewijzigd of verwijderd (fiscale bewaarplicht 7 jaar,
doorlopende nummering). Gebruik **Crediteren**: er ontstaat een conceptcreditfactuur met
negatieve bedragen en een verwijzing naar de oorspronkelijke factuur.

## Betalingen

Ontvangen betalingen registreert u met **Betaling registreren** of door een bankafschrift
(CAMT.053) te importeren. Een betaling met het factuurnummer in de omschrijving wordt automatisch
gekoppeld. Het systeem voert zelf nooit betalingen uit.
