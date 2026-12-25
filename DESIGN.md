# Ontwerp van Loopwave

Geldt voor `stream.html`, `app.html` en `studio.html`. Lees dit voor je iets aan de vormgeving verandert.

## Richting

De regiekamer van een zender: rustig, neutraal, leesbaar. Kleur draagt informatie.

- **Rood betekent live.** `--live` staat alleen op dingen die nu uitzenden (en op de knop die dat stopt). Nooit als versiering of gewone knopkleur. Fouten gebruiken `--bad`.
- **De zendband** is het herkenningsteken: 24 uur als strook, met het kanaal dat doorloopt en de laptop die uit staat.
- Een video houdt overal dezelfde gedempte programmakleur (`--p1` en verder).

## Waarden

| Token | Licht | Donker | Gebruik |
|---|---|---|---|
| `--paper` | `#f1f3f2` | `#101415` | achtergrond |
| `--panel` | `#ffffff` | `#181d1f` | kaart, dialoog |
| `--raised` | `#e6eae8` | `#242b2d` | hover, gekozen |
| `--ink` | `#15191a` | `#e9edec` | tekst, hoofdknop |
| `--ink-2` | `#4a5254` | `#adb6b7` | lopende tekst |
| `--ink-3` | `#5f676a` | `#8f999b` | bijschrift |
| `--live` | `#c92a17` | `#ff7a63` | nu live |

Alle kleuren staan bovenin de CSS als token; geen losse kleurcodes in componenten. Licht en donker volgen `prefers-color-scheme`. `studio.html` heeft dezelfde waarden onder eigen namen, met het systeemlettertype. De felle standaardkleuren in de studio horen bij de TikTok-video, niet bij de interface.

- **Lettertype:** Schibsted Grotesk (SIL Open Font License 1.1), ingesloten in de pagina. Er gaat dus geen verzoek naar Google Fonts.
- **Hoeken:** 8 tot 10 px voor knoppen en velden, 12 tot 16 px voor kaarten en dialogen.
- **Diepte:** lijnen in plaats van schaduwen. Alleen de melding onderaan zweeft.
- **Iconen:** lijniconen uit de SVG-sprite bovenin `app.html`. Geen emoji of leestekens als icoon.

## Beweging

Alleen als reactie op een handeling: knop indrukken, dialoog openen. Maximaal 220 ms, met `--ease`. Geen animaties bij scrollen. `prefers-reduced-motion` zet alles uit.

## Tekst

Nederlands met `je`, zinnen met een gewone hoofdletter, geen kapitalen. Beloof op de landingspagina alleen wat de server kan. Geen verzonnen cijfers, reviews of "meest gekozen".

## Ondergrens

Contrast 4,5:1, zichtbare focus, elk veld een label, knoppen op telefoon minstens 44 px hoog waar het kan, geen horizontale scroll vanaf 390 px.
