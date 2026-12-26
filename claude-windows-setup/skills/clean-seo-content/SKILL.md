---
name: clean-seo-content
description: "Bereid SEO-teksten voor Clean Schoonmaakbedrijf voor: dienstpaginas, plaatspaginas, blogartikelen en veelgestelde vragen, inclusief titel, meta description, structuur en interne links. Gebruik bij: schrijf een pagina over, maak een blog, maak een contentplanning voor mijn schoonmaakbedrijf."
---

# SEO-content voor Clean

Lees eerst de feiten en vaste regels in `${CLAUDE_SKILL_DIR}/../clean-website-controle/references/bedrijf-en-website.md`.

## Voor het schrijven
1. Controleer in de sitemap of er al een pagina over dit onderwerp is. Zo ja: verbeter die, maak geen tweede.
2. Bepaal zoekopdracht, intentie, doelgroep (bedrijf, VvE of particulier) en gewenste actie.
3. Bekijk met `perplexity_search` of `firecrawl_search` wat nu goed scoort en welke vragen terugkomen.
4. Vraag de gebruiker om wat alleen Clean weet: werkwijze, voorbeeldproject, foto's, veelgestelde klantvragen. Markeer ontbrekende feiten met `[INVULLEN: ...]`.

## Schrijfstijl
- Nederlands, zakelijk en vriendelijk, korte zinnen, u-vorm.
- Begin met het antwoord. Concreet: wat doen we, hoe vaak, hoe lang, waarmee.
- Een plaatspagina bevat minstens drie dingen die alleen voor die plaats gelden.
- Geen loze woorden, geen herhaling van het zoekwoord en geen verzonnen cijfers.

## Oplevering
```text
URL:               /voorstel/
Title:             maximaal ongeveer 60 tekens
Meta description:  maximaal ongeveer 155 tekens, met actie
H1:
Inhoud:            H2/H3, tekst, lijst of tabel waar nuttig
FAQ:               3 tot 5 echte vragen
Interne links:     3 tot 5, met ankertekst
Actie:             link naar /schoonmaakbedrijf-offerte/ en telefoon 030-2378037
Beeld:             voorstel en alt-tekst
Nog aan te leveren: lijst met [INVULLEN]
```

## Controle
Klopt elke bewering? Is het Nederlands foutloos? Bestaan alle interne links? Is er overlap met een bestaande pagina?

## Grenzen
Lever een concept. Publiceer pas na akkoord en dan eerst als concept in WordPress.

## Voorbeelden
- "Schrijf een pagina over trapportaal schoonmaken voor VvE's in Zeist."
- "Maak een contentplanning voor de komende drie maanden."
