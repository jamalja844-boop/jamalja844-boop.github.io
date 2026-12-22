# Privacy (AVG) en verzendregels – CLEAN SMTP PRO

Gecontroleerd op 20-12-2026 aan de hand van de bronnen onderaan. Dit is geen juridisch advies; laat uw
privacyverklaring en verwerkingsregister controleren.

## Welke regels gelden

- **Telecommunicatiewet art. 11.7** (spamverbod): ongevraagde elektronische berichten voor commerciële doeleinden
  aan natuurlijke personen mogen alleen met **voorafgaande toestemming**, of aan **bestaande klanten** voor eigen
  gelijksoortige producten/diensten als zij bij het verkrijgen van het adres en bij ieder bericht de mogelijkheid
  krijgen zich kosteloos af te melden. Ieder bericht vermeldt de identiteit van de afzender en een geldig
  afmeldadres. Toezicht: ACM.
- **AVG**: grondslag, dataminimalisatie, bewaartermijnen, rechten van betrokkenen (inzage, verwijderen, bezwaar).
  Bij direct marketing is bezwaar altijd absoluut (art. 21 lid 3 AVG).
- **Eisen van grote mailboxaanbieders** (Gmail, Yahoo, Microsoft) voor bulkafzenders: SPF, DKIM, DMARC,
  één-klik-afmelden (RFC 8058) en verwerken van afmeldingen binnen 2 dagen.

## Hoe de software dit afdwingt (in de server, niet alleen in de interface)

| Regel | Uitvoering |
|---|---|
| Grondslag | Ieder contact heeft een grondslag (`toestemming`, `klant`, `geen`) met bron, tekst, tijdstip en IP. Contacten zonder grondslag krijgen geen campagnes. Bij import moet u bevestigen dat u de grondslag kunt aantonen |
| Double opt-in | Aanmeldingen via de API krijgen een bevestigingsmail; pas na klikken worden zij actief. Geen herhaling binnen 24 uur |
| Afmelden | Iedere campagnemail heeft een afmeldlink en de headers `List-Unsubscribe` en `List-Unsubscribe-Post` (één klik). Afmelden werkt direct, annuleert wachtende campagnemails en plaatst het adres op de onderdrukkingslijst |
| Afmelding blijvend | Een afgemeld adres wordt bij import nooit opnieuw aangemeld; een afmelding kan niet van de onderdrukkingslijst worden gehaald (alleen het contact zelf via een nieuwe bevestigde aanmelding) |
| Afzenderidentiteit | Voettekst met bedrijfsnaam, adres en contactgegevens onder iedere campagne |
| Bounces | Harde bounces gaan op de onderdrukkingslijst; er wordt niet opnieuw naar verstuurd |
| Limieten | Per account uur- en daglimiet; geen wisselen van account om limieten te omzeilen |
| Nieuwsbrieven | Alleen na goedkeuring (optioneel vier ogen), niet via de API |
| Geen tracking | Geen open-pixels en geen klik-omleidingen; er worden dus ook geen open-/klikgegevens van ontvangers verwerkt |

Transactionele mail (rapporten, facturen) valt niet onder het spamverbod en wordt alleen tegengehouden voor
harde bounces, klachten en handmatige blokkades, niet voor een nieuwsbriefafmelding.

## Rechten van betrokkenen

*Contacten → contact openen*: **Exporteren** (alle gegevens en verzendhistorie als JSON) en **Verwijderen**.
Bij verwijderen blijft alleen het e-mailadres op de onderdrukkingslijst staan (gerechtvaardigd belang: voorkomen
dat iemand na een afmelding opnieuw mail krijgt).

## Bewaartermijnen (instelbaar bij *Beheer → Bewaartermijnen*)

| Gegeven | Standaard |
|---|---|
| Inhoud van verzonden berichten | 90 dagen (daarna blijven alleen status en metadata) |
| Berichten en gebeurtenissen | 730 dagen |
| Bijlagen van API-berichten | 30 dagen |
| Webhook-leveringen | 30 dagen |
| Activiteitenlogboek | volgens de suite-instelling |

## Bronnen

- Telecommunicatiewet art. 11.7 – wetten.overheid.nl
- ACM, *Regels voor het versturen van e-mail, sms en andere elektronische berichten* – acm.nl
- Autoriteit Persoonsgegevens, *Direct marketing* – autoriteitpersoonsgegevens.nl
- Google, *Email sender guidelines*; Yahoo, *Sender best practices*; RFC 8058
