'use strict';
// Bedrijven zoeken via OpenStreetMap (gratis, geen sleutel) en websites lezen.
const UA = 'CleanOutreach/1.0 (desktop app)';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const BOTCHECK = /even geduld|just a moment|checking your browser|verify you are human|cf-challenge|captcha/i;

const CATEGORIES = {
  kantoren:      { label: 'Kantoren',              nq: 'kantoor', q: ['nwr["office"]["name"]'] },
  tandartsen:    { label: 'Tandartsen',            nq: 'tandarts', q: ['nwr["amenity"="dentist"]', 'nwr["healthcare"="dentist"]'] },
  huisartsen:    { label: 'Huisartsen & klinieken',nq: 'huisarts', q: ['nwr["amenity"="doctors"]', 'nwr["amenity"="clinic"]'] },
  fysio:         { label: 'Fysiotherapie',         nq: 'fysiotherapie', q: ['nwr["healthcare"="physiotherapist"]'] },
  kinderopvang:  { label: 'Kinderopvang',          nq: 'kinderopvang', q: ['nwr["amenity"="kindergarten"]', 'nwr["amenity"="childcare"]'] },
  scholen:       { label: 'Scholen',               nq: 'school', q: ['nwr["amenity"="school"]'] },
  sport:         { label: 'Sportscholen',          nq: 'sportschool', q: ['nwr["leisure"="fitness_centre"]', 'nwr["leisure"="sports_centre"]["name"]'] },
  horeca:        { label: 'Restaurants & cafés',   nq: 'restaurant', q: ['nwr["amenity"="restaurant"]', 'nwr["amenity"="cafe"]'] },
  hotels:        { label: 'Hotels',                nq: 'hotel', q: ['nwr["tourism"="hotel"]'] },
  makelaars:     { label: 'Makelaars',             nq: 'makelaar', q: ['nwr["office"="estate_agent"]'] },
  juridisch:     { label: 'Advocaten & notarissen',nq: 'advocaat', q: ['nwr["office"="lawyer"]', 'nwr["office"="notary"]'] },
  accountants:   { label: 'Accountants',           nq: 'accountant', q: ['nwr["office"="accountant"]', 'nwr["office"="tax_advisor"]'] },
  autobedrijven: { label: 'Autobedrijven',         nq: 'autobedrijf', q: ['nwr["shop"="car"]', 'nwr["shop"="car_repair"]'] },
  winkels:       { label: 'Winkels',               nq: 'winkel', q: ['nwr["shop"]["name"]["website"]'] }
};

async function getJSON(url, opts = {}, tries = 4) {
  for (let i = 1; ; i++) {
    const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(60000) });
    if (r.ok) return r.json();
    // Overpass is soms druk (429/503/504): even wachten en opnieuw proberen.
    if (i < tries && [429, 502, 503, 504].includes(r.status)) { await new Promise(res => setTimeout(res, 2500 * i)); continue; }
    throw new Error(`${new URL(url).host} is even niet bereikbaar (status ${r.status}). Probeer het over een minuut opnieuw.`);
  }
}

async function geocode(place) {
  const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=nl&q=' + encodeURIComponent(place);
  const res = await getJSON(url);
  if (!res.length) throw new Error(`Plaats "${place}" niet gevonden.`);
  return { lat: +res[0].lat, lon: +res[0].lon, name: res[0].display_name };
}

async function searchBusinesses({ place, category, radiusKm = 5, limit = 60 }) {
  const cat = CATEGORIES[category];
  if (!cat) throw new Error('Onbekende branche.');
  const c = await geocode(place);
  const r = Math.min(Math.max(+radiusKm || 5, 1), 30) * 1000;
  const parts = cat.q.map(q => `${q}(around:${r},${c.lat},${c.lon});`).join('');
  const query = `[out:json][timeout:50];(${parts});out center tags ${Math.min(limit * 3, 400)};`;
  let res;
  try {
    res = await getJSON('https://overpass-api.de/api/interpreter', {
      method: 'POST', body: 'data=' + encodeURIComponent(query),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    }, 3);
  } catch (e) {
    res = await nominatimFallback(cat, place, c, r);   // uitwijkroute als Overpass druk is
  }
  const seen = new Set();
  const out = [];
  for (const el of res.elements || []) {
    const t = el.tags || {};
    if (!t.name) continue;
    const key = t.name.toLowerCase() + '|' + (t['addr:street'] || '');
    if (seen.has(key)) continue; seen.add(key);
    let website = t.website || t['contact:website'] || t.url || '';
    if (website && !/^https?:\/\//i.test(website)) website = 'https://' + website;
    out.push({
      name: t.name,
      category: cat.label,
      website,
      email: (t.email || t['contact:email'] || '').split(';')[0].trim(),
      phone: t.phone || t['contact:phone'] || '',
      address: [[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      lat: el.lat ?? el.center?.lat, lon: el.lon ?? el.center?.lon,
      osmId: el.type + '/' + el.id
    });
  }
  // Bedrijven met website/e-mail eerst — die kunnen we persoonlijk benaderen.
  out.sort((a, b) => (!!b.website + !!b.email) - (!!a.website + !!a.email));
  return { center: c, results: out.slice(0, limit) };
}

// Zelfde vorm als Overpass-resultaat, maar via Nominatim (zoekterm + gebied).
async function nominatimFallback(cat, place, c, radiusM) {
  const d = radiusM / 111000, dl = d / Math.cos(c.lat * Math.PI / 180);
  const box = [c.lon - dl, c.lat + d, c.lon + dl, c.lat - d].join(',');
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=50&bounded=1&extratags=1&addressdetails=1&countrycodes=nl&viewbox=${box}&q=` + encodeURIComponent(cat.nq);
  const list = await getJSON(url);
  return {
    elements: list.map(x => {
      const a = x.address || {}, t = { ...(x.extratags || {}) };
      t.name = x.name || '';
      t['addr:street'] = a.road; t['addr:housenumber'] = a.house_number; t['addr:postcode'] = a.postcode;
      t['addr:city'] = a.city || a.town || a.village;
      return { type: x.osm_type, id: x.osm_id, lat: +x.lat, lon: +x.lon, tags: t };
    })
  };
}

function htmlToText(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const BAD_EMAIL = /(example|sentry|wixpress|domain\.|email\.com|\.png|\.jpg|\.webp|\.svg|noreply|no-reply)/i;

async function fetchPage(url) {
  const r = await fetch(url, { headers: { 'User-Agent': BROWSER_UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'nl-NL,nl;q=0.9,en;q=0.6' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('status ' + r.status);
  const type = r.headers.get('content-type') || '';
  if (!/html|text/i.test(type)) throw new Error('geen HTML');
  const html = (await r.text()).slice(0, 600000);
  return { html, url: r.url };
}

// Leest homepage + contact/over-ons pagina; geeft tekst, e-mails en links terug.
async function readSite(website, { maxPages = 3 } = {}) {
  const home = await fetchPage(website);
  const base = new URL(home.url);
  const pages = [{ url: home.url, html: home.html }];
  const links = [...home.html.matchAll(/href=["']([^"'#]+)["']/gi)].map(m => m[1]);
  const wanted = [];
  for (const l of links) {
    let u; try { u = new URL(l, base); } catch { continue; }
    if (u.host !== base.host) continue;
    if (/contact|over-ons|overons|about|diensten|services|team/i.test(u.pathname) && !wanted.includes(u.href)) wanted.push(u.href);
  }
  for (const u of wanted.slice(0, maxPages - 1)) {
    try { const p = await fetchPage(u); pages.push({ url: p.url, html: p.html }); } catch (_) {}
  }
  const emails = new Set();
  for (const p of pages) {
    for (const m of p.html.matchAll(/mailto:([^"'?>\s]+)/gi)) emails.add(decodeURIComponent(m[1]).toLowerCase());
    for (const m of htmlToText(p.html).match(EMAIL_RE) || []) emails.add(m.toLowerCase());
  }
  const list = [...emails].filter(e => !BAD_EMAIL.test(e));
  const host = base.host.replace(/^www\./, '');
  list.sort((a, b) => (b.endsWith(host) - a.endsWith(host)));
  const title = (home.html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
  const text = pages.map(p => `--- ${p.url} ---\n${htmlToText(p.html).slice(0, 3500)}`).join('\n\n').slice(0, 9000);
  const blocked = text.replace(/--- .* ---/g, '').trim().length < 300 || (BOTCHECK.test(text) && text.length < 2500);
  return { title: title.trim(), text, emails: list, pages: pages.map(p => p.url), blocked };
}

module.exports = { CATEGORIES, searchBusinesses, readSite, geocode };
