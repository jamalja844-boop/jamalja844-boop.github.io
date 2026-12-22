"""AI Marketingmedewerker: socialmediaberichten, SEO-teksten, concurrentieanalyse, contentplanning.
Alle berichten krijgen het officiële Clean-logo; publiceren gaat altijd via het Goedkeuringscentrum."""
import re
from datetime import date, timedelta

import httpx
from sqlalchemy.orm import Session

from .. import llm
from ..models import Competitor, ContentPost

THEMES = [
    ("Achter de schermen", "Maak kennis met ons team: vaste schoonmakers die uw pand kennen. Zo weet u altijd wie er "
                           "binnenkomt en blijft de kwaliteit constant."),
    ("Tip van de schoonmaker", "Tip: maak deurklinken en lichtschakelaars dagelijks schoon. Juist die contactpunten "
                               "verspreiden de meeste bacteriën op kantoor."),
    ("Kwaliteit", "Na iedere schoonmaakronde controleren wij digitaal met checklists en foto's. Zo blijft de kwaliteit "
                  "aantoonbaar hoog."),
    ("Duurzaamheid", "Wij werken met microvezel en milieuvriendelijke middelen. Schoon én beter voor het milieu."),
    ("Zakelijke schoonmaak", "Kantoor, school of praktijk in de regio Utrecht? Clean verzorgt het schoonmaakonderhoud "
                             "op vaste tijden, met een vaste contactpersoon."),
    ("Seizoen", "De seizoenswissel is hét moment voor een dieptereiniging: tapijt, ramen en ventilatieroosters weer fris."),
    ("Klantverhaal", "Wat onze klanten waarderen: betrouwbaarheid, korte lijnen en snelle opvolging van wensen."),
    ("Vacature", "Wij zoeken enthousiaste schoonmakers in Zeist en omgeving. Vaste uren, fijne collega's. Reageer via onze website."),
]
HASHTAGS = ["#schoonmaak", "#schoonmaakbedrijf", "#zeist", "#utrecht", "#kantoorschoonmaak", "#cleanschoonmaakbedrijf"]


def social_post(db: Session, platform: str, theme_idx: int, when: date | None = None) -> ContentPost:
    title, text = THEMES[theme_idx % len(THEMES)]
    if platform == "instagram":
        body = f"✨ {title} ✨\n\n{text}\n\n📍 Zeist · regio Utrecht\n🔗 Link in bio"
    elif platform == "linkedin":
        body = f"{title}\n\n{text}\n\nMeer weten? www.cleanschoonmaakbedrijf.nl"
    else:
        body = f"{title}\n\n{text}\n\n👉 www.cleanschoonmaakbedrijf.nl"
    ai = llm.try_complete(db, "marketing", "Herschrijf dit socialmediabericht voor een schoonmaakbedrijf in Zeist: "
                          "positief, eerlijk, geen overdreven claims, Nederlands, max 120 woorden.",
                          f"Platform: {platform}\n{body}", purpose="socialmedia")
    p = ContentPost(platform=platform, title=title, body=ai or body, hashtags=HASHTAGS[:5], image="logo",
                    scheduled_for=when)
    db.add(p)
    db.commit()
    return p


def monthly_plan(db: Session, year: int, month: int) -> list[ContentPost]:
    d = date(year, month, 1)
    posts = []
    i = 0
    while d.month == month:
        if d.weekday() in (1, 4):  # dinsdag en vrijdag
            platform = ["facebook", "instagram", "linkedin"][i % 3]
            posts.append(social_post(db, platform, i, d))
            i += 1
        d += timedelta(days=1)
    return posts


def seo_text(db: Session, city: str, service: str = "kantoorschoonmaak") -> ContentPost:
    kw = [f"{service} {city}", f"schoonmaakbedrijf {city}", "zakelijke schoonmaak", "schoonmaakonderhoud"]
    body = (f"# {service.capitalize()} in {city}\n\n"
            f"Op zoek naar een betrouwbaar schoonmaakbedrijf in {city}? Clean Schoonmaakbedrijf uit Zeist verzorgt "
            f"{service} voor kantoren, scholen en praktijken in {city} en omgeving. U krijgt een vaste schoonmaker, "
            "een vaste contactpersoon en een werkprogramma dat precies past bij uw pand.\n\n"
            "## Waarom kiezen voor Clean?\n"
            "- Vaste, gescreende schoonmakers\n- Digitale kwaliteitscontroles met checklists\n"
            "- Flexibel: dagelijks, wekelijks of op maat\n- Snel schakelen bij spoed of extra werk\n\n"
            f"## Offerte voor {service} in {city}\n"
            "Vraag vrijblijvend een offerte aan. Wij komen langs voor een rondgang en maken een voorstel op maat.\n\n"
            f"Meta-description: {service.capitalize()} in {city} door Clean Schoonmaakbedrijf. Vaste schoonmakers, "
            "digitale kwaliteitscontrole. Vraag vrijblijvend een offerte aan.")
    ai = llm.try_complete(db, "marketing", "Verbeter deze SEO-tekst voor een lokale dienstpagina. Behoud koppen en "
                          "zoekwoorden, schrijf natuurlijk Nederlands, geen keyword stuffing. Geef markdown terug.",
                          body, purpose="seo-tekst", max_tokens=1500)
    p = ContentPost(platform="website", title=f"{service.capitalize()} {city}", body=ai or body, keywords=kw, image="logo")
    db.add(p)
    db.commit()
    return p


def analyse_competitor(db: Session, comp: Competitor) -> dict:
    result = {"naam": comp.name, "website": comp.website}
    if comp.website:
        try:
            r = httpx.get(comp.website if comp.website.startswith("http") else "https://" + comp.website,
                          timeout=15, follow_redirects=True, headers={"User-Agent": "CleanAIOffice/1.0"})
            html = r.text
            title = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
            desc = re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)', html, re.I)
            h1 = re.findall(r"<h1[^>]*>(.*?)</h1>", html, re.I | re.S)
            low = html.lower()
            result.update({"bereikbaar": True, "http_status": r.status_code,
                           "titel": re.sub(r"\s+", " ", title.group(1)).strip() if title else None,
                           "meta_description": desc.group(1) if desc else None,
                           "h1": [re.sub(r"<[^>]+>|\s+", " ", h).strip() for h in h1[:3]],
                           "diensten_genoemd": [w for w in ["kantoor", "glasbewassing", "school", "zorg", "bouw",
                                                            "particulier", "vloer", "tapijt"] if w in low],
                           "heeft_offerteformulier": "offerte" in low})
        except Exception as e:
            result.update({"bereikbaar": False, "fout": str(e)[:200]})
    comp.last_analysis = result
    db.commit()
    return result
