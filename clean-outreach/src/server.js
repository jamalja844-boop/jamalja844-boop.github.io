'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const db = require('./db');
const claude = require('./claude');
const agent = require('./agent');
const web = require('./web');
const mail = require('./mail');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const MASK = '••••••••';
let claudeStatus = null;

db.load();

function maskedSettings() {
  const s = JSON.parse(JSON.stringify(db.get().settings));
  if (s.smtp.pass) s.smtp.pass = MASK;
  if (s.imap.pass) s.imap.pass = MASK;
  return s;
}

function stats() {
  const d = db.get();
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const k = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    days.push({ day: k, ...(d.counters[k] || {}) });
  }
  const by = s => d.prospects.filter(p => p.status === s).length;
  return {
    prospects: d.prospects.length, read: d.prospects.filter(p => p.summary).length,
    waiting: d.drafts.filter(x => x.status === 'wacht').length,
    sent: d.drafts.filter(x => x.status === 'verstuurd').length,
    replies: d.replies.length, interested: by('geïnteresseerd'), unsubscribed: by('afgemeld'),
    today: d.counters[db.today()] || {}, days
  };
}

const routes = {
  'GET /api/state': () => {
    const d = db.get();
    return {
      settings: maskedSettings(), brief: d.brief, stats: stats(), prospects: d.prospects,
      drafts: d.drafts.slice(0, 300), replies: d.replies.slice(0, 200), log: d.log.slice(0, 150),
      agent: { ...agent.state, loopTimer: undefined, looping: !!agent.state.loopTimer, claudeBusy: claude.isBusy() },
      claude: claudeStatus, categories: Object.fromEntries(Object.entries(web.CATEGORIES).map(([k, v]) => [k, v.label])),
      dataDir: db.DATA_DIR
    };
  },
  'POST /api/settings': (b) => {
    const s = db.get().settings;
    for (const k of Object.keys(s)) {
      if (b[k] === undefined) continue;
      if (k === 'smtp' || k === 'imap') {
        const n = { ...s[k], ...b[k] };
        if (b[k].pass === MASK) n.pass = s[k].pass;
        n.port = +n.port; n.secure = !!n.secure;
        s[k] = n;
      } else if (typeof s[k] === 'number') s[k] = Math.max(0, +b[k] || 0);
      else if (typeof s[k] === 'boolean') s[k] = !!b[k];
      else s[k] = String(b[k]);
    }
    db.saveNow(); claudeStatus = null;
    return { ok: true };
  },
  'POST /api/claude/status': async () => (claudeStatus = await claude.status()),
  'POST /api/claude/test': async () => {
    const t = Date.now();
    const answer = await claude.ask('Antwoord met precies één korte Nederlandse zin dat de koppeling werkt.', { timeoutMs: 120000 });
    return { answer: answer.trim(), ms: Date.now() - t };
  },
  'POST /api/brief/train': (b) => agent.trainBrief(b.url),
  'POST /api/brief': (b) => { const br = db.get().brief; br.profile = String(b.profile || ''); br.trainedAt = br.trainedAt || new Date().toISOString(); db.save(); return br; },
  'POST /api/search': (b) => agent.search(b),
  'POST /api/prospects/add': (b) => ({ added: agent.addProspects(b.items || []) }),
  'POST /api/prospects/manual': (b) => {
    if (!b.name) throw new Error('Naam is verplicht');
    let w = String(b.website || '').trim(); if (w && !/^https?:/i.test(w)) w = 'https://' + w;
    return { added: agent.addProspects([{ name: b.name, website: w, email: b.email, phone: b.phone, address: b.address, category: b.category || 'Handmatig', osmId: 'manual/' + db.id() }]) };
  },
  'POST /api/prospects/:id/enrich': (b, id) => agent.enrich(id),
  'POST /api/prospects/:id/draft': (b, id) => agent.draftEmail(id, { followUp: !!b.followUp }),
  'POST /api/prospects/:id/update': (b, id) => {
    const p = db.get().prospects.find(x => x.id === id); if (!p) throw new Error('Niet gevonden');
    for (const k of ['email', 'status', 'notes', 'contact', 'phone']) if (b[k] !== undefined) p[k] = String(b[k]);
    db.save(); return p;
  },
  'POST /api/prospects/:id/delete': (b, id) => {
    const d = db.get(); d.prospects = d.prospects.filter(p => p.id !== id);
    d.drafts = d.drafts.filter(x => x.prospectId !== id || x.status === 'verstuurd'); db.save(); return { ok: true };
  },
  'POST /api/drafts/:id/approve': (b, id) => agent.approveDraft(id, b),
  'POST /api/drafts/:id/save': (b, id) => {
    const x = db.get().drafts.find(d => d.id === id); if (!x) throw new Error('Niet gevonden');
    for (const k of ['to', 'subject', 'body']) if (b[k] !== undefined) x[k] = String(b[k]);
    db.save(); return x;
  },
  'POST /api/drafts/:id/reject': (b, id) => {
    const x = db.get().drafts.find(d => d.id === id); if (!x) throw new Error('Niet gevonden');
    x.status = 'afgewezen'; const p = db.get().prospects.find(p => p.id === x.prospectId);
    if (p && p.status === 'concept') p.status = 'gelezen';
    db.save(); db.log('draft', 'Concept afgewezen: ' + x.subject); return x;
  },
  'POST /api/loop/start': () => { agent.startLoop(); return { ok: true }; },
  'POST /api/loop/stop': () => { agent.stopLoop(); return { ok: true }; },
  'POST /api/loop/run': () => { agent.runCycle().catch(e => db.log('error', e.message)); return { started: true }; },
  'POST /api/replies/check': async () => ({ found: await agent.checkReplies() }),
  'POST /api/mail/test': async () => {
    const r = {};
    try { await mail.verifySmtp(); r.smtp = 'OK'; } catch (e) { r.smtp = e.message; }
    try { await mail.verifyImap(); r.imap = 'OK'; } catch (e) { r.imap = e.message; }
    return r;
  },
  'POST /api/open-data': () => { openPath(db.DATA_DIR); return { ok: true }; }
};

function match(method, url) {
  const key = `${method} ${url}`;
  if (routes[key]) return [routes[key]];
  const m = url.match(/^\/api\/(prospects|drafts)\/([a-z0-9]+)\/([a-z]+)$/);
  if (m) { const r = routes[`${method} /api/${m[1]}/:id/${m[3]}`]; if (r) return [r, m[2]]; }
  return null;
}

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  // Alleen lokaal: blokkeer DNS-rebinding en verzoeken van andere websites.
  const host = (req.headers.host || '').split(':')[0];
  if (!['127.0.0.1', 'localhost'].includes(host)) return send(res, 403, { error: 'Alleen lokaal toegankelijk' });
  const url = req.url.split('?')[0];
  if (url.startsWith('/api/')) {
    if (req.method === 'POST' && req.headers['x-clean-outreach'] !== '1') return send(res, 403, { error: 'Ongeldig verzoek' });
    const hit = match(req.method, url);
    if (!hit) return send(res, 404, { error: 'Niet gevonden' });
    let body = '';
    req.on('data', c => { body += c; if (body.length > 2e6) req.destroy(); });
    req.on('end', async () => {
      try {
        const data = body ? JSON.parse(body) : {};
        send(res, 200, (await hit[0](data, hit[1])) ?? { ok: true });
      } catch (e) { send(res, 400, { error: e.message || String(e) }); }
    });
    return;
  }
  const file = path.normalize(path.join(PUBLIC, url === '/' ? 'index.html' : url));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Verboden', 'text/plain');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Niet gevonden', 'text/plain');
    send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream');
  });
});

function openPath(p) {
  const cmd = process.platform === 'win32' ? `start "" "${p}"` : process.platform === 'darwin' ? `open "${p}"` : `xdg-open "${p}"`;
  exec(cmd, () => {});
}

function listen(port, tries = 10) {
  server.once('error', e => {
    if (e.code === 'EADDRINUSE' && tries > 0) return listen(port + 1, tries - 1);
    console.error(e); process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`;
    console.log('\n  Clean Outreach draait op ' + url);
    console.log('  Gegevens: ' + db.DATA_DIR);
    console.log('  Sluit dit venster om de app te stoppen.\n');
    if (!process.env.NO_BROWSER) openPath(url);
    claude.status().then(s => { claudeStatus = s; }).catch(() => {});
    if (db.get().settings.autoStartLoop) agent.startLoop();
  });
}

process.on('SIGINT', () => { db.saveNow(); process.exit(0); });
process.on('uncaughtException', e => { console.error(e); db.log('error', 'Onverwachte fout: ' + e.message); });
listen(+process.env.PORT || 5555);
