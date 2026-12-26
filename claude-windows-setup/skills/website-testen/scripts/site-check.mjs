#!/usr/bin/env node
// Alleen-lezen websitecontrole: status, SEO-basis, afbeeldingen, structured data en interne links.
// Gebruik: node site-check.mjs https://voorbeeld.nl [--max 40] [--json rapport.json] [--geen-links] [--zelftest]
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

const args = process.argv.slice(2);
const optie = (naam, standaard) => { const i = args.indexOf(naam); return i >= 0 && args[i + 1] ? args[i + 1] : standaard; };
const UA = 'Mozilla/5.0 (compatible; site-check; alleen-lezen)';
const groepeer = (lijst, fn) => lijst.reduce((m, x) => { const k = fn(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); return m; }, new Map());
const slaap = (ms) => new Promise((r) => setTimeout(r, ms));

const decode = (s = '') => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)].slice(1).map((m) => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4] ?? '')]));

async function haal(url, { method = 'GET', pogingen = 2 } = {}) {
  for (let i = 1; ; i++) {
    const start = performance.now();
    try {
      const r = await fetch(url, { method, headers: { 'user-agent': UA, accept: 'text/html,application/xml,*/*' }, signal: AbortSignal.timeout(30000) });
      const ttfb = Math.round(performance.now() - start);
      const body = method === 'GET' ? await r.text() : '';
      return { status: r.status, eind: r.url, ttfb, body, headers: r.headers };
    } catch (e) {
      if (i >= pogingen) return { status: 0, eind: url, ttfb: 0, body: '', fout: e.cause?.code || e.name, headers: new Headers() };
      await slaap(800 * i);
    }
  }
}

async function parallel(items, n, fn) {
  const uit = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; uit[k] = await fn(items[k]); await slaap(120); } }));
  return uit;
}

async function sitemapUrls(basis, robots) {
  const kandidaten = [...robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  kandidaten.push(new URL('/sitemap_index.xml', basis).href, new URL('/sitemap.xml', basis).href);
  const gezien = new Set(), paginas = new Set(); let gevonden = null; const kaarten = [];
  const lees = async (u, diepte) => {
    if (gezien.has(u) || diepte > 2 || gezien.size > 40) return; gezien.add(u);
    const r = await haal(u); if (r.status !== 200 || !/<(urlset|sitemapindex)/i.test(r.body)) return;
    gevonden ??= u; const locs = [...r.body.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)/gi)].map((m) => decode(m[1]));
    if (/<sitemapindex/i.test(r.body)) for (const l of locs) await lees(l, diepte + 1);
    else { kaarten.push({ url: u, aantal: locs.length }); locs.forEach((l) => paginas.add(l)); }
  };
  for (const k of [...new Set(kandidaten)]) { await lees(k, 0); if (gevonden) break; }
  return { gevonden, kaarten, paginas: [...paginas] };
}

function analyseer(url, r) {
  const h = r.body.replace(/<!--[\s\S]*?-->/g, ''); const zonderScript = h.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ');
  const metas = [...h.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0])); const meta = (n) => metas.find((m) => (m.name || m.property || '').toLowerCase() === n)?.content ?? '';
  const titel = decode(h.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]); const links = [...h.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const canonical = links.find((l) => l.rel === 'canonical')?.href ?? ''; const h1 = [...zonderScript.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, ' ')));
  const imgs = [...zonderScript.matchAll(/<img\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const ld = [...h.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => { try { JSON.parse(m[1]); return true; } catch { return false; } });
  const tekst = decode(zonderScript.replace(/<[^>]+>/g, ' ')); const robots = `${meta('robots')} ${r.headers.get('x-robots-tag') ?? ''}`.toLowerCase();
  const intern = [...zonderScript.matchAll(/<a\b[^>]*>/gi)].map((m) => attrs(m[0]).href).filter(Boolean).map((x) => { try { const u = new URL(x, r.eind); u.hash = ''; return u; } catch { return null; } })
    .filter((u) => u && /^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, '') === new URL(r.eind).hostname.replace(/^www\./, '') && !/add-to-cart|wp-admin|logout|\/feed\/?$/.test(u.href)).map((u) => u.href);
  const p = { url, status: r.status, eind: r.eind, ttfb: r.ttfb, kb: Math.round(r.body.length / 1024), titel, omschrijving: meta('description'), canonical, h1, noindex: /noindex/.test(robots), zonderAlt: imgs.filter((i) => !('alt' in i)).length, afbeeldingen: imgs.length, ldOk: ld.filter(Boolean).length, ldFout: ld.filter((x) => !x).length, woorden: tekst.split(' ').length, intern: [...new Set(intern)], problemen: [] };
  const meld = (ernst, t) => p.problemen.push({ ernst, tekst: t });
  if (r.status !== 200) { meld('hoog', r.status ? `Geeft HTTP ${r.status}` : `Niet bereikbaar (${r.fout})`); return p; }
  if (p.noindex) meld('hoog', 'Staat in de sitemap maar heeft noindex');
  if (/\b(lorem|borem) ipsum|excepteur sint occaecat|consectetur adipiscing/i.test(tekst)) meld('hoog', 'Bevat demo-/neptekst (lorem ipsum)');
  if (!titel) meld('hoog', 'Geen title'); else if (titel.length > 65) meld('laag', `Title is lang (${titel.length} tekens)`); else if (titel.length < 25) meld('laag', `Title is kort (${titel.length} tekens)`);
  if (!p.omschrijving) meld('middel', 'Geen meta description'); else if (p.omschrijving.length > 165) meld('laag', `Meta description is lang (${p.omschrijving.length} tekens)`);
  if (h1.length === 0) meld('middel', 'Geen H1'); else if (h1.length > 1) meld('laag', `${h1.length} H1-koppen`);
  if (!canonical) meld('middel', 'Geen canonical'); else if (canonical.replace(/\/$/, '') !== r.eind.replace(/\/$/, '')) meld('middel', `Canonical wijst naar ${canonical}`);
  if (p.zonderAlt) meld('middel', `${p.zonderAlt} van ${p.afbeeldingen} afbeeldingen zonder alt-attribuut`);
  if (p.ldFout) meld('middel', `${p.ldFout} ongeldig structured-data-blok`);
  if (/(?:src|srcset)\s*=\s*["']http:\/\//i.test(zonderScript)) meld('middel', 'Laadt onderdelen via onveilig http');
  return p;
}

export async function controleer(start, { max = 40, links = true } = {}) {
  const home = await haal(start); if (home.status !== 200) throw new Error(`Startpagina geeft ${home.status || home.fout}`);
  const basis = new URL(home.eind).origin; const robots = await haal(new URL('/robots.txt', basis).href); const site = [];
  const kaart = await sitemapUrls(basis, robots.status === 200 ? robots.body : '');
  if (robots.status !== 200) site.push({ ernst: 'middel', tekst: `robots.txt geeft HTTP ${robots.status}` });
  if (/^\s*disallow:\s*\/\s*$/im.test(robots.body)) site.push({ ernst: 'hoog', tekst: 'robots.txt bevat "Disallow: /" voor minstens een zoekrobot; controleer voor welke' });
  if (!kaart.gevonden) site.push({ ernst: 'hoog', tekst: 'Geen geldige XML-sitemap gevonden' });
  for (const k of ['strict-transport-security', 'x-content-type-options']) if (!home.headers.get(k)) site.push({ ernst: 'laag', tekst: `Beveiligingsheader ontbreekt: ${k}` });
  const alle = kaart.paginas.length ? kaart.paginas : [home.eind, ...analyseer(home.eind, home).intern]; const lijst = [...new Map([home.eind, ...alle].map((u) => [u.replace(/\/$/, ''), u])).values()].slice(0, max);
  const paginas = await parallel(lijst, 3, async (u) => analyseer(u, await haal(u)));
  for (const veld of ['titel', 'omschrijving']) { const g = groepeer(paginas.filter((p) => p.status === 200 && p[veld]), (p) => p[veld]); for (const [w, ps] of g) if (ps.length > 1) site.push({ ernst: 'middel', tekst: `Dubbele ${veld} op ${ps.length} pagina's: "${w.slice(0, 80)}" (${ps.map((p) => new URL(p.url).pathname).join(', ')})` }); }
  const tijden = paginas.filter((p) => p.status === 200).map((p) => p.ttfb).sort((a, b) => a - b); const mediaan = tijden[Math.floor(tijden.length / 2)] ?? 0;
  if (mediaan > 1000) site.push({ ernst: 'middel', tekst: `Trage serverreactie: mediaan ${mediaan} ms over ${tijden.length} pagina's (gemeten vanaf deze computer; bevestig met PageSpeed Insights)` });
  let gecontroleerd = 0; const kapot = [];
  if (links) {
    const bron = new Map(); for (const p of paginas) for (const l of p.intern) if (!bron.has(l)) bron.set(l, p.url);
    const bekend = new Set(paginas.flatMap((p) => [p.url, p.eind])); const doel = [...bron.keys()].filter((l) => !bekend.has(l)).slice(0, 250); gecontroleerd = doel.length;
    await parallel(doel, 4, async (l) => { let r = await haal(l, { method: 'HEAD' }); if (r.status === 405 || r.status === 403 || r.status === 501 || r.status === 0) r = await haal(l); if (r.status === 0 || r.status >= 400) kapot.push({ link: l, status: r.status || r.fout, op: bron.get(l) }); });
  }
  return { start, basis, sitemap: kaart.gevonden, kaarten: kaart.kaarten, inSitemap: kaart.paginas.length, mediaanMs: mediaan, site, paginas: paginas.map(({ intern, ...p }) => p), links: { gecontroleerd, kapot } };
}

export function rapport(r) {
  const orde = { hoog: 0, middel: 1, laag: 2 }; const alles = [...r.site.map((s) => ({ ...s, pad: '(hele site)' })), ...r.paginas.flatMap((p) => p.problemen.map((x) => ({ ...x, pad: new URL(p.url).pathname })))].sort((a, b) => orde[a.ernst] - orde[b.ernst]);
  const groepen = groepeer(alles, (a) => `${a.ernst}|${a.tekst}`); const tel = (e) => alles.filter((a) => a.ernst === e).length;
  const o = [`# Websitecontrole ${r.basis}`, '', `- Gecontroleerd: ${r.paginas.length} van ${r.inSitemap || r.paginas.length} pagina's (sitemap: ${r.sitemap ?? 'niet gevonden'})`, `- Punten: ${tel('hoog')} hoog, ${tel('middel')} middel, ${tel('laag')} laag`, `- Interne links gecontroleerd: ${r.links.gecontroleerd}, kapot: ${r.links.kapot.length}`, '', '| Ernst | Punt | Waar |', '|---|---|---|'];
  for (const [k, v] of groepen) { const [e, ...t] = k.split('|'); o.push(`| ${e} | ${t.join('|').replaceAll('|', '\\|')} | ${v.slice(0, 6).map((x) => x.pad).join(', ')}${v.length > 6 ? ` en ${v.length - 6} meer` : ''} |`); }
  for (const k of r.links.kapot) o.push(`| hoog | Kapotte link (${k.status}): ${k.link} | ${new URL(k.op).pathname} |`);
  return o.join('\n');
}

async function zelftest() {
  const s = createServer((q, w) => { const b = `http://127.0.0.1:${s.address().port}`; const html = (x) => { w.writeHead(200, { 'content-type': 'text/html' }); w.end(x); };
    if (q.url === '/robots.txt') return w.end(`User-agent: *\nSitemap: ${b}/map.xml`);
    if (q.url === '/map.xml') return w.end(`<urlset><url><loc>${b}/</loc></url><url><loc>${b}/fout</loc></url></urlset>`);
    if (q.url === '/') return html(`<html><head><title>Goede pagina met nette title</title><meta name="description" content="Prima"><link rel="canonical" href="${b}/"></head><body><h1>Kop</h1><img src="a.png" alt=""><a href="/weg">weg</a></body></html>`);
    if (q.url === '/fout') return html('<html><head></head><body><p>Lorem ipsum dolor</p><img src="b.png"></body></html>');
    w.writeHead(404); w.end(); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); const r = await controleer(`http://127.0.0.1:${s.address().port}/`, {}); s.close();
  const [goed, fout] = r.paginas; const t = fout.problemen.map((p) => p.tekst).join(';');
  const ok = goed.problemen.length === 0 && ['Geen title', 'neptekst', 'Geen H1', 'Geen canonical', '1 van 1'].every((x) => t.includes(x)) && r.links.kapot.length === 1;
  console.log(ok ? 'ZELFTEST OK' : `ZELFTEST MISLUKT ${JSON.stringify(r, null, 1)}`); process.exitCode = ok ? 0 : 1;
}

if (args.includes('--zelftest')) await zelftest();
else {
  const start = args.find((a) => /^https?:\/\//.test(a)); if (!start) { console.error('Gebruik: node site-check.mjs https://voorbeeld.nl [--max 40] [--json bestand] [--geen-links]'); process.exit(2); }
  const r = await controleer(start, { max: +optie('--max', 40), links: !args.includes('--geen-links') }); if (optie('--json')) writeFileSync(optie('--json'), JSON.stringify(r, null, 2)); console.log(rapport(r));
}
