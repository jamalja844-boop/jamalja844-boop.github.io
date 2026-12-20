# Privacy en AVG – CLEAN TIJDREGISTRATIE PRO

Gecontroleerd op 20-12-2026 aan de hand van de Autoriteit Persoonsgegevens, pagina *Volgsystemen in het vervoer*
(bijgewerkt 13-12-2024): een niet-verplicht volgsysteem mag alleen met een geldige reden die zwaarder weegt dan de
privacy van de werknemer; gegevens moeten goed beveiligd en gewist worden zodra ze niet meer nodig zijn; tijdens
privégebruik weegt privacy zwaarder. Dit is geen juridisch advies; laat uw verwerkingsregister en eventuele DPIA
toetsen en betrek de ondernemingsraad/personeelsvertegenwoordiging waar van toepassing.

## Hoe de software dit afdwingt (in de server, niet alleen in de app)

| Onderwerp | Maatregel |
|---|---|
| Locatie | Alleen op het moment van in- of uitklokken en alleen als de beheerder locatiecontrole aanzet (*uit*, *waarschuwen* of *verplicht*). Er worden **geen coördinaten** opgeslagen, alleen de afstand tot de klantlocatie in meters. Geen achtergrondlocatie: de Android-app vraagt die toestemming niet eens aan. |
| Ziekte | Alleen begin- en hersteldatum; geen diagnose of medische toelichting (veld bestaat niet). |
| Foto's en handtekeningen | Versleuteld opgeslagen (Fernet/AES), alleen via de API met rechtencontrole te openen. |
| Toegang | Rollen met minimale rechten; medewerkers zien alleen eigen gegevens. 2FA voor beheerders; blokkade na 5 foute pogingen; sessies in te zien en in te trekken. |
| Wijzigingen | Iedere correctie vereist een reden en wordt met oud/nieuw vastgelegd; volledig logboek. |
| Bewaartermijnen | Instelbaar per gegevenssoort, standaard: werkfoto's 365 dagen, ziekmeldingen 730 dagen, offline-acties 30 dagen, meldingen 180 dagen, registraties 7 jaar (fiscale bewaarplicht loonadministratie). Dagelijks automatisch verwijderd. |
| Inzage | *Mijn gegevens* download voor iedere gebruiker. |
| Verwijderen | Alleen Eigenaar/Administrator, met bevestiging; gebruikers aan wie urenregistraties gekoppeld zijn kunnen niet worden verwijderd (bewaarplicht), wel geblokkeerd. |
| Back-ups | Bevatten de database en versleutelde bestanden; de sleutel zit er bewust niet in. |
| E-mail | Weekbriefjes en andere mails worden nooit automatisch verzonden: eerst concept, daarna expliciete klik. |

## Informeren van medewerkers

Laat medewerkers vóór gebruik weten: welke gegevens worden vastgelegd (tijden, locatie-afstand indien aan, foto's die
zij zelf maken), waarvoor (loon, planning, facturatie aan klanten), hoe lang, wie toegang heeft, en dat zij inzage
kunnen downloaden en correctie kunnen vragen.
