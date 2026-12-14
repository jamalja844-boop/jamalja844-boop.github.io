"""Automatische UI-test van het draaiende Clean Sales-programma (fictieve gegevens).

    python ui_test.py <bestand-met-dashboard-url> <map-voor-screenshots> [--channel msedge]

Klikt het Nederlandse dashboard door zoals een gebruiker en controleert via de
API dat elke wijziging echt in Sellbird is opgeslagen. Eindigt met code 1 bij een fout.
"""
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

from playwright.sync_api import sync_playwright

url = Path(sys.argv[1]).read_text(encoding="utf-8").strip()
shots = Path(sys.argv[2])
shots.mkdir(parents=True, exist_ok=True)
channel = sys.argv[sys.argv.index("--channel") + 1] if "--channel" in sys.argv else None
base, token = url.split("/#token=")[0].split("#token=")[0].rstrip("/"), url.split("#token=", 1)[1]

results, errors = [], []


def check(name, good, detail=""):
    results.append(good)
    print(f"[{'OK' if good else 'FOUT'}] {name}" + (f"  ({detail})" if detail else ""), flush=True)


def api(path):
    req = urllib.request.Request(base + path, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def items(data, key):
    return data if isinstance(data, list) else data.get(key) or data.get("items") or []


with sync_playwright() as pw:
    exe = sys.argv[sys.argv.index("--exe") + 1] if "--exe" in sys.argv else None
    browser = pw.chromium.launch(channel=channel, executable_path=exe)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    p = ctx.new_page()
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda m: m.type == "error" and errors.append(f"{m.text} @ {m.location.get('url', '').split('#')[0]}"))
    p.on("dialog", lambda d: d.accept())
    p.on("response", lambda r: r.status >= 400 and errors.append(f"HTTP {r.status} {r.request.method} {r.url.split('#')[0]} [{p.url.split('#')[0]}]"))

    # 1. Openen
    p.goto(url)
    p.wait_for_selector("#banner", timeout=20000)
    p.wait_for_timeout(2500)
    check("dashboard geopend", "Clean" in p.title(), p.title())
    check("toegangssleutel uit adresbalk verwijderd", "token=" not in p.url)
    banner = " ".join(p.text_content("#banner").split())
    check("live-koppeling met Sellbird actief", len(banner) > 0, banner[:90])
    p.screenshot(path=str(shots / "1-overzicht.png"))

    # 2. Leads
    p.click('aside [data-v="leads"]')
    p.wait_for_timeout(800)
    n_rows = p.locator("tbody tr").count()
    check("leadslijst gevuld met fictieve bedrijven", n_rows >= 20, f"{n_rows} rijen")
    p.fill("#fq", "tandarts")
    p.wait_for_timeout(500)
    n_t = p.locator("tbody tr").count()
    check("zoeken/filteren werkt", 0 < n_t < n_rows, f"'tandarts' -> {n_t}")
    p.fill("#fq", "")
    p.wait_for_timeout(300)
    p.screenshot(path=str(shots / "2-leads.png"))

    # 3. Outbox: goedkeuren
    p.click('aside [data-v="outbox"]')
    p.wait_for_timeout(800)
    before = p.locator("[data-approve]").count()
    pend_before = len(items(api("/api/outbox"), "pending"))
    p.click(".outbox-item [data-approve]:not([disabled])")
    p.wait_for_timeout(2000)
    after = p.locator("[data-approve]").count()
    pend_after = len(items(api("/api/outbox"), "pending"))
    check("concept goedkeuren (scherm)", after == before - 1, f"{before} -> {after}")
    check("goedkeuring opgeslagen in Sellbird", pend_after == pend_before - 1, f"{pend_before} -> {pend_after}")

    # 4. Concept bewerken
    p.click(".outbox-item [data-open]")
    p.wait_for_timeout(500)
    p.fill("#dSubj", "Vraag over de schoonmaak van uw pand")
    p.fill("#dVal", "950")
    p.click("#dSave")
    p.wait_for_timeout(2000)
    subjects = json.dumps(api("/api/outbox"), ensure_ascii=False)
    check("onderwerp aanpassen opgeslagen", "Vraag over de schoonmaak van uw pand" in subjects)
    p.screenshot(path=str(shots / "3-outbox.png"))

    # 5. Fase wijzigen
    p.click('aside [data-v="leads"]')
    p.wait_for_timeout(500)
    p.locator("tbody tr").first.click()
    p.wait_for_timeout(400)
    p.select_option("#dFase", "offerte_verstuurd")
    p.click("#dSave")
    p.wait_for_timeout(2000)
    p.click('aside [data-v="pipeline"]')
    p.wait_for_timeout(800)
    n_k = p.locator('[data-drop="offerte_verstuurd"] .kcard').count()
    check("fase 'offerte verstuurd' zichtbaar in offertebord", n_k >= 1, f"{n_k} kaart(en)")
    stages = json.dumps(api("/api/prospects"))
    check("fase opgeslagen in Sellbird", '"proposal"' in stages)
    p.screenshot(path=str(shots / "4-offertes.png"))

    # 6. Export naar Excel en CSV
    p.click('aside [data-v="leads"]')
    p.wait_for_timeout(500)
    with p.expect_download() as dl:
        p.click('[data-export="xlsx"]')
    data = Path(dl.value.path()).read_bytes()
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            ok = "xl/worksheets/sheet1.xml" in z.namelist() and b"<row" in z.read("xl/worksheets/sheet1.xml")
    except zipfile.BadZipFile:
        ok = False
    check("Excel-export (.xlsx) geldig", ok, dl.value.suggested_filename)
    with p.expect_download() as dl:
        p.click('[data-export="csv"]')
    csv = Path(dl.value.path()).read_text(encoding="utf-8-sig")
    check("CSV-export geldig", csv.count("\n") >= 20 and ";" in csv.splitlines()[0], dl.value.suggested_filename)

    # 7. Statistieken en instellingen
    for view in ("stats", "instellingen"):
        loc = p.locator(f'aside [data-v="{view}"]')
        if loc.count():
            loc.click()
            p.wait_for_timeout(1800)
            p.screenshot(path=str(shots / f"5-{view}.png"), full_page=True)
    body = p.text_content("#views") or ""
    check("instellingen tonen installatiecontrole", "Claude" in body)

    # 8. Geavanceerd (Sellbird zelf)
    adv = p.locator('[data-live="advanced"]')
    if adv.count():
        adv.click()
        p.wait_for_timeout(2500)
        check("geavanceerde Sellbird-weergave opent", "Sellbird" in p.title(), p.title())

    check("geen JavaScript-fouten", not errors, "; ".join(errors)[:300])
    browser.close()

# Veiligheid: niets verzonden
status = api("/api/sending-mode")
print("verzendstatus:", json.dumps(status)[:200])
print("UI-TEST GESLAAGD" if all(results) else "UI-TEST MISLUKT")
sys.exit(0 if all(results) else 1)
