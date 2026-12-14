'use strict';
// De 8 stappen: Brief → Zoeken → Lezen → E-mail → Antwoorden → Dashboard → Loop → Akkoord.
const db = require('./db');
const claude = require('./claude');
const web = require('./web');
const mail = require('./mail');

const state = { loopTimer: null, running: false, nextRunAt: null, lastRunAt: null, step: '', cycle: 0 };
const D = () => db.get();
const findProspect = id => D().prospects.find(p => p.id === id);

function briefText() {
  const b = D().brief.profile;
  if (!b) throw new Error('Train eerst de brief (stap 1) zodat Claude jouw bedrijf kent.');
  return b;
}

// ---------- 1. BRIEF ----------
async function trainBrief(url) {
  const site = url || D().settings.website;
  state.step = 'Brief: website lezen';
  let page = { text: '', blocked: true };
  try { page = await web.readSite(site, { maxPages: 5 }); } catch (_) {}
  state.step = 'Brief: Claude analyseert';
  const st = D().settings;
  const profile = await claude.ask(
`Je bent een ervaren B2B-salesstrateeg. Lees de website van ons bedrijf en schrijf een compacte salesbrief (in het Nederlands, max. 250 woorden) die later gebruikt wordt om persoonlijke koude e-mails te schrijven.
Gebruik deze kopjes: Bedrijf, Diensten, Sterke punten (USP's), Ideale klanten, Werkgebied, Tone of voice, Aanbod/call-to-action.
Verzin geen feiten; wat je niet weet laat je weg. Antwoord alleen met de brief zelf.
Bedrijf: ${st.company}. Website: ${site}
Bekende gegevens:
${st.signature}

${page.blocked ? `De website kon niet direct gelezen worden. Gebruik de WebFetch-tool om ${site} en de pagina's over diensten en contact te lezen.` : 'WEBSITE-TEKST:\n' + page.text}`, { tools: page.blocked ? ['WebFetch'] : [] });
  D().brief = { profile: profile.trim(), trainedAt: new Date().toISOString(), source: site };
  db.save(); db.log('brief', 'Brief getraind op ' + site);
  state.step = '';
  return D().brief;
}

// ---------- 2. ZOEKEN ----------
async function search(params) {
  state.step = 'Zoeken op de kaart';
  try {
    const res = await web.searchBusinesses(params);
    const existing = new Set(D().prospects.map(p => p.osmId));
    res.results.forEach(r => { r.known = existing.has(r.osmId); });
    db.log('search', `${res.results.length} bedrijven gevonden: ${params.category} rond ${params.place}`);
    return res;
  } finally { state.step = ''; }
}

function addProspects(list) {
  const existing = new Set(D().prospects.map(p => p.osmId || p.website));
  let added = 0;
  for (const r of list) {
    if (existing.has(r.osmId)) continue;
    D().prospects.unshift({
      id: db.id(), name: r.name, category: r.category, website: r.website || '', email: r.email || '',
      phone: r.phone || '', address: r.address || '', lat: r.lat, lon: r.lon, osmId: r.osmId,
      status: 'nieuw', score: null, notes: '', createdAt: new Date().toISOString()
    });
    added++;
  }
  db.save(); db.bump('peopleFound', added);
  if (added) db.log('prospect', `${added} bedrijven toegevoegd aan de lijst`);
  return added;
}

// ---------- 3. LEZEN (verrijken) ----------
async function enrich(id) {
  const p = findProspect(id); if (!p) throw new Error('Prospect niet gevonden');
  state.step = `Website lezen: ${p.name}`;
  try {
    let siteText = '', useFetch = false;
    if (p.website) {
      try {
        const s = await web.readSite(p.website);
        siteText = s.blocked ? '' : s.text; useFetch = s.blocked;
        if (!p.email && s.emails.length) p.email = s.emails[0];
        p.emailsFound = s.emails.slice(0, 5);
      } catch (e) { p.siteError = e.message; useFetch = true; }
    }
    state.step = `Claude analyseert: ${p.name}`;
    const a = await claude.askJSON(
`Je werkt voor dit schoonmaakbedrijf:
${briefText()}

Analyseer deze potentiële klant voor zakelijke schoonmaak.
Naam: ${p.name}
Branche: ${p.category}
Adres: ${p.address || 'onbekend'}
Website: ${p.website || 'geen'}
${siteText ? 'WEBSITE-TEKST:\n' + siteText : useFetch ? `Lees de website met de WebFetch-tool (${p.website}).` : '(Geen website beschikbaar — baseer je op naam en branche en geef een voorzichtige score.)'}

Geef JSON: {"email":"algemeen zakelijk e-mailadres als je dat op de site zag, anders lege string","samenvatting":"1-2 zinnen over het bedrijf","signalen":["concrete observaties die relevant zijn voor schoonmaak, bv. aantal locaties, type pand, praktijkruimtes, openingstijden, hygiëne-eisen"],"haakje":"één specifiek, eerlijk aanknopingspunt voor een persoonlijke e-mail","score":0-100 (hoe goed past deze klant),"contactpersoon":"naam of lege string"}`, { tools: useFetch ? ['WebFetch'] : [] });
    if (!p.email && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(a.email || '')) p.email = a.email.toLowerCase();
    Object.assign(p, {
      summary: a.samenvatting || '', signals: a.signalen || [], hook: a.haakje || '',
      score: Math.max(0, Math.min(100, +a.score || 0)), contact: a.contactpersoon || '',
      status: p.status === 'nieuw' ? 'gelezen' : p.status, enrichedAt: new Date().toISOString()
    });
    db.save(); db.log('enrich', `${p.name} gelezen (score ${p.score})`);
    return p;
  } finally { state.step = ''; }
}

// ---------- 4. E-MAIL ----------
// Verwijder een afsluitende groet van Claude; onze eigen handtekening volgt.
function stripClosing(t) {
  return String(t || '').trim().replace(/\n+\s*(met )?(vriendelijke|hartelijke) groet(en)?[\s\S]*$/i, '').trim();
}
function composeBody(body, { optOut = true } = {}) {
  const st = D().settings;
  return `${stripClosing(body)}\n\n${st.signature}${optOut ? '\n\n' + st.optOut : ''}`;
}

async function draftEmail(id, { followUp = false } = {}) {
  const p = findProspect(id); if (!p) throw new Error('Prospect niet gevonden');
  if (p.status === 'afgemeld') throw new Error(`${p.name} heeft zich afgemeld.`);
  if (!p.summary) await enrich(id);
  state.step = `E-mail schrijven: ${p.name}`;
  try {
    const prev = D().drafts.filter(d => d.prospectId === id && d.status === 'verstuurd').pop();
    const r = await claude.askJSON(
`Je schrijft namens dit schoonmaakbedrijf:
${briefText()}

Schrijf een ${followUp ? 'korte, vriendelijke follow-up (max. 70 woorden) op onze eerdere e-mail die nog niet beantwoord is' : 'persoonlijke eerste e-mail (max. 120 woorden)'} aan:
Bedrijf: ${p.name} (${p.category})
Contactpersoon: ${p.contact || 'onbekend — gebruik "Beste heer/mevrouw" of "Goedendag"'}
Wat we weten: ${p.summary}
Observaties: ${(p.signals || []).join('; ')}
Aanknopingspunt: ${p.hook}
${prev ? 'Eerdere e-mail:\nOnderwerp: ' + prev.subject + '\n' + prev.body : ''}

Regels: Nederlands, u-vorm, menselijk en concreet (verwijs naar iets specifieks van hún bedrijf), geen overdreven verkooppraat, geen verzonnen feiten of prijzen, één duidelijke en laagdrempelige vraag aan het eind (bv. vrijblijvende offerte of korte kennismaking). Geen afsluitende groet, geen handtekening en geen afmeldregel (die voegen wij zelf toe).
Geef JSON: {"onderwerp":"kort en persoonlijk onderwerp","tekst":"de e-mailtekst"}`);
    const d = {
      id: db.id(), prospectId: id, kind: followUp ? 'follow-up' : 'eerste', to: p.email || '',
      subject: followUp && prev ? 'Re: ' + prev.subject.replace(/^Re:\s*/i, '') : (r.onderwerp || 'Schoonmaak voor ' + p.name),
      body: composeBody(r.tekst || ''), status: 'wacht', createdAt: new Date().toISOString(),
      inReplyTo: followUp && prev ? prev.messageId : undefined
    };
    D().drafts.unshift(d);
    p.status = 'concept';
    db.save(); db.bump('drafts'); db.log('draft', `${d.kind === 'eerste' ? 'E-mail' : 'Follow-up'} klaar voor akkoord: ${p.name}`);
    return d;
  } finally { state.step = ''; }
}

// ---------- 7. AKKOORD → versturen ----------
async function approveDraft(id, edits = {}) {
  const d = D().drafts.find(x => x.id === id); if (!d) throw new Error('Concept niet gevonden');
  if (d.status === 'verstuurd') throw new Error('Al verstuurd');
  Object.assign(d, pick(edits, ['to', 'subject', 'body']));
  if (!d.to) throw new Error('Geen e-mailadres ingevuld.');
  const p = findProspect(d.prospectId);
  if (p && p.status === 'afgemeld') throw new Error('Deze ontvanger heeft zich afgemeld.');
  if (db.countToday('emailsSent') >= D().settings.dailySendLimit) throw new Error('Daglimiet voor verzenden bereikt (Instellingen).');
  d.messageId = await mail.send({ to: d.to, subject: d.subject, text: d.body, inReplyTo: d.inReplyTo });
  d.status = 'verstuurd'; d.sentAt = new Date().toISOString();
  if (p) { p.status = d.kind === 'antwoord' ? 'in gesprek' : 'gemaild'; p.email = p.email || d.to; p.lastContactAt = d.sentAt; }
  db.save(); db.bump('emailsSent'); db.log('sent', `Verstuurd naar ${d.to}: ${d.subject}`);
  return d;
}

function pick(o, keys) { const r = {}; for (const k of keys) if (o[k] !== undefined) r[k] = String(o[k]); return r; }

// ---------- 5. ANTWOORDEN ----------
async function checkReplies() {
  state.step = 'Inbox controleren';
  try {
    const found = await mail.fetchReplies();
    for (const r of found) {
      const p = findProspect(r.prospectId);
      state.step = `Antwoord lezen: ${p.name}`;
      let a;
      try {
        a = await claude.askJSON(
`Je werkt voor dit schoonmaakbedrijf:
${briefText()}

${p.name} heeft gereageerd op onze e-mail:
Onderwerp: ${r.subject}
"""${r.text}"""

Classificeer en stel een antwoord op.
Geef JSON: {"label":"geinteresseerd" | "later" | "vraag" | "afmelden" | "overig","uitleg":"1 zin","antwoord":"conceptantwoord in het Nederlands (u-vorm, max. 100 woorden, concreet voorstel zoals een afspraak of offerte bij interesse; bij afmelden een korte bevestiging dat we geen e-mails meer sturen; zonder afsluitende groet en zonder handtekening)"}`);
      } catch (e) { a = { label: 'overig', uitleg: 'Niet geanalyseerd: ' + e.message, antwoord: '' }; }
      r.id = db.id(); r.label = a.label; r.explain = a.uitleg;
      D().replies.unshift(r);
      p.lastReplyAt = r.date;
      if (a.label === 'afmelden') p.status = 'afgemeld';
      else if (a.label === 'geinteresseerd') p.status = 'geïnteresseerd';
      else if (a.label === 'later') p.status = 'later';
      else p.status = 'in gesprek';
      if (a.antwoord) {
        D().drafts.unshift({
          id: db.id(), prospectId: p.id, kind: 'antwoord', to: r.from,
          subject: /^re:/i.test(r.subject) ? r.subject : 'Re: ' + r.subject,
          body: composeBody(a.antwoord, { optOut: false }),
          status: 'wacht', createdAt: new Date().toISOString(), inReplyTo: r.messageId
        });
      }
      db.bump('replies'); db.log('reply', `Antwoord van ${p.name}: ${a.label}`);
    }
    db.save();
    return found.length;
  } finally { state.step = ''; }
}

// ---------- 6. LOOP ----------
async function runCycle() {
  if (state.running) return { skipped: true };
  state.running = true; state.cycle++; state.lastRunAt = new Date().toISOString();
  const st = D().settings; const done = [];
  try {
    if (st.imap.host) {
      try { const n = await checkReplies(); done.push(`${n} nieuwe antwoorden`); }
      catch (e) { db.log('error', 'Inbox: ' + e.message); }
    }
    if (D().brief.profile) {
      const toRead = D().prospects.filter(p => p.status === 'nieuw').slice(0, st.enrichPerCycle);
      for (const p of toRead) { try { await enrich(p.id); } catch (e) { db.log('error', `${p.name}: ${e.message}`); } }
      if (toRead.length) done.push(`${toRead.length} websites gelezen`);

      let budget = st.dailyDraftLimit - db.countToday('drafts');
      const ready = D().prospects.filter(p => p.status === 'gelezen' && p.email && (p.score ?? 0) >= 40)
        .sort((a, b) => b.score - a.score);
      let n = 0;
      for (const p of ready) {
        if (budget <= 0) break;
        try { await draftEmail(p.id); budget--; n++; } catch (e) { db.log('error', `${p.name}: ${e.message}`); }
      }
      const cutoff = Date.now() - st.followUpDays * 86400000;
      const followUps = D().prospects.filter(p => p.status === 'gemaild' && !p.followedUp && !p.lastReplyAt && p.lastContactAt && Date.parse(p.lastContactAt) < cutoff);
      for (const p of followUps) {
        if (budget <= 0) break;
        try { await draftEmail(p.id, { followUp: true }); p.followedUp = true; budget--; n++; } catch (e) { db.log('error', `${p.name}: ${e.message}`); }
      }
      if (n) done.push(`${n} e-mails wachten op akkoord`);
    }
    db.log('loop', `Cyclus ${state.cycle} klaar${done.length ? ': ' + done.join(', ') : ' — niets te doen'}`);
    return { done };
  } finally { state.running = false; state.step = ''; db.save(); }
}

function startLoop() {
  stopLoop();
  const ms = Math.max(5, +D().settings.loopMinutes || 15) * 60000;
  const tick = async () => {
    state.nextRunAt = new Date(Date.now() + ms).toISOString();
    try { await runCycle(); } catch (e) { db.log('error', 'Loop: ' + e.message); }
  };
  state.loopTimer = setInterval(tick, ms);
  state.nextRunAt = new Date(Date.now() + ms).toISOString();
  db.log('loop', `Autopilot gestart (elke ${ms / 60000} min). Niets wordt verstuurd zonder jouw akkoord.`);
  setTimeout(tick, 1000);
}
function stopLoop() {
  if (state.loopTimer) { clearInterval(state.loopTimer); state.loopTimer = null; state.nextRunAt = null; db.log('loop', 'Autopilot gestopt'); }
}

module.exports = { state, trainBrief, search, addProspects, enrich, draftEmail, approveDraft, checkReplies, runCycle, startLoop, stopLoop };
