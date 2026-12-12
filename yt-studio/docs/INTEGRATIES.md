# Integraties — wat is echt beschikbaar?

Uitgangspunt: **geen fictieve integraties en geen verzonnen sleutels.** Elke provider gebruikt de officiële API.
Een provider zonder sleutel is *niet geconfigureerd* en wordt nooit stil vervangen door nepresultaten; agents die hem
nodig hebben worden als *overgeslagen* gemarkeerd met de reden.

## Status bij oplevering (gecontroleerd in de bouwomgeving)

| Integratie | Type | Status bij oplevering | Activeren |
|---|---|---|---|
| Lokale ontwerpkaarten (Pillow) | beeld | ✅ werkt, gratis | — |
| eSpeak NG | voice-over | ✅ werkt, gratis (nl/en/ar) | — |
| FFmpeg | video | ✅ werkt (H.264/AAC, libass-ondertitels) | — |
| Anthropic Claude (Opus 5.5 / Sonnet 5.5 / Haiku 5.5 / Fable 5.2) | LLM | ⚪ geen sleutel | `ANTHROPIC_API_KEY` |
| OpenAI (GPT-5, gpt-image-1, TTS) | LLM/beeld/TTS | ⚪ geen sleutel | `OPENAI_API_KEY` |
| Google Gemini | LLM | ⚪ geen sleutel | `GEMINI_API_KEY` |
| ElevenLabs | TTS | ⚪ geen sleutel | `ELEVENLABS_API_KEY` (+ optioneel `ELEVENLABS_VOICE_ID`) |
| Ollama | LLM, lokaal en gratis | ⚪ geen server | `OLLAMA_BASE_URL=http://host:11434` |
| YouTube Data API v3 | onderzoek | ⚪ geen sleutel | `YOUTUBE_API_KEY` |
| YouTube OAuth (upload, thumbnails, Analytics API) | publicatie | ⚪ geen OAuth-client | `GOOGLE_CLIENT_ID/SECRET` — zie INSTALLATIE.md |

De HTTP-koppelingen zijn getest met gemockte responses (`tests/test_providers.py`); de echte netwerkverbinding is pas
te verifiëren met jouw sleutels: `python -m app.cli check-integrations --live` of **Live test** in het dashboard
(vraagt alleen de modellenlijst op — kost niets).

## Kosten
Prijzen per model staan in de provider-klassen (`MODELS`) en worden gebruikt voor schattingen en kostenregistratie.
Controleer ze periodiek tegen de prijspagina's van de providers. Betaalde stappen draaien pas na een
kostengoedkeuring in het dashboard.

## MCP-servers
- **Aangeboden door de studio**: `app/mcp_server.py` (stdio). Zie INSTALLATIE.md. Bewust zonder goedkeuringstools.
- **MCP-connectors in Claude.ai** (zoals vidIQ, ElevenLabs, Canva of Higgsfield) zijn gekoppeld aan een persoonlijke
  Claude-sessie, niet aan deze server. De backend kan ze niet aanroepen; daarom gebruikt de studio de officiële
  REST-API's van die diensten met je eigen sleutel.

## Modelkeuze
Per project kies je per taak (LLM, beeld, TTS) een `provider:model`; *Automatisch* kiest de eerste geconfigureerde
provider in de voorkeursvolgorde (`providers/registry.py:PREFERENCE`), gratis/lokaal waar mogelijk.
