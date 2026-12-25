# Medewerkersportaal, inklokken en uren (versie 1.5)

## Op kantoor: menu Operatie → Inklokken & uren

| Tabblad | Wat u daar doet |
|---|---|
| Nu aan het werk | Zien wie is ingeklokt, wie had moeten beginnen (15 minuten na de begintijd) en iemand uitklokken die het vergat |
| Uren controleren | Kiezen op periode, medewerkers, klanten, objecten en status; goedkeuren, aanpassen met een reden, afkeuren, heropenen, en precies die keuze downloaden als Excel of PDF |
| Verlofaanvragen | Goedkeuren of afwijzen; goedgekeurd verlof telt direct mee in de planning |
| QR-codes | Een poster per object printen, een nieuwe code maken en de regels voor inklokken instellen |
| Accounts medewerkers | Een account maken, een nieuw tijdelijk wachtwoord geven of de toegang blokkeren |

**Beginnen:** voeg de medewerker toe bij Personeel & HR, maak daarna bij Accounts medewerkers een account en geef het webadres,
het e-mailadres en het tijdelijke wachtwoord zelf door. Het programma verstuurt niets. Bij de eerste keer inloggen kiest de medewerker een eigen wachtwoord.

**Tijden:** per regel ziet u week, dag, datum, in, uit en pauze, ook in Excel en PDF. Grijs en schuin is de tijd uit het rooster: er is dan niet geklokt.
Uren uit de aparte app Clean Tijdregistratie komen zonder kloktijden binnen; die staan in dat programma.

**Signalen** bij de uren: ver van het object, niet ingeroosterd, langer dan 12 uur, eindtijd zelf ingevuld, uitgeklokt door kantoor of helemaal zelf ingevuld.
De knop *Alles zonder signaal goedkeuren* slaat deze regels over. Goedgekeurde uren gaan zoals altijd naar Administratie en de facturen.

## De medewerker: `<uw webadres>/mijn-werk`

- Inklokken via een dienst van vandaag, een ander bekend object of de QR-code (scanknop in het portaal of de gewone camera van de telefoon).
- Pauze, afvinklijst uit het werkprogramma van het object en een opmerking bij het uitklokken.
- Eigen uren per week, vergeten uren doorgeven, verlof aanvragen en ziek melden (zonder medische informatie).
- Nederlands, Engels, Arabisch, Frans, Duits, Spaans, Turks en Pools.

## Privacy en beveiliging

- De rol `medewerker` kan op de server alleen het eigen portaal aanroepen; al het andere wordt geweigerd. Klantprijzen, collega's en andere objecten zijn niet te zien.
- De locatie wordt alleen bij in- en uitklokken gevraagd. Alleen de afstand tot het object wordt bewaard. Weigert iemand, dan kan die gewoon inklokken.
  Informeer medewerkers vooraf over deze controle (AVG).
- Een code op een poster is te fotograferen. Gebruik de afstandscontrole als extra signaal en maak zo nodig een nieuwe code.

## Beperkingen

- **De testversie op uw computer is niet bereikbaar voor telefoons.** Daarvoor moet het programma op een server met een eigen webadres en https draaien
  (zie [VPS.md](VPS.md)). Stel daar `PUBLIC_URL` in en print de posters daarna opnieuw.
- Er is internet nodig om in en uit te klokken. De aparte app Clean Tijdregistratie blijft bestaan. Gebruik per medewerker één van de twee, anders staan uren dubbel;
  de urenimport slaat een dag over als er in dit programma al uren van dezelfde medewerker op hetzelfde object staan.
- Werkprogramma's worden getoond in de taal waarin u ze invoert.

## Uren kiezen en downloaden (1.6)

1. Kies een periode: vandaag, week, maand, vierwekelijkse periode, jaar of eigen datums. Met ‹ en › gaat u een periode terug of vooruit.
   Vierwekelijkse periode 1 is week 1 t/m 4; periode 13 loopt tot het einde van het weekjaar (week 52, of 53 zoals in 2026).
2. Kies bij Medewerkers, Klanten, Objecten en Status één of meer namen. Niets gekozen betekent: alles. Filters gelden samen.
3. Vink eventueel losse regels aan. **Wat downloaden** springt dan op "Geselecteerde uren".
4. Kies rapport, verdeling (apart per medewerker, klant of object) en kolommen, en klik op Excel of PDF.

De cijfers boven de tabel gaan altijd over precies wat er in het bestand komt. Afgekeurde uren staan er wel in, maar tellen niet mee.

**Afwijkingen** zijn alleen waarschuwingen: begin, einde en pauze die niet bij de uren passen, of meer dan een kwartier verschil met het rooster.
Er wordt nooit iets vanzelf aangepast. "Zonder signaal goedkeuren" slaat deze regels over; los goedkeuren vraagt eerst om bevestiging.

**Loonadministratie** telt alleen goedgekeurde uren. "Boven contract" zijn de uren per week boven de contracturen van de medewerker; of dat overuren
met een toeslag zijn, bepaalt uw cao. Zaterdag- en zondaguren staan apart als basis voor een toeslag. Percentages en bedragen rekent het programma niet uit.

Bekijken mag met een account voor planning, HR, administratie of directie. Downloaden en goedkeuren mag alleen administratie en directie. De server controleert dit.
