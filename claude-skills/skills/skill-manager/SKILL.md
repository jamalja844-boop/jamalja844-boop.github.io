---
name: skill-manager
description: Beheert de Claude Code-skills in ~/.claude/skills - overzicht met herkomst en versie, controle op nieuwe versies (officiële repositories, npm, PyPI), ontbrekende afhankelijkheden, validatie van SKILL.md, tests draaien, kapotte skills repareren, back-ups maken en herstellen, en veilig bijwerken (eerst wijzigingen en verdachte patronen tonen, pas installeren na toestemming). Gebruik bij vragen als "welke skills heb ik", "zijn er updates", "werk skills bij", "repareer skill X", "zet een back-up terug". Use for listing, updating, testing, repairing and restoring Claude Code skills.
---

# Skill-manager

```bash
M="python3 ~/.claude/skills/skill-manager/scripts/manage.py"
$M list                         # alle skills: herkomst (eigen/officieel/overig), versie, geldig, test aanwezig
$M check-updates                # nieuwe versies van officiële skills (git), npm- en PyPI-pakketten — wijzigt niets
$M deps                         # ontbrekende commando's / Python- / Node-pakketten per skill
$M validate                     # SKILL.md-frontmatter en verwijzingen naar scripts
$M test ffmpeg-studio ui-review # zelftests draaien (--all voor alles, --quick = alleen frontmatter)
$M backup                       # handmatige back-up van alle skills
$M backups                      # lijst van back-ups
$M restore 20261214-024545 auto-editor            # DRY-RUN
$M restore 20261214-024545 auto-editor --confirm  # na toestemming (maakt eerst een back-up van de huidige versie)
$M repair website-developer                       # diagnose + plan (DRY-RUN)
$M update hyperframes                             # haalt nieuwste tag op, toont diff + review (DRY-RUN)
$M update hyperframes --to v0.10.43 --confirm     # pas na toestemming van de gebruiker
$M install-official unslop-anything               # officiële skill (opnieuw) installeren op de vastgepinde versie
```

## Regels (verplicht)
1. **Nooit bijwerken zonder toestemming.** Toon eerst de uitvoer van `update …` zonder `--confirm` (versies, gewijzigde bestanden,
   gevonden patronen zoals `child_process`, externe URL's, `settings.json`, `curl | sh`), leg uit wat het betekent en vraag:
   "Mag ik <groep> bijwerken van <oud> naar <nieuw>?". Pas daarna `--confirm`.
2. Elke wijziging maakt eerst een back-up in `~/.claude/skills-backup/<tijd>-<reden>/`. Herstellen kan altijd met `restore`.
3. Na een update: `$M test <skill>` en bij succes `manifest.json` (`ref`, `version`) bijwerken en committen.
4. Skills van derden die niet in `manifest.json` staan (herkomst "overig") worden nooit gewijzigd of verwijderd.
5. `~/.claude/settings.json` en hooks worden niet aangepast (de optionele Unslop-hook is bewust niet geïnstalleerd).

## Bronnen (manifest.json)
| Groep | Repository | Vastgepind op | Licentie | Skills |
|---|---|---|---|---|
| unslop-anything | github.com/erkamyaman/unslop-anything | e56ffb1 (v4.0.0) | MIT | unslop-anything |
| hyperframes | github.com/heygen-com/hyperframes | v0.10.42 | Apache-2.0 | hyperframes, hyperframes-cli, hyperframes-registry, media-use |
| remotion | github.com/remotion-dev/skills | 95b307d (4.0.549) | Remotion License | 14 × remotion-* |
| eigen | deze repository, `claude-skills/skills` | git | — | 29 studio- en workflow-skills |

Officiële skills worden geïnstalleerd met hun eigen installer (Unslop: `node cli/install.js --agent claude`) of met
`npx skills@1.5.13 add . --skill … --global --agent claude-code --copy` vanuit een gecontroleerde checkout op de vastgepinde ref.

## Installatievereisten
Python ≥ 3.10 (alleen standaardbibliotheek), git, Node/npm (voor `npm view` en de skills-CLI). Netwerk alleen voor `check-updates`, `update` en `install-official`.

## Foutdetectie
- `Bron niet gevonden` bij update/repair van een eigen skill → `--source /pad/naar/repo/claude-skills` (eerst `git pull` daar).
- `installatie mislukt` → niets is verloren: `$M backups` en `$M restore <tijd> --confirm`.
- `check-updates` toont `?` → geen netwerk of repository onbereikbaar; probeer later.
- Een skill verschijnt niet in Claude Code → `$M validate` (name moet gelijk zijn aan de mapnaam, description verplicht), daarna Claude Code herstarten.

## Testprocedure
`bash ~/.claude/skills/skill-manager/tests/test.sh` werkt in een tijdelijke skills-map (`CLAUDE_SKILLS_DIR`) en test list, validate, backup, restore (dry-run en echt) en repair van een bewust beschadigde skill.

## Beveiliging
- Pakketnamen en repositories komen uit `manifest.json` (officiële bronnen), niet uit vrije invoer.
- Updates worden eerst in een tijdelijke map opgehaald en gescand; installatie-scripts draaien pas na `--confirm`.
- HyperFrames wordt geïnstalleerd met `HYPERFRAMES_NO_TELEMETRY=1` en `DO_NOT_TRACK=1`.

## Onderhoud & updates
Voeg een nieuwe officiële skill toe in `manifest.json` (`repo`, `ref`, `license`, `skills`, `install`). Documentatie: Claude Code skills (docs.claude.com/en/docs/claude-code/skills), skills-CLI (github.com/vercel-labs/skills).
