# Testproducties (uitvoeren na de installatie, in Claude Code of Codex)

Voorbereiding: zet in `~/AdobeStudio/input/` een paar eigen foto's en clips van je werk (bijvoorbeeld kantoor, ramen, team, voor/na).
Vervang zo mogelijk het logo door een hoge-resolutie master: `~/.adobe-mcp/brand/logo/clean-schoonmaakbedrijf-logo-master.png` (of .ai/.svg/.pdf).

## Test 1: Reclameposter in Photoshop
> Gebruik de skill photoshop-designer. Test eerst photoshop_ping. Maak een A3-reclameposter (3508×4961 px, 300 ppi) voor Clean Schoonmaakbedrijf B.V. in de huisstijl uit ~/.adobe-mcp/brand/brand.json. Achtergrond: de foto ~/AdobeStudio/input/<foto>.jpg (als kopie, verbeterd met enhance/tooncorrectie). Kop: "Schoon kantoor, blije collega's". Subkop: "Kantoren · Horeca · VvE · Glasbewassing · Vloeronderhoud". CTA-balk #13517C: "Bel 030-2378037 · cleanschoonmaakbedrijf.nl". Gebruik alleen het originele logo. Sla op als ~/AdobeStudio/output/<datum>/poster/poster-a3.psd en exporteer PNG, JPG en WebP. Toon me een preview en controleer de spelling.

## Test 2: Reclamevideo van 30 seconden in Premiere Pro
> Gebruik de skills commercial-video-maker en premiere-video-editor. Run eerst verify_premiere_connection. Maak in een nieuw project "Clean-reclame-30s" een sequence van 1920×1080 bij 25 fps volgens de 30-secondenstructuur uit de skill, met de clips uit ~/AdobeStudio/input/. Voeg korte overgangen, een basiskleurcorrectie, muziek met ducking en Nederlandse ondertitels (WhisperX indien aanwezig) toe. Eindig op het logo-eindbeeld uit test 3. Exporteer naar ~/AdobeStudio/output/<datum>/reclame/clean-30s-1080p.mp4 en controleer met ffprobe dat de video 30 s duurt.

## Test 3: Geanimeerd bedrijfslogo in After Effects
> Gebruik de skill logo-animation. Test de verbinding met get-help en run-script getProjectInfo. Maak de comp "Clean-logo-reveal" (1920×1080, 25 fps, 5 s, witte achtergrond). Vraag me daarna om ae-import-logo.jsx te draaien en animeer de laag LOGO met de "Clean wipe"-reveal (masker, glans en overshoot) plus de regel "Bel 030-2378037" in Roboto eronder. Vertel me daarna welke knoppen ik voor de render klik (MP4 + ProRes 4444 met alpha).
