// Clean AI Sales Agent: the "Clean" place in the dock. Daily report, quote
// requests, Dutch legal basis, Excel, back-ups and privacy, all through
// /api/clean (sellbird_clean.plugin). Uses app.js helpers: api, authFetch,
// downloadCsv, showToast, escHtml.

const CLEAN_LABELS = {
  bedrijven_gevonden: 'Nieuwe bedrijven',
  contacten_gevonden: 'Nieuwe contactpersonen',
  adressen_geverifieerd: 'Geverifieerde adressen',
  emails_verzonden: 'E-mails verzonden',
  wacht_op_goedkeuring: 'Wacht op uw goedkeuring',
  reacties_ontvangen: 'Reacties ontvangen',
  offerteaanvragen: 'Offerteaanvragen',
  afmeldingen: 'Afmeldingen',
  gesprekken_voor_u: 'Gesprekken voor u',
};

function cleanEmpty(text) {
  return '<p class="clean-empty">' + escHtml(text) + '</p>';
}

async function loadClean() {
  const [report, held, backups] = await Promise.all([
    api('/api/clean/rapport'), api('/api/clean/grondslag-nodig'), api('/api/clean/backups')]);
  renderCleanReport(report);
  renderCleanHeld(held);
  renderCleanBackups(backups);
}

function renderCleanReport(r) {
  const kpis = document.getElementById('clean-kpis');
  const quotes = document.getElementById('clean-quotes');
  const meetings = document.getElementById('clean-meetings');
  if (!r) {
    kpis.innerHTML = cleanEmpty('Het dagrapport kon niet worden geladen.');
    return;
  }
  kpis.innerHTML = '<div class="stats">' + Object.entries(CLEAN_LABELS).map(([k, label]) =>
    '<div class="stat"><span>' + escHtml(label) + '</span><div class="stat-main"><b class="v">' +
    escHtml(String((r.cijfers || {})[k] ?? 0)) + '</b></div></div>').join('') + '</div>';
  const q = r.offerteaanvragen || [];
  quotes.innerHTML = q.length ? q.map(x =>
    '<div class="clean-item"><div><b>' + escHtml(x.company || x.email) + '</b>' +
    '<span class="clean-sub">' + escHtml(x.email) + ' · ' + escHtml(x.at || '') + '</span>' +
    '<p class="clean-quote">' + escHtml((x.text || '').slice(0, 400)) + '</p></div>' +
    (x.prospect_id ? '<button type="button" class="btn btn-sm" data-brief="' + escHtml(x.prospect_id) +
      '">Afspraak voorbereiden</button>' : '') + '</div>').join('')
    : cleanEmpty('Geen offerteaanvragen in de afgelopen 24 uur.');
  const m = r.afspraken || [];
  meetings.innerHTML = m.length ? m.map(x =>
    '<div class="clean-item"><div><b>' + escHtml(x.company || x.email || '') + '</b>' +
    '<span class="clean-sub">' + escHtml([x.first_name, x.last_name].filter(Boolean).join(' ')) +
    ' · ' + escHtml(x.starts_at || 'tijd nog niet bekend') + '</span></div>' +
    '<button type="button" class="btn btn-sm" data-brief="' + escHtml(x.prospect_id) +
    '">Briefing</button></div>').join('')
    : cleanEmpty('Geen afspraken in de komende 7 dagen.');
}

function renderCleanHeld(h) {
  const box = document.getElementById('clean-held');
  const items = (h && h.items) || [];
  if (!items.length) {
    box.innerHTML = cleanEmpty('Geen e-mails die op een juridische grondslag wachten.');
    return;
  }
  const bases = h.bases || {};
  box.innerHTML = items.map(x =>
    '<div class="clean-item clean-held"><div><b>' + escHtml(x.company || x.to_email) + '</b>' +
    '<span class="clean-sub">' + escHtml(x.to_email) + ' · ' + escHtml(x.subject || '') + '</span>' +
    '<p class="clean-reason">' + escHtml((x.error || '').replace(/^NL-regels:\s*/, '')) + '</p></div>' +
    '<label class="clean-select"><span class="sr-only">Grondslag</span><select data-basis-for="' +
    escHtml(x.prospect_id) + '"><option value="">Grondslag kiezen…</option>' +
    Object.entries(bases).map(([k, v]) => '<option value="' + escHtml(k) + '">' + escHtml(v) + '</option>').join('') +
    '</select></label></div>').join('');
}

function renderCleanBackups(list) {
  const box = document.getElementById('clean-backups');
  if (!list || !list.length) {
    box.innerHTML = cleanEmpty('Nog geen back-ups. Er wordt elke dag automatisch één gemaakt.');
    return;
  }
  box.innerHTML = '<ul class="clean-list">' + list.slice(0, 10).map(b =>
    '<li><span class="mono">' + escHtml(b.name) + '</span><span class="clean-sub">' +
    (b.bytes / 1024).toFixed(0) + ' kB</span></li>').join('') + '</ul>' +
    (list.length > 10 ? '<p class="clean-sub">En nog ' + (list.length - 10) + ' oudere.</p>' : '');
}

async function cleanBriefing(pid) {
  const r = await authFetch('/api/clean/briefing/' + encodeURIComponent(pid));
  const dlg = document.getElementById('clean-dialog');
  document.getElementById('clean-dialog-title').textContent = 'Afspraakvoorbereiding';
  document.getElementById('clean-dialog-body').textContent =
    r.ok ? await r.text() : 'Deze contactpersoon is niet (meer) gevonden.';
  dlg.showModal();
}

async function cleanSetBasis(sel) {
  const basis = sel.value;
  if (!basis) return;
  const text = sel.options[sel.selectedIndex].textContent;
  if (!confirm('Vastleggen voor deze contactpersoon:\n\n' + text +
      '\n\nU bevestigt dat dit klopt. De e-mail gaat daarna pas weg als u hem zelf goedkeurt.')) {
    sel.value = '';
    return;
  }
  const r = await api('/api/clean/grondslag/' + encodeURIComponent(sel.dataset.basisFor), {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({basis})});
  showToast(r && r.success ? 'Grondslag vastgelegd. Keur de e-mail nu goed bij Uitgaand.' :
    (r && r.message) || 'Vastleggen is mislukt.', r && r.success ? 'success' : 'error');
  loadClean();
}

async function cleanImport() {
  const input = document.getElementById('clean-file');
  const file = input.files && input.files[0];
  const out = document.getElementById('clean-import-result');
  if (!file) { showToast('Kies eerst een .xlsx- of .csv-bestand.', 'error'); return; }
  const check = document.getElementById('clean-check').checked;
  const btn = document.getElementById('clean-import-btn');
  btn.disabled = true;
  out.textContent = 'Bezig met importeren…';
  try {
    const r = await api('/api/clean/import?filename=' + encodeURIComponent(file.name) + '&check=' + check,
      {method: 'POST', body: await file.arrayBuffer()});
    if (!r || !r.success) {
      out.textContent = (r && r.message) || 'Importeren is mislukt.';
      return;
    }
    out.textContent = r.added + ' van ' + r.rows + ' toegevoegd; ' + r.already_here + ' stonden er al, ' +
      r.never_email + ' op de nooit-mailen-lijst, ' + r.invalid + ' ongeldig. Niemand is gemaild.' +
      (r.problems.length ? ' Overgeslagen: ' + r.problems.join('; ') : '');
    input.value = '';
    loadClean();
  } finally {
    btn.disabled = false;
  }
}

async function cleanBackup(btn) {
  btn.disabled = true;
  const r = await api('/api/clean/backup', {method: 'POST'});
  btn.disabled = false;
  showToast(r && r.success ? 'Back-up gemaakt: ' + r.name : 'Back-up maken is mislukt.', r && r.success ? 'success' : 'error');
  loadClean();
}

async function cleanCleanup() {
  const probe = await api('/api/clean/opschonen', {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({dry_run: true})});
  const n = probe ? probe.would_remove : 0;
  if (!n) { showToast('Er zijn geen ongeldige, nooit gemailde contacten.', 'info'); return; }
  if (!confirm(n + ' contactpersonen met een ongeldig e-mailadres (nooit gemaild) verwijderen?')) return;
  const r = await api('/api/clean/opschonen', {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({dry_run: false})});
  showToast(r ? r.removed + ' verwijderd.' : 'Opschonen is mislukt.', r ? 'success' : 'error');
}

async function cleanForget() {
  const field = document.getElementById('clean-forget');
  const email = field.value.trim();
  if (!email.includes('@')) { showToast('Vul een e-mailadres in.', 'error'); return; }
  if (!confirm('Alle gegevens van ' + email + ' definitief wissen en het adres op de nooit-mailen-lijst zetten?')) return;
  const r = await api('/api/clean/vergeet', {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email})});
  showToast(r && r.success ? r.removed + ' contactpersoon gewist; het adres wordt nooit meer gemaild.' :
    (r && r.message) || 'Wissen is mislukt.', r && r.success ? 'success' : 'error');
  if (r && r.success) field.value = '';
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-brief]');
  if (b) cleanBriefing(b.dataset.brief);
});
document.addEventListener('change', e => {
  if (e.target.matches('select[data-basis-for]')) cleanSetBasis(e.target);
});
