# Installeren

## Windows: welke kiest u?

- **Verder testen:** `CleanBusinessPRO_Test_Setup_1.6.1.exe`. Dit werkt uw bestaande testversie bij. Uw testgegevens blijven staan.
- **Op meer apparaten werken:** zet de apps op een server, zie *Alle apps op uw eigen server*.
- **Echt gebruiken op kantoor:** `CleanBusinessPRO_Setup_1.6.1.exe`. Deze heeft PostgreSQL (gratis database) nodig; de installatie helpt daarbij.
  Kies bij PostgreSQL zelf een wachtwoord en bewaar dat goed.

Zo installeert u:

1. Sluit het programma als het nog openstaat.
2. Dubbelklik op het EXE-bestand. Meldt Windows "Uw pc is beschermd", kies dan **Meer informatie** en **Toch uitvoeren**. Die melding komt
   doordat het bestand geen betaald certificaat heeft.
3. Er opent een tweede venster dat het programma afbouwt. Laat dat openstaan tot er staat dat het klaar is.
4. Start via het pictogram op het bureaublad.

Verwijderen kan via **Instellingen, Apps**. Uw gegevens blijven dan staan.

## Android

1. Zet het APK-bestand op de telefoon en tik erop.
2. Sta "Installeren uit deze bron" eenmalig toe.
3. Vul bij de eerste start het serveradres in dat u van kantoor krijgt.

Clean Tijdregistratie 1.4.0 installeert u over versie 1.3 heen. De AAB-bestanden zijn alleen voor Google Play; die kunt u niet op een telefoon openen.

## iPhone en iPad

De IPA-bestanden zijn nog niet door Apple ondertekend en kunt u daarom **niet** op een iPhone zetten. Dat kan na aanmelding bij Apple; zie
*iPhone en iPad naar TestFlight*. Zodra de server op https draait, werkt het al zonder winkel zo: open het adres in Safari, tik op **Deel** en kies
**Zet op beginscherm**.

## NFC eerst zelf testen

Zet NFC pas in voor uw medewerkers als dit op een echte telefoon is gelukt:

1. Koppel een NFC-tag aan een locatie via **NFC-tags** in Clean Tijdregistratie.
2. Houd de telefoon tegen de tag: de app moet inklokken melden.
3. Herhaal meteen: de tweede scan moet worden geweigerd.
4. Scan later opnieuw: de app moet uitklokken.
5. Zet vliegtuigstand aan en scan: de scan moet worden bewaard en later verzonden.
6. Controleer de tijden op kantoor onder **Registraties**.
