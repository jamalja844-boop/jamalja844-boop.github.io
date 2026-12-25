# Stageshow voor Claude Code (Windows)

Dubbelklik op `Installeren.cmd`. De installer:

1. maakt een back-up in `C:\Users\<naam>\claude-backup-<datum>`;
2. installeert Node.js en FFmpeg via winget als ze ontbreken, en gebruikt Chrome of Edge;
3. zet `stageshow` en `stageshow-export` in `C:\Users\<naam>\.claude\skills`;
4. installeert de pakketten, past beveiligingsupdates toe en voert de controles uit;
5. exporteert de demo naar `Documenten\Stageshow-demo`.

Start daarna Claude Code opnieuw en typ bijvoorbeeld:

    /stageshow Maak een geanimeerde demo van onze planning-app met een telefoon en exporteer naar MP4

Opnieuw uitvoeren kan veilig: eigen scenes blijven staan. Wijzigingen in de kit van Stageshow zelf worden overschreven.

## Zelf exporteren

    node "%USERPROFILE%\.claude\skills\stageshow-export\scripts\export.mjs" clean-dashboard --formats mp4,gif,webm,html

Staand voor Reels, Shorts en Stories: voeg `--size 1080x1920 --width 360` toe. Alle opties staan in `stageshow-export/SKILL.md`.

## Terugdraaien

Verwijder de mappen `stageshow` en `stageshow-export` uit `.claude\skills`, of zet de back-up terug.

## Licentie

Stageshow is van Benji Taylor (MIT, zie `LICENSE-stageshow.txt`), vastgezet op versie 1.1.1. Merklogo's en app-iconen in Stageshow vallen niet onder die licentie. De namen en cijfers in de demo zijn fictief.
