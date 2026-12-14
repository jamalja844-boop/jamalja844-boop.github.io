'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = iso => iso ? new Date(iso).toLocaleString('nl-NL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

let S = null;               // laatste server-state
let current = 'dashboard';
let searchResults = [];
let map = null, markers = null;
let prospectFilter = 'alle', prospectQuery = '';

async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Clean-Outreach': '1' }, body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Fout ' + r.status);
  return j;
}
function toast(msg, type) {
  const t = document.createElement('div'); t.className = 'toast ' + (type || ''); t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), type === 'error' ? 7000 : 4000);
}
// Knop met laadindicator
async function act(btn, fn, okMsg) {
  const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Bezig…';
  try { const r = await fn(); if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); await refresh(); return r; }
  catch (e) { toast(e.message, 'error'); }
  finally { btn.disabled = false; btn.innerHTML = old; }
}

const views = {
  dashboard: { title: 'Dashboard', live: true, render: renderDashboard },
  brief: { title: '① Brief — leer Claude jouw bedrijf', render: renderBrief },
  search: { title: '② Zoeken — vind bedrijven', render: renderSearch },
  prospects: { title: '③ Prospects', live: true, render: renderProspects },
  approve: { title: '④ Akkoord — jij beslist', render: renderApprove },
  replies: { title: '⑤ Antwoorden', live: true, render: renderReplies },
  log: { title: 'Logboek', live: true, render: renderLog },
  settings: { title: 'Instellingen', render: renderSettings }
};

function go(view) {
  current = view; if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === view));
  $('#title').textContent = views[view].title;
  $('#sidebar').classList.remove('open');
  const v = $('#view'); v.style.animation = 'none'; v.offsetHeight; v.style.animation = '';
  views[view].render(v);
}

async function refresh() {
  try { S = await api('/api/state'); } catch (e) { return; }
  const waiting = S.drafts.filter(d => d.status === 'wacht').length;
  $('#badge-approve').textContent = waiting || '';
  const newReplies = S.replies.filter(r => r.label === 'geinteresseerd' || r.label === 'vraag').length;
  $('#badge-replies').textContent = newReplies || '';
  const c = S.claude, chip = $('#claude-chip .dot');
  chip.className = 'dot ' + (S.agent.claudeBusy ? 'busy' : c ? (c.installed ? 'ok' : 'bad') : '');
  $('#claude-chip-text').textContent = S.agent.claudeBusy ? 'aan het werk…' : c ? (c.installed ? 'gekoppeld · ' + (c.version || '').split(' ')[0] : 'niet gevonden — klik') : 'controleren…';
  const a = S.agent;
  $('#agent-status').innerHTML = a.step || a.running ? `<span class="spinner"></span>${esc(a.step || 'Cyclus loopt…')}`
    : a.looping ? `<span class="dot ok"></span>Autopilot actief · volgende ronde ${fmtTime(a.nextRunAt).split(', ')[1] || ''}` : '<span class="dot"></span>Autopilot uit';
  $('#loop-toggle').textContent = a.looping ? '⏸ Autopilot stoppen' : '▶ Autopilot starten';
  const v = views[current];
  const busyEditing = $('#view').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (v.live && !busyEditing && !$('#drawer').classList.contains('open')) v.render($('#view'), true);
  if (current === 'approve' && !busyEditing && $('#view').dataset.count != waiting) renderApprove($('#view'));
}

// ---------------- DASHBOARD ----------------
function renderDashboard(el) {
  if (!S) return;
  const st = S.stats, t = st.today;
  const steps = [
    ['Claude Code gekoppeld', !!S.claude?.installed, 'settings'],
    ['Brief getraind', !!S.brief.profile, 'brief'],
    ['E-mail ingesteld', !!(S.settings.smtp.host && S.settings.smtp.user), 'settings'],
    ['Bedrijven gevonden', st.prospects > 0, 'search'],
    ['Eerste e-mail verstuurd', st.sent > 0, 'approve']
  ];
  const max = Math.max(1, ...st.days.map(d => (d.peopleFound || 0) + (d.emailsSent || 0) + (d.replies || 0)));
  el.innerHTML = `
  <div class="grid kpis">
    ${kpi('Gevonden', st.prospects, `+${t.peopleFound || 0} vandaag`)}
    ${kpi('Websites gelezen', st.read)}
    ${kpi('Wacht op akkoord', st.waiting, st.waiting ? 'klik om te bekijken' : '', 'approve')}
    ${kpi('Verstuurd', st.sent, `${t.emailsSent || 0} vandaag`)}
    ${kpi('Antwoorden', st.replies, `${t.replies || 0} vandaag`, 'replies')}
    ${kpi('Geïnteresseerd', st.interested, st.unsubscribed ? st.unsubscribed + ' afgemeld' : '')}
  </div>
  <div class="grid two" style="margin-top:16px">
    <div class="card">
      <h3>Activiteit — laatste 14 dagen</h3>
      <div class="chart">${st.days.map(d => `<div class="bar" title="${d.day}: ${d.peopleFound || 0} gevonden, ${d.emailsSent || 0} verstuurd, ${d.replies || 0} antwoorden">
        <span style="height:${(d.replies || 0) / max * 100}%;background:var(--ok)"></span>
        <span style="height:${(d.emailsSent || 0) / max * 100}%;background:var(--accent)"></span>
        <span style="height:${(d.peopleFound || 0) / max * 100}%;background:#3b4452"></span>
        <em>${d.day.slice(8)}</em></div>`).join('')}</div>
      <div class="legend"><span><i style="background:#3b4452"></i>Gevonden</span><span><i style="background:var(--accent)"></i>Verstuurd</span><span><i style="background:var(--ok)"></i>Antwoorden</span></div>
    </div>
    <div class="card">
      <h3>Autopilot</h3>
      <p class="sub">Elke ${S.settings.loopMinutes} minuten: inbox lezen, nieuwe websites lezen, e-mails en follow-ups schrijven. <strong>Alles wacht op jouw akkoord</strong> voordat het verstuurd wordt.</p>
      <div class="row">
        <button class="btn" id="d-loop">${S.agent.looping ? '⏸ Stoppen' : '▶ Starten'}</button>
        <button class="btn ghost" id="d-run" ${S.agent.running ? 'disabled' : ''}>Nu één ronde draaien</button>
      </div>
      <p class="small muted" style="margin-top:12px">Laatste ronde: ${fmtTime(S.agent.lastRunAt)} · Claude-calls vandaag: ${t.claudeCalls || 0} · kosten: <strong style="color:var(--ok)">€ 0 API</strong> (abonnement)</p>
    </div>
  </div>
  <div class="card" style="margin-top:16px">
    <h3>Aan de slag</h3>
    <div class="steps">${steps.map(([l, ok, v]) => `<div class="step ${ok ? 'done' : ''}" data-go="${v}" style="cursor:pointer"><strong>${esc(l)}</strong>${ok ? 'Gereed' : 'Nog te doen →'}</div>`).join('')}</div>
  </div>
  <div class="card" style="margin-top:16px">
    <div class="row"><h3 style="margin:0">Recente activiteit</h3><span class="spacer"></span><button class="btn ghost sm" data-go="log">Alles bekijken</button></div>
    <div class="log" style="margin-top:8px">${logItems(S.log.slice(0, 8))}</div>
  </div>`;
  $('#d-loop').onclick = e => toggleLoop(e.target);
  $('#d-run').onclick = e => act(e.target, () => api('/api/loop/run', {}), 'Ronde gestart — volg de voortgang bovenin.');
}
function kpi(l, v, t = '', goTo = '') {
  return `<div class="card kpi" ${goTo ? `data-go="${goTo}" style="cursor:pointer"` : ''}><div class="l">${l}</div><div class="v">${v}</div><div class="t">${esc(t)}</div></div>`;
}
function logItems(list) {
  if (!list.length) return '<div class="empty small">Nog geen activiteit.</div>';
  return list.map(l => `<div class="item ${l.type === 'error' ? 'error' : ''}"><span class="muted small">${fmtTime(l.at)}</span><span><span class="pill">${esc(l.type)}</span></span><span>${esc(l.message)}</span></div>`).join('');
}

// ---------------- BRIEF ----------------
function renderBrief(el) {
  el.innerHTML = `
  <div class="grid two">
    <div class="card">
      <h2>Train Claude op jouw website</h2>
      <p class="sub">Claude leest je website en maakt een salesbrief: diensten, sterke punten, ideale klanten en tone of voice. Deze brief wordt bij elke e-mail gebruikt.</p>
      <label>Website</label>
      <div class="row"><input id="b-url" value="${esc(S.settings.website)}" style="flex:1"><button class="btn" id="b-train">Trainen met Claude</button></div>
      <label style="margin-top:18px">Brief ${S.brief.trainedAt ? `<span class="muted">— getraind ${fmtTime(S.brief.trainedAt)}</span>` : ''}</label>
      <textarea id="b-profile" style="min-height:380px" placeholder="Nog geen brief. Klik op 'Trainen met Claude' of schrijf hem zelf.">${esc(S.brief.profile)}</textarea>
      <div class="row" style="margin-top:12px"><span class="spacer"></span><button class="btn ghost" id="b-save">Opslaan</button></div>
    </div>
    <div class="card">
      <h3>Hoe het werkt</h3>
      <div class="hint">De app praat met <strong>Claude Code</strong> op deze computer. Claude Code gebruikt jouw <strong>Claude Pro- of Max-abonnement</strong> — er is <strong>geen API key</strong> nodig en er komen geen API-kosten bij.</div>
      <ol class="muted" style="line-height:1.9;padding-left:18px">
        <li><strong>Brief</strong> — Claude leert je bedrijf kennen</li>
        <li><strong>Zoeken</strong> — bedrijven vinden op de kaart</li>
        <li><strong>Lezen</strong> — Claude leest elke website</li>
        <li><strong>E-mail</strong> — persoonlijke mail per bedrijf</li>
        <li><strong>Antwoorden</strong> — gesorteerd + conceptantwoord</li>
        <li><strong>Dashboard</strong> — alles op één plek</li>
        <li><strong>Loop</strong> — elk kwartier automatisch</li>
        <li><strong>Akkoord</strong> — niets gaat de deur uit zonder jou</li>
      </ol>
    </div>
  </div>`;
  $('#b-train').onclick = e => act(e.target, async () => { const r = await api('/api/brief/train', { url: $('#b-url').value }); $('#b-profile').value = r.profile; }, 'Brief getraind ✓');
  $('#b-save').onclick = e => act(e.target, () => api('/api/brief', { profile: $('#b-profile').value }), 'Brief opgeslagen');
}

// ---------------- ZOEKEN ----------------
function renderSearch(el) {
  const cats = Object.entries(S.categories).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  el.innerHTML = `
  <div class="card">
    <div class="form" style="grid-template-columns:2fr 2fr 1fr auto;align-items:end">
      <div><label>Plaats</label><input id="s-place" value="Zeist" placeholder="bijv. Utrecht, Amersfoort"></div>
      <div><label>Branche</label><select id="s-cat">${cats}</select></div>
      <div><label>Straal (km)</label><input id="s-radius" type="number" value="5" min="1" max="30"></div>
      <div><button class="btn" id="s-go">Zoeken</button></div>
    </div>
  </div>
  <div class="grid two" style="margin-top:16px">
    <div id="map"></div>
    <div>
      <div class="row" style="margin-bottom:10px"><label class="check"><input type="checkbox" id="s-all"> Alles selecteren</label><span class="spacer"></span>
        <button class="btn ghost sm" id="s-manual">+ Handmatig</button><button class="btn sm" id="s-add" disabled>Toevoegen</button></div>
      <div class="results" id="s-results"><div class="empty"><div class="big">🗺️</div>Kies een plaats en branche.<br><span class="small">Bron: OpenStreetMap — gratis, geen sleutel nodig.</span></div></div>
    </div>
  </div>`;
  map = L.map('map', { zoomControl: true }).setView([52.09, 5.23], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  markers = L.layerGroup().addTo(map);
  if (searchResults.length) drawResults();
  $('#s-go').onclick = e => act(e.target, async () => {
    const r = await api('/api/search', { place: $('#s-place').value, category: $('#s-cat').value, radiusKm: $('#s-radius').value });
    searchResults = r.results; map.setView([r.center.lat, r.center.lon], 13); drawResults();
    return r;
  }, r => `${r.results.length} bedrijven gevonden`);
  $('#s-all').onchange = e => { $$('#s-results input[type=checkbox]:not(:disabled)').forEach(c => c.checked = e.target.checked); updateAdd(); };
  $('#s-add').onclick = e => act(e.target, async () => {
    const items = $$('#s-results input:checked').map(c => searchResults[+c.dataset.i]);
    const r = await api('/api/prospects/add', { items });
    items.forEach(i => i.known = true); drawResults(); return r;
  }, r => `${r.added} bedrijven toegevoegd — Claude leest ze bij de volgende ronde`);
  $('#s-manual').onclick = openManual;
}
function drawResults() {
  markers.clearLayers();
  const box = $('#s-results');
  if (!searchResults.length) { box.innerHTML = '<div class="empty">Geen resultaten. Probeer een grotere straal.</div>'; return; }
  box.innerHTML = searchResults.map((r, i) => `<div class="result">
    <input type="checkbox" data-i="${i}" ${r.known ? 'disabled checked' : ''}>
    <div><strong>${esc(r.name)}</strong><div class="meta">${esc(r.address || r.category)}</div>
    <div class="meta">${r.website ? '🌐 ' + esc(r.website.replace(/^https?:\/\//, '')) : '<span style="color:var(--dim)">geen website</span>'} ${r.email ? ' · ✉ ' + esc(r.email) : ''} ${r.known ? ' · <span style="color:var(--accent2)">al in lijst</span>' : ''}</div></div></div>`).join('');
  $$('input', box).forEach(c => c.onchange = updateAdd);
  searchResults.forEach(r => {
    if (r.lat == null) return;
    L.circleMarker([r.lat, r.lon], { radius: 7, color: r.website ? '#10b9a4' : '#8d97a5', fillOpacity: .8, weight: 2 })
      .bindPopup(`<strong>${esc(r.name)}</strong><br>${esc(r.address)}`).addTo(markers);
  });
  updateAdd();
}
function updateAdd() { const n = $$('#s-results input:checked:not(:disabled)').length; $('#s-add').disabled = !n; $('#s-add').textContent = n ? `${n} toevoegen` : 'Toevoegen'; }
function openManual() {
  openDrawer(`<h2>Bedrijf handmatig toevoegen</h2><p class="muted">Bijvoorbeeld een lead uit je netwerk.</p>
  <div class="form" style="grid-template-columns:1fr">
    <div><label>Bedrijfsnaam *</label><input id="m-name"></div><div><label>Website</label><input id="m-web" placeholder="www.voorbeeld.nl"></div>
    <div><label>E-mail</label><input id="m-email"></div><div><label>Telefoon</label><input id="m-phone"></div>
    <div><label>Adres</label><input id="m-addr"></div><div><label>Branche</label><input id="m-cat" placeholder="bijv. Kantoor"></div>
  </div><div class="row" style="margin-top:16px"><span class="spacer"></span><button class="btn" id="m-save">Toevoegen</button></div>`);
  $('#m-save').onclick = e => act(e.target, async () => {
    await api('/api/prospects/manual', { name: $('#m-name').value, website: $('#m-web').value, email: $('#m-email').value, phone: $('#m-phone').value, address: $('#m-addr').value, category: $('#m-cat').value });
    closeDrawer();
  }, 'Toegevoegd');
}

// ---------------- PROSPECTS ----------------
function renderProspects(el, live) {
  const statuses = ['alle', 'nieuw', 'gelezen', 'concept', 'gemaild', 'in gesprek', 'geïnteresseerd', 'later', 'afgemeld'];
  const q = prospectQuery.toLowerCase();
  const list = S.prospects.filter(p => (prospectFilter === 'alle' || p.status === prospectFilter) && (!q || (p.name + p.email + p.address).toLowerCase().includes(q)));
  const table = list.length ? `<table><thead><tr><th>Bedrijf</th><th class="hide-m">E-mail</th><th>Score</th><th>Status</th><th></th></tr></thead><tbody>
    ${list.map(p => `<tr class="click" data-id="${p.id}"><td><strong>${esc(p.name)}</strong><div class="small muted">${esc(p.category)} · ${esc(p.address || '')}</div></td>
    <td class="hide-m small">${p.email ? esc(p.email) : '<span class="muted">onbekend</span>'}</td>
    <td>${p.score == null ? '<span class="muted small">—</span>' : `<span class="score"><b><i style="width:${p.score}%"></i></b>${p.score}</span>`}</td>
    <td><span class="pill ${esc(p.status)}">${esc(p.status)}</span></td>
    <td style="text-align:right;white-space:nowrap">${!p.summary ? `<button class="btn ghost sm" data-enrich="${p.id}">Lezen</button>` : ''}
      ${p.summary && ['gelezen'].includes(p.status) ? `<button class="btn sm" data-draft="${p.id}">E-mail schrijven</button>` : ''}</td></tr>`).join('')}</tbody></table>`
    : `<div class="empty"><div class="big">🏢</div>Nog geen bedrijven${prospectFilter !== 'alle' ? ' met deze status' : ''}.<br><button class="btn" data-go="search" style="margin-top:12px">Bedrijven zoeken</button></div>`;
  if (live && el.dataset.v === 'prospects') { $('#p-table').innerHTML = table; bindProspectRows(); return; }
  el.dataset.v = 'prospects';
  el.innerHTML = `<div class="card"><div class="row" style="margin-bottom:12px">
    <div class="tabs">${statuses.map(s => `<button data-f="${s}" class="${s === prospectFilter ? 'active' : ''}">${s}</button>`).join('')}</div>
    <span class="spacer"></span><input id="p-q" placeholder="Zoeken…" value="${esc(prospectQuery)}" style="max-width:220px"></div>
    <div id="p-table">${table}</div></div>`;
  $$('[data-f]').forEach(b => b.onclick = () => { prospectFilter = b.dataset.f; renderProspects(el); });
  $('#p-q').oninput = e => { prospectQuery = e.target.value; renderProspects(el, true); };
  bindProspectRows();
}
function bindProspectRows() {
  $$('#p-table tr.click').forEach(tr => tr.onclick = e => { if (!e.target.closest('button')) openProspect(tr.dataset.id); });
  $$('[data-enrich]').forEach(b => b.onclick = () => act(b, () => api(`/api/prospects/${b.dataset.enrich}/enrich`, {}), 'Website gelezen'));
  $$('[data-draft]').forEach(b => b.onclick = () => act(b, () => api(`/api/prospects/${b.dataset.draft}/draft`, {}), 'Concept klaar — zie Akkoord'));
}
function openProspect(id) {
  const p = S.prospects.find(x => x.id === id); if (!p) return;
  const drafts = S.drafts.filter(d => d.prospectId === id);
  const replies = S.replies.filter(r => r.prospectId === id);
  openDrawer(`<span class="pill ${esc(p.status)}">${esc(p.status)}</span><h2 style="margin-top:8px">${esc(p.name)}</h2>
  <div class="muted">${esc(p.category)}</div>
  <div class="kv"><span>Adres</span><span>${esc(p.address || '—')}</span><span>Website</span><span>${p.website ? `<a href="${esc(p.website)}" target="_blank" rel="noopener">${esc(p.website)}</a>` : '—'}</span>
  <span>Telefoon</span><span>${esc(p.phone || '—')}</span><span>Score</span><span>${p.score ?? '—'}</span><span>Contact</span><span>${esc(p.contact || '—')}</span></div>
  <label>E-mailadres</label><div class="row"><input id="pr-email" value="${esc(p.email)}" style="flex:1"><button class="btn ghost sm" id="pr-save">Opslaan</button></div>
  ${p.emailsFound?.length ? `<div class="small muted" style="margin-top:6px">Gevonden op site: ${p.emailsFound.map(esc).join(', ')}</div>` : ''}
  ${p.summary ? `<h3 style="margin-top:20px;font-size:12px;color:var(--muted);text-transform:uppercase">Wat Claude las</h3><p>${esc(p.summary)}</p>
  <ul class="signals">${(p.signals || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul>
  <div class="hint"><strong>Aanknopingspunt:</strong> ${esc(p.hook)}</div>` : `<p class="muted">Nog niet gelezen.${p.siteError ? ' (Website: ' + esc(p.siteError) + ')' : ''}</p>`}
  <label style="margin-top:16px">Notities</label><textarea id="pr-notes" style="min-height:80px">${esc(p.notes || '')}</textarea>
  <div class="row" style="margin-top:14px">
    <button class="btn ghost" id="pr-enrich">${p.summary ? 'Opnieuw lezen' : 'Website lezen'}</button>
    <button class="btn" id="pr-draft">E-mail schrijven</button>
    ${p.status === 'gemaild' ? '<button class="btn ghost" id="pr-follow">Follow-up</button>' : ''}
    <span class="spacer"></span><button class="btn danger sm" id="pr-del">Verwijderen</button>
  </div>
  ${drafts.length ? `<h3 style="margin-top:22px;font-size:12px;color:var(--muted);text-transform:uppercase">E-mails</h3>${drafts.map(d => `<div class="card" style="margin-top:8px;padding:12px"><div class="row"><strong class="small">${esc(d.subject)}</strong><span class="spacer"></span><span class="pill ${esc(d.status)}">${esc(d.status)}</span></div><div class="small muted">${fmtTime(d.sentAt || d.createdAt)} · ${esc(d.kind)}</div></div>`).join('')}` : ''}
  ${replies.length ? `<h3 style="margin-top:22px;font-size:12px;color:var(--muted);text-transform:uppercase">Antwoorden</h3>${replies.map(r => `<div class="card" style="margin-top:8px;padding:12px"><span class="pill ${esc(r.label)}">${esc(r.label)}</span><p class="small" style="white-space:pre-wrap">${esc(r.text)}</p></div>`).join('')}` : ''}`);
  $('#pr-save').onclick = e => act(e.target, () => api(`/api/prospects/${id}/update`, { email: $('#pr-email').value, notes: $('#pr-notes').value }), 'Opgeslagen');
  $('#pr-enrich').onclick = e => act(e.target, () => api(`/api/prospects/${id}/enrich`, {}), 'Gelezen').then(() => openProspect(id));
  $('#pr-draft').onclick = e => act(e.target, () => api(`/api/prospects/${id}/draft`, {}), 'Concept klaar — zie Akkoord').then(r => r && (closeDrawer(), go('approve')));
  const f = $('#pr-follow'); if (f) f.onclick = e => act(e.target, () => api(`/api/prospects/${id}/draft`, { followUp: true }), 'Follow-up klaar').then(r => r && (closeDrawer(), go('approve')));
  $('#pr-del').onclick = e => confirm('Bedrijf verwijderen?') && act(e.target, () => api(`/api/prospects/${id}/delete`, {}), 'Verwijderd').then(closeDrawer);
}

// ---------------- AKKOORD ----------------
function renderApprove(el) {
  const list = S.drafts.filter(d => d.status === 'wacht');
  el.dataset.count = list.length;
  if (!list.length) { el.innerHTML = `<div class="card empty"><div class="big">✅</div>Niets wacht op akkoord.<br><span class="small">De autopilot zet hier nieuwe e-mails, follow-ups en antwoorden klaar.</span></div>`; return; }
  const smtpOk = S.settings.smtp.host && S.settings.smtp.user;
  el.innerHTML = `${smtpOk ? '' : '<div class="hint" style="margin-bottom:14px">⚠️ Stel eerst je e-mail (SMTP) in bij <a href="#settings" data-go="settings">Instellingen</a> om te kunnen versturen.</div>'}
  <div class="hint" style="margin-bottom:16px"><strong>Akkoord-modus:</strong> Claude heeft ${list.length} e-mail(s) geschreven. Lees, pas aan en verstuur — of wijs af. Er wordt niets verstuurd zonder jouw klik.</div>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(440px,1fr))">${list.map(d => {
    const p = S.prospects.find(x => x.id === d.prospectId) || {};
    return `<div class="card draft" data-id="${d.id}">
      <div class="head"><span class="pill wacht">${esc(d.kind)}</span><strong>${esc(p.name || '')}</strong><span class="spacer"></span><span class="small muted">${fmtTime(d.createdAt)}</span></div>
      ${p.hook ? `<div class="small muted">💡 ${esc(p.hook)}</div>` : ''}
      <div><label>Aan</label><input data-k="to" value="${esc(d.to)}" placeholder="e-mailadres ontbreekt"></div>
      <div><label>Onderwerp</label><input data-k="subject" value="${esc(d.subject)}"></div>
      <div><label>Bericht</label><textarea data-k="body">${esc(d.body)}</textarea></div>
      <div class="row"><button class="btn danger sm" data-a="reject">Afwijzen</button><span class="spacer"></span>
        <button class="btn ghost sm" data-a="save">Opslaan</button><button class="btn orange" data-a="approve">✓ Akkoord &amp; versturen</button></div>
    </div>`; }).join('')}</div>`;
  $$('.draft').forEach(card => {
    const id = card.dataset.id;
    const vals = () => Object.fromEntries($$('[data-k]', card).map(i => [i.dataset.k, i.value]));
    $$('[data-a]', card).forEach(b => b.onclick = async () => {
      const a = b.dataset.a;
      const msg = { approve: 'Verstuurd ✓', save: 'Opgeslagen', reject: 'Afgewezen' }[a];
      const r = await act(b, () => api(`/api/drafts/${id}/${a}`, a === 'reject' ? {} : vals()), msg);
      if (r && a !== 'save') { card.style.transition = '.3s'; card.style.opacity = 0; setTimeout(() => renderApprove(el), 300); }
    });
  });
}

// ---------------- ANTWOORDEN ----------------
function renderReplies(el) {
  const imapOk = S.settings.imap.host;
  el.innerHTML = `<div class="card"><div class="row" style="margin-bottom:12px"><p class="sub" style="margin:0">Claude leest elk antwoord, bepaalt of iemand geïnteresseerd is en zet een conceptantwoord klaar bij Akkoord. Afmeldingen worden automatisch gerespecteerd.</p>
    <span class="spacer"></span><button class="btn ghost" id="r-check" ${imapOk ? '' : 'disabled title="Stel IMAP in"'}>Inbox nu controleren</button></div>
    ${S.replies.length ? `<table><thead><tr><th>Van</th><th>Label</th><th>Bericht</th><th class="hide-m">Datum</th></tr></thead><tbody>${S.replies.map(r => {
      const p = S.prospects.find(x => x.id === r.prospectId) || {};
      return `<tr class="click" data-pid="${r.prospectId}"><td><strong>${esc(p.name || r.from)}</strong><div class="small muted">${esc(r.from)}</div></td><td><span class="pill ${esc(r.label)}">${esc(r.label)}</span><div class="small muted">${esc(r.explain || '')}</div></td><td class="small">${esc((r.text || '').slice(0, 180))}</td><td class="hide-m small muted">${fmtTime(r.date)}</td></tr>`; }).join('')}</tbody></table>`
    : `<div class="empty"><div class="big">📬</div>${imapOk ? 'Nog geen antwoorden.' : 'Stel IMAP in bij Instellingen om antwoorden automatisch te lezen.'}</div>`}</div>`;
  const b = $('#r-check'); if (b) b.onclick = () => act(b, () => api('/api/replies/check', {}), r => `${r.found} nieuwe antwoorden`);
  $$('tr[data-pid]').forEach(tr => tr.onclick = () => openProspect(tr.dataset.pid));
}

// ---------------- LOG ----------------
function renderLog(el) { el.innerHTML = `<div class="card"><div class="log">${logItems(S.log)}</div></div>`; }

// ---------------- INSTELLINGEN ----------------
function renderSettings(el) {
  const s = S.settings, c = S.claude || {};
  el.innerHTML = `
  <div class="card">
    <h2>Claude Code — koppeling zonder API key</h2>
    <p class="sub">De app roept <code>claude -p</code> aan op deze computer. Dat gebruikt het account waarmee je in Claude Code bent ingelogd (Pro/Max-abonnement). Een eventuele <code>ANTHROPIC_API_KEY</code> wordt bewust genegeerd.</p>
    <div class="row" style="margin-bottom:14px"><span class="dot ${c.installed ? 'ok' : 'bad'}"></span>
      <span>${c.installed ? `Gevonden: <code>${esc(c.path)}</code> · ${esc(c.version)}` : 'Claude Code niet gevonden' + (c.error ? ' — ' + esc(c.error) : '')}</span></div>
    ${c.installed ? '' : `<div class="hint" style="margin-bottom:14px"><strong>Installeren (eenmalig):</strong><br>1. Open PowerShell en voer uit: <code>irm https://claude.ai/install.ps1 | iex</code><br>2. Typ daarna <code>claude</code> en log in met je Claude-account (kies “Claude account with subscription”).<br>3. Klik hieronder op “Opnieuw zoeken”.</div>`}
    <div class="form"><div><label>Pad naar claude (optioneel)</label><input id="c-path" value="${esc(s.claudePath)}" placeholder="automatisch"></div>
      <div><label>Model (optioneel)</label><input id="c-model" value="${esc(s.claudeModel)}" placeholder="standaard, bijv. sonnet of opus"></div></div>
    <div class="row" style="margin-top:14px"><button class="btn ghost" id="c-find">Opnieuw zoeken</button><button class="btn" id="c-test">Koppeling testen</button><span id="c-out" class="small muted"></span></div>
  </div>
  <div class="card" style="margin-top:16px">
    <h2>E-mail</h2>
    <p class="sub">Verstuur vanaf je eigen mailbox. Gebruik bij Gmail/Outlook een <em>app-wachtwoord</em>. Wachtwoorden blijven lokaal op deze computer.</p>
    <div class="form">
      <div class="full"><h3 style="margin:4px 0 0">Versturen (SMTP)</h3></div>
      <div><label>SMTP-server</label><input id="smtp-host" value="${esc(s.smtp.host)}" placeholder="smtp.jouwprovider.nl"></div>
      <div><label>Poort</label><input id="smtp-port" type="number" value="${s.smtp.port}"></div>
      <div><label>Gebruiker</label><input id="smtp-user" value="${esc(s.smtp.user)}"></div>
      <div><label>Wachtwoord</label><input id="smtp-pass" type="password" value="${esc(s.smtp.pass)}"></div>
      <div><label>Afzenderadres</label><input id="smtp-from" value="${esc(s.smtp.from)}"></div>
      <div style="align-self:end"><label class="check"><input type="checkbox" id="smtp-secure" ${s.smtp.secure ? 'checked' : ''}> SSL (poort 465)</label></div>
      <div class="full"><h3 style="margin:10px 0 0">Antwoorden lezen (IMAP)</h3></div>
      <div><label>IMAP-server</label><input id="imap-host" value="${esc(s.imap.host)}" placeholder="imap.jouwprovider.nl"></div>
      <div><label>Poort</label><input id="imap-port" type="number" value="${s.imap.port}"></div>
      <div><label>Gebruiker</label><input id="imap-user" value="${esc(s.imap.user)}"></div>
      <div><label>Wachtwoord</label><input id="imap-pass" type="password" value="${esc(s.imap.pass)}"></div>
    </div>
    <div class="row" style="margin-top:14px"><button class="btn ghost" id="m-test">Verbinding testen</button><span id="m-out" class="small muted"></span></div>
  </div>
  <div class="card" style="margin-top:16px">
    <h2>Afzender &amp; autopilot</h2>
    <div class="form">
      <div><label>Bedrijfsnaam</label><input id="company" value="${esc(s.company)}"></div>
      <div><label>Afzendernaam</label><input id="senderName" value="${esc(s.senderName)}"></div>
      <div><label>Website</label><input id="website" value="${esc(s.website)}"></div>
      <div class="full"><label>Handtekening</label><textarea id="signature" style="min-height:130px">${esc(s.signature)}</textarea></div>
      <div class="full"><label>Afmeldregel (verplicht bij koude e-mail)</label><input id="optOut" value="${esc(s.optOut)}"></div>
      <div><label>Ronde elke (minuten)</label><input id="loopMinutes" type="number" min="5" value="${s.loopMinutes}"></div>
      <div><label>Max. concepten per dag</label><input id="dailyDraftLimit" type="number" value="${s.dailyDraftLimit}"></div>
      <div><label>Max. verzonden per dag</label><input id="dailySendLimit" type="number" value="${s.dailySendLimit}"></div>
      <div><label>Follow-up na (dagen)</label><input id="followUpDays" type="number" value="${s.followUpDays}"></div>
      <div><label>Websites lezen per ronde</label><input id="enrichPerCycle" type="number" value="${s.enrichPerCycle}"></div>
      <div style="align-self:end"><label class="check"><input type="checkbox" id="autoStartLoop" ${s.autoStartLoop ? 'checked' : ''}> Autopilot starten bij opstarten</label></div>
    </div>
  </div>
  <div class="row" style="margin-top:16px"><span class="small muted">Gegevens: <a href="#" id="open-data">${esc(S.dataDir)}</a></span><span class="spacer"></span><button class="btn" id="save-all">Alle instellingen opslaan</button></div>`;
  const collect = () => ({
    claudePath: $('#c-path').value, claudeModel: $('#c-model').value,
    smtp: { host: $('#smtp-host').value, port: $('#smtp-port').value, user: $('#smtp-user').value, pass: $('#smtp-pass').value, from: $('#smtp-from').value, secure: $('#smtp-secure').checked },
    imap: { host: $('#imap-host').value, port: $('#imap-port').value, user: $('#imap-user').value, pass: $('#imap-pass').value, secure: true },
    ...Object.fromEntries(['company', 'senderName', 'website', 'signature', 'optOut', 'loopMinutes', 'dailyDraftLimit', 'dailySendLimit', 'followUpDays', 'enrichPerCycle'].map(k => [k, $('#' + k).value])),
    autoStartLoop: $('#autoStartLoop').checked
  });
  const save = () => api('/api/settings', collect());
  $('#save-all').onclick = e => act(e.target, save, 'Instellingen opgeslagen');
  $('#c-find').onclick = e => act(e.target, async () => { await save(); await api('/api/claude/status', {}); renderSettings(el); });
  $('#c-test').onclick = e => act(e.target, async () => { await save(); $('#c-out').textContent = 'Claude denkt na…'; const r = await api('/api/claude/test', {}); $('#c-out').innerHTML = `✓ <strong>${esc(r.answer)}</strong> (${(r.ms / 1000).toFixed(1)} s)`; }, 'Claude Code werkt via je abonnement ✓')
    .then(r => r === undefined && ($('#c-out').textContent = ''));
  $('#m-test').onclick = e => act(e.target, async () => { await save(); const r = await api('/api/mail/test', {}); $('#m-out').textContent = `SMTP: ${r.smtp} · IMAP: ${r.imap}`; });
  $('#open-data').onclick = e => { e.preventDefault(); api('/api/open-data', {}); };
}

// ---------------- Drawer / algemeen ----------------
function openDrawer(html) { $('#drawer').innerHTML = `<button class="icon-btn" style="float:right" id="dr-x">✕</button>` + html; $('#drawer').classList.add('open'); $('#drawer-bg').classList.add('open'); $('#dr-x').onclick = closeDrawer; }
function closeDrawer() { $('#drawer').classList.remove('open'); $('#drawer-bg').classList.remove('open'); }
$('#drawer-bg').onclick = closeDrawer;
document.addEventListener('keydown', e => e.key === 'Escape' && closeDrawer());
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); closeDrawer(); go(g.dataset.go); } });
$$('#nav a').forEach(a => a.onclick = () => go(a.dataset.view));
$('#menu').onclick = () => $('#sidebar').classList.toggle('open');
$('#claude-chip').onclick = () => go('settings');
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (views[h] && h !== current) go(h); });
async function toggleLoop(btn) { await act(btn, () => api(S.agent.looping ? '/api/loop/stop' : '/api/loop/start', {}), S.agent.looping ? 'Autopilot gestopt' : 'Autopilot gestart'); }
$('#loop-toggle').onclick = e => toggleLoop(e.target);

(async () => {
  await refresh();
  if (S && !S.claude) api('/api/claude/status', {}).then(refresh).catch(() => {});
  const start = location.hash.slice(1);
  go(views[start] ? start : 'dashboard');
  setInterval(refresh, 3000);
})();
