#!/usr/bin/env node
// Test een webformulier ZONDER iets te versturen.
// Beveiliging in lagen: (1) alles behalve GET/HEAD wordt altijd geblokkeerd, (2) vlak voor het invullen
// gaat het netwerk volledig op slot (elk verzoek afgebroken), (3) service workers en websockets staan uit.
// Gebruik: node test-formulier.mjs [url] [--formulier "css"] [--mobiel] [--zichtbaar] [--map uitvoermap] [--json bestand] [--zelftest]
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const optie = (n, s) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : s; };
const claudeMap = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

function laadPlaywright() {
  for (const plek of [join(claudeMap, 'clean-setup', 'package.json'), import.meta.url, join(process.cwd(), 'package.json')])
    for (const naam of ['playwright-core', 'playwright']) { try { return createRequire(plek)(naam); } catch { /* volgende */ } }
  console.error('playwright-core niet gevonden. Voer installeren.ps1 opnieuw uit.'); process.exit(2);
}
async function startBrowser(chromium, headless) {
  const fouten = [];
  for (const o of [{ channel: 'chrome' }, { channel: 'msedge' }, {}]) { try { return await chromium.launch({ headless, ...o }); } catch (e) { fouten.push(e.message.split('\n')[0]); } }
  throw new Error(`Geen browser gevonden (Chrome of Edge nodig): ${fouten.join(' | ')}`);
}

// Uitsluitend herkenbare testgegevens; example.com en 000-nummers horen bij niemand.
const TEST = { email: 'test@example.com', tel: '0300000000', number: '1', url: 'https://example.com', date: '2030-01-01', postal: '0000 AA', city: 'Testplaats', naam: 'TEST', tekst: 'TEST - NIET VERWERKEN' };
const METINGEN = /google-analytics|googletagmanager|doubleclick|googleadservices|facebook\.|clarity\.ms|hotjar|posthog|bing\.com|linkedin|tiktok/i;

// De offertepagina van Clean gebruikt een eigen wizard (#cq, 5 stappen) die een verborgen WPForms-formulier invult.
async function wizard(page, { stap, foto, uit, pogingen, rondAf }) {
  uit.soort = 'wizard';
  const w = page.locator('#cq'); const volgende = w.locator('.cq-next');
  const nr = async () => +(await w.locator('.sn').innerText());
  const melding = async () => (await w.locator('.msg.on').innerText({ timeout: 800 }).catch(() => '')).trim();
  const verder = async () => { await volgende.click({ timeout: 8000 }); await page.waitForTimeout(450); };
  const kies = async (k) => { await w.locator(`.opts[data-k="${k}"] .opt`).first().click({ timeout: 8000 }); await page.waitForTimeout(450); };
  const vul = (f, t) => w.locator(`[data-f="${f}"]`).fill(t, { timeout: 5000 });
  const weiger = async (naam, van) => { await verder(); const m = await melding(); stap(naam, await nr() === van && !!m, m); };
  await w.scrollIntoViewIfNeeded(); await foto('1-stap-1');
  const verplicht = ['plaats', 'voornaam', 'achternaam', 'bedrijf', 'email', 'tel'];
  uit.velden = (await w.locator('[data-f]').evaluateAll((e) => e.map((x) => ({ naam: x.dataset.f, type: x.type, label: (x.labels?.[0]?.innerText || x.getAttribute('aria-label') || '').trim() })))).map((v) => ({ ...v, verplicht: verplicht.includes(v.naam) }));
  const los = uit.velden.filter((v) => !v.label); if (los.length) uit.waarschuwingen.push(`Label niet technisch gekoppeld (toegankelijkheid): ${los.map((v) => v.naam).join(', ')}`);
  await weiger('Stap 1 zonder keuze wordt tegengehouden', 1);
  await kies('type'); if (await nr() === 1) await verder(); stap('Stap 1: type pand', await nr() === 2);
  await weiger('Stap 2 zonder keuze wordt tegengehouden', 2);
  await kies('werk'); await verder(); stap('Stap 2: werkzaamheden', await nr() === 3);
  await weiger('Stap 3 zonder keuze wordt tegengehouden', 3);
  await kies('m2'); await kies('freq'); await verder(); stap('Stap 3: omvang en frequentie', await nr() === 4, await melding());
  await vul('postcode', '12'); await weiger('Ongeldige postcode wordt geweigerd', 4);
  await vul('postcode', '1234 AB'); await vul('plaats', 'TEST'); await verder(); stap('Stap 4: locatie', await nr() === 5, await melding());
  await vul('voornaam', 'TEST'); await vul('achternaam', 'NIET VERWERKEN'); await vul('bedrijf', 'TEST'); await vul('tel', '0300000000');
  await vul('email', 'geen-adres'); await weiger('Ongeldig e-mailadres wordt geweigerd', 5);
  await vul('email', 'test@example.com'); await foto('2-stap-5');
  const voor = pogingen.length; await volgende.click({ timeout: 8000 });
  for (let t = 0; t < 15000 && !pogingen.slice(voor).some((p) => p.data?.includes('TEST')); t += 250) await page.waitForTimeout(250);
  await page.waitForTimeout(1500); await foto('3-na-verzenden');
  rondAf(pogingen.slice(voor), { zicht: [await melding()].filter(Boolean) });
  const m = await melding(); stap('Bezoeker krijgt een nette melding als verzenden mislukt', !!m, m);
}

export async function testFormulier(url, { formulier, mobiel = false, headless = true, map } = {}) {
  const { chromium } = laadPlaywright(); const browser = await startBrowser(chromium, headless);
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'nl-NL', viewport: mobiel ? { width: 390, height: 844 } : { width: 1366, height: 900 }, isMobile: mobiel, hasTouch: mobiel });
  let slot = false; const pogingen = []; const gelekt = []; const geblokkeerd = []; const consolefouten = [];
  await context.route('**/*', async (route) => {
    const q = route.request(); const m = q.method();
    if (slot) { pogingen.push({ methode: m, url: q.url().split('?')[0], type: q.resourceType(), data: q.postData() || new URL(q.url()).search }); return route.abort('blockedbyclient'); }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(m) || METINGEN.test(q.url())) { geblokkeerd.push(`${m} ${q.url().split('?')[0]}`); return route.abort('blockedbyclient'); }
    return route.continue();
  });
  await context.routeWebSocket('**/*', (ws) => ws.close());
  const registreer = (r) => { if (slot || !['GET', 'HEAD', 'OPTIONS'].includes(r.request().method())) gelekt.push(`${r.request().method()} ${r.url().split('?')[0]}`); };
  const page = await context.newPage(); page.on('pageerror', (e) => consolefouten.push(e.message.split('\n')[0].slice(0, 200)));
  const uit = { url, mobiel, stappen: [], velden: [], waarschuwingen: [] }; const stap = (naam, ok, detail = '') => uit.stappen.push({ naam, ok, detail });
  const foto = async (n) => { if (map) { mkdirSync(map, { recursive: true }); await page.screenshot({ path: join(map, `${n}${mobiel ? '-mobiel' : ''}.png`) }).catch(() => {}); } };
  const rondAf = (p, m) => {
    const verzend = p.find((x) => x.methode === 'POST' && x.data?.includes('TEST')) ?? p.find((x) => x.data?.includes('TEST')) ?? p.find((x) => x.methode === 'POST');
    if (!verzend) return stap('Ingevuld formulier probeert te verzenden', false, `Geen verzendpoging. Meldingen: ${m.zicht.join(' / ') || 'geen'}${uit.captcha ? ' (captcha aanwezig: kan met opzet blokkeren)' : ''}`);
    const d = String(verzend.data); const paren = d.includes('form-data; name=') ? [...d.matchAll(/name="([^"]+)"\r?\n\r?\n([\s\S]*?)\r?\n--/g)].map((x) => [x[1], x[2]]) : [...new URLSearchParams(d)];
    uit.verzending = { doel: `${verzend.methode} ${verzend.url}`, velden: Object.fromEntries(paren.filter(([k]) => !/nonce|token|cookie|journey/i.test(k)).map(([k, v]) => [k, v.slice(0, 80)])) };
    stap('Ingevuld formulier probeert te verzenden', true, `${uit.verzending.doel} (onderschept, NIET verstuurd)`);
  };
  try {
    const r = await page.goto(url, { waitUntil: 'load', timeout: 60000 }); stap('Pagina laadt', r?.status() === 200, `HTTP ${r?.status()}`);
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    const weiger = page.locator('.cmplz-deny:visible, #CybotCookiebotDialogBodyButtonDecline:visible, button:visible:text-matches("^(weigeren|alles weigeren|alleen functioneel)$", "i")').first();
    if (await weiger.count()) { await weiger.click({ timeout: 4000 }).catch(() => {}); uit.waarschuwingen.push('Cookiemelding geweigerd voor de test'); }
    if (!formulier && await page.locator('#cq .cq-next').count()) { slot = true; context.on('response', registreer); await wizard(page, { stap, foto, uit, pogingen, rondAf }); stap('Er is niets verstuurd', gelekt.length === 0, gelekt.join(', ')); uit.consolefouten = [...new Set(consolefouten)]; return uit; }
    const kandidaten = formulier ? page.locator(formulier) : page.locator('form:has(input[type="email"]), form:has(textarea)'); let f = null;
    for (let i = 0; i < await kandidaten.count(); i++) if (await kandidaten.nth(i).isVisible()) { f = kandidaten.nth(i); break; }
    stap('Formulier zichtbaar', !!f, formulier || 'automatisch gevonden'); if (!f) return uit;
    await f.scrollIntoViewIfNeeded(); await foto('1-leeg');
    uit.captcha = await page.evaluate(() => [...document.querySelectorAll('iframe[src*="recaptcha"],iframe[src*="turnstile"],iframe[src*="hcaptcha"],.g-recaptcha,.cf-turnstile,.h-captcha')].length > 0);
    // Vanaf hier kan er niets meer naar buiten.
    slot = true; context.on('response', registreer);
    const velden = f.locator('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="file"]), textarea, select');
    const info = await velden.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); const groep = e.closest('fieldset, .wpforms-field, .elementor-field-group'); const label = (e.labels?.[0]?.innerText || e.getAttribute('aria-label') || groep?.querySelector('legend, label')?.innerText || e.placeholder || '').trim(); const verborgen = r.width < 2 || r.height < 2 || s.visibility === 'hidden' || s.display === 'none' || r.left < -500; return { naam: e.name || e.id, type: e.tagName === 'INPUT' ? e.type : e.tagName.toLowerCase(), verplicht: e.required || e.getAttribute('aria-required') === 'true', label: label.replace(/\s+/g, ' ').slice(0, 80), verborgen }; }));
    uit.velden = info; const zonderLabel = info.filter((v) => !v.label && !v.verborgen); stap('Alle zichtbare velden hebben een label', zonderLabel.length === 0, zonderLabel.map((v) => v.naam).join(', '));
    const knop = f.locator('button[type="submit"], input[type="submit"], button:not([type])').last(); stap('Verzendknop zichtbaar en actief', await knop.isVisible() && await knop.isEnabled(), (await knop.innerText().catch(() => '')).trim());
    const foutmeldingen = () => f.evaluate((el) => { const zicht = [...el.querySelectorAll('.wpforms-error, .error, [role="alert"], .elementor-message-danger, .wpcf7-not-valid-tip')].filter((e) => e.offsetParent && e.tagName !== 'INPUT' && e.tagName !== 'TEXTAREA' && e.innerText.trim()).map((e) => e.innerText.trim()); const nat = [...el.querySelectorAll('input,textarea,select')].filter((e) => !e.validity.valid).length; return { zicht: [...new Set(zicht)], nat }; });
    const telt = (p) => p.methode !== 'GET' || p.data?.includes('TEST') || p.type === 'document';
    const klik = async (wacht = 2500) => { const voor = pogingen.length; await knop.click({ timeout: 8000 }); for (let t = 0; t < wacht; t += 250) { await page.waitForTimeout(250); if (pogingen.slice(voor).some(telt)) { await page.waitForTimeout(1000); break; } } return pogingen.slice(voor).filter(telt); };
    const verplicht = info.filter((v) => v.verplicht && !v.verborgen);
    if (verplicht.length) { const p = await klik(); const m = await foutmeldingen(); stap('Leeg formulier wordt tegengehouden', !p.some((x) => x.methode === 'POST') && (m.zicht.length > 0 || m.nat > 0), `${m.zicht.length} zichtbare meldingen`); await foto('2-foutmeldingen'); }
    else uit.waarschuwingen.push('Geen verplichte velden gevonden; lege verzending niet getest');
    const gekozen = new Set();
    for (let i = 0; i < info.length; i++) {
      const v = info[i], el = velden.nth(i); if (v.verborgen && !['checkbox', 'radio'].includes(v.type)) continue; const sleutel = `${v.naam} ${v.label}`.toLowerCase();
      try {
        if (v.type === 'checkbox' || v.type === 'radio') { if (!gekozen.has(v.naam)) { gekozen.add(v.naam); await el.check({ timeout: 3000, force: true }); } }
        else if (v.type === 'select') await el.selectOption({ index: await el.locator('option').count() > 1 ? 1 : 0 });
        else { const w = v.type === 'email' ? 'geen-geldig-adres' : /postal|postcode/.test(sleutel) ? TEST.postal : /city|plaats/.test(sleutel) ? TEST.city : v.type === 'tel' ? TEST.tel : v.type === 'textarea' ? TEST.tekst : TEST[v.type] ?? TEST.naam; await el.fill(w, { timeout: 3000 }); }
      } catch (e) { uit.waarschuwingen.push(`Veld niet invulbaar: ${v.label || v.naam} (${e.message.split('\n')[0].slice(0, 80)})`); }
    }
    const mail = info.findIndex((v) => v.type === 'email' && !v.verborgen);
    if (mail >= 0) { const p = await klik(); const m = await foutmeldingen(); stap('Ongeldig e-mailadres wordt geweigerd', !p.some((x) => x.methode === 'POST') && (m.zicht.length > 0 || m.nat > 0), m.zicht.slice(0, 2).join(' / ')); await velden.nth(mail).fill(TEST.email); await velden.nth(mail).blur(); await page.waitForTimeout(800); }
    await foto('3-ingevuld'); const p = await klik(15000); await foto('4-na-verzenden'); rondAf(p, p.length ? { zicht: [] } : await foutmeldingen());
    stap('Er is niets verstuurd', gelekt.length === 0, gelekt.join(', '));
    uit.consolefouten = [...new Set(consolefouten)]; uit.geblokkeerdBijLaden = [...new Set(geblokkeerd)]; return uit;
  } catch (e) { stap('Test afgebroken', false, e.message.split('\n')[0]); stap('Er is niets verstuurd', gelekt.length === 0, gelekt.join(', ')); return uit; }
  finally { uit.gelekt = gelekt; uit.pogingen = pogingen.map((p) => `${p.methode} ${p.type} ${p.url}`); await browser.close(); }
}

export const toon = (u) => [`# Formuliertest ${u.mobiel ? '(mobiel) ' : ''}${u.url}`, '', ...u.stappen.map((s) => `- ${s.ok ? 'OK  ' : 'FOUT'} ${s.naam}${s.detail ? ` - ${s.detail}` : ''}`), '', `Velden: ${u.velden.length}, waarvan verplicht: ${u.velden.filter((v) => v.verplicht).map((v) => v.label || v.naam).join(', ') || 'geen'}`, u.captcha ? 'Captcha: aanwezig (niet getest)' : 'Captcha: niet gezien', ...(u.verzending ? ['', 'Onderschept (niet verstuurd):', ...Object.entries(u.verzending.velden).filter(([, v]) => v).slice(0, 30).map(([k, v]) => `  ${k} = ${v.replace(/\s+/g, ' ')}`), ''] : []), ...u.waarschuwingen.map((w) => `Let op: ${w}`), ...(u.consolefouten ?? []).map((c) => `JavaScript-fout: ${c}`), '', 'Niet getest: aankomst van de e-mail en verwerking op de server. Dat kan alleen met een echte, vooraf goedgekeurde testaanvraag.'].join('\n');

async function zelftest() {
  let ontvangen = 0; const s = createServer((q, w) => { if (q.method !== 'GET' || q.url.includes('TEST')) { ontvangen++; return w.end('au'); } w.writeHead(200, { 'content-type': 'text/html' });
    const js = q.url === '/ajax' ? `document.forms[0].addEventListener('submit',e=>{e.preventDefault();navigator.sendBeacon('/beacon','TEST');fetch('/ajax-post',{method:'POST',body:new FormData(e.target),keepalive:true});new Image().src='/pixel?TEST';})` : '';
    w.end(`<form method="${q.url === '/get' ? 'get' : 'post'}" action="/verzend"><label>Naam<input name="naam" required></label><label>E-mail<input type="email" name="mail" required></label><label>Bericht<textarea name="b"></textarea></label><button type="submit">Verstuur</button></form><script>${js}</script>`); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); let ok = true;
  for (const pad of ['/post', '/ajax', '/get']) { const u = await testFormulier(`http://127.0.0.1:${s.address().port}${pad}`); const goed = u.stappen.every((x) => x.ok) && !!u.verzending && ontvangen === 0; ok &&= goed; console.log(`${goed ? 'OK  ' : 'FOUT'} ${pad}: onderschept ${u.verzending?.doel ?? 'niets'}, door server ontvangen: ${ontvangen}`); if (!goed) console.log(toon(u)); }
  s.closeAllConnections?.(); s.close(); console.log(ok ? 'ZELFTEST OK' : 'ZELFTEST MISLUKT'); process.exitCode = ok ? 0 : 1;
}

if (args.includes('--zelftest')) await zelftest();
else {
  const url = args.find((a) => /^https?:\/\//.test(a)) ?? 'https://cleanschoonmaakbedrijf.nl/schoonmaakbedrijf-offerte/';
  const u = await testFormulier(url, { formulier: optie('--formulier'), mobiel: args.includes('--mobiel'), headless: !args.includes('--zichtbaar'), map: optie('--map') });
  if (optie('--json')) writeFileSync(optie('--json'), JSON.stringify(u, null, 2)); console.log(toon(u)); process.exitCode = u.stappen.every((s) => s.ok) ? 0 : 1;
}
