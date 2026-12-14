# Voorbeeldproject video: reclamefilm uit foto's

Maakt een reclamefilm van 15 seconden uit 4 foto's, in **16:9, 9:16 en 1:1** (Full HD), met
voice-over, achtergrondmuziek (automatische ducking), titel, call-to-action en ingebrande
Nederlandse ondertitels. Daarna volgt automatische kwaliteitscontrole.

```bash
./make-assets.sh                                   # testmateriaal maken (of eigen bestanden in assets/ zetten)
python3 ../../skills/creative-director/scripts/produce.py brief.json --dry-run   # plan bekijken
~/.claude/studio/.venv/bin/python ../../skills/creative-director/scripts/produce.py brief.json
```

Resultaat in `out/nieuwe-collectie/`: drie MP4's, ondertitels (SRT/VTT/ASS/JSON), `manifest.json` en `RAPPORT.md`.
Voor 4K: zet `"res": 2160` in `brief.json`. Er wordt niets gepubliceerd.
