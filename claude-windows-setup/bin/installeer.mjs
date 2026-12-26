// Hoofdprogramma: installeert connectors en Skills op gebruikersniveau, test alles en maakt een rapport.
// Wordt gestart door installeren.ps1, dat eerst de programma's controleert en een back-up maakt.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { configuratie, kort, leesJson, maskeer, programma, voerUit, win } from './hulp.mjs';
import { testHttp, testStdio } from './mcp-test.mjs';
import { maakRapport } from './rapport.mjs';

const BIN = path.dirname(fileURLToPath(import.meta.url));
const PAKKET = path.dirname(BIN);
const G = leesJson(path.join(BIN, 'gegevens.json'));
const C = configuratie();
const vlag = (n) => process.argv.includes(`--${n}`);
const waarde = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const ALLEEN = vlag('alleen-controleren');
const INTERACTIEF = process.stdin.isTTY && process.stdout.isTTY;

const stap = (t) => console.log(`\n== ${t} ==`);
const ok = (t) => console.log(`  [OK]    ${t}`);
const let_op = (t) => { console.log(`  [LET OP] ${t}`); R.aandacht.push(t); };
const mis = (t) => { console.log(`  [FOUT]  ${t}`); R.fouten.push(t); };
const R = { versie: G.versie, datum: new Date().toISOString(), alleenControleren: ALLEEN, computer: {}, programmas: [], backup: null, connectors: [], plugins: [], skills: [], bestaand: {}, aandacht: [], fouten: [], locaties: { mcp: C.json, skills: C.skills, setup: C.setup } };

async function vraagJa(tekst) {
  if (!INTERACTIEF) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try { return /^(j|ja|y)$/i.test((await rl.question(`  ${tekst} [J/N] `)).trim()); } finally { rl.close(); }
}

// ---------- Inventarisatie ----------
function past(server, herken) {
  const args = [server.command, ...(server.args || [])].filter(Boolean).join(' ');
  let host = ''; try { host = new URL(server.url).hostname; } catch { /* geen url */ }
  return herken.hosts.includes(host) || herken.args.some((a) => args.includes(a));
}

async function lijstPlugins() {
  const r = await voerUit('claude', ['plugin', 'list', '--json'], { tijd: 60 });
  try { return JSON.parse(r.uit.slice(r.uit.indexOf('['))); } catch { return []; }
}

async function inventaris() {
  const cj = leesJson(C.json, {});
  const plugins = await lijstPlugins();
  const gevonden = {};
  for (const c of G.connectors) {
    const g = (gevonden[c.id] = { gebruiker: null, plugin: null, pluginUit: null, projecten: [] });
    for (const [naam, s] of Object.entries(cj.mcpServers || {})) if (past(s, c.herken)) g.gebruiker = naam;
    for (const p of plugins) {
      for (const [naam, s] of Object.entries(p.mcpServers || {})) {
        if (!past(s, c.herken)) continue;
        if (p.enabled) g.plugin = { id: p.id, naam: `plugin:${p.mcpServerNamespace || p.id.split('@')[0]}:${naam}` };
        else g.pluginUit = p.id;
      }
    }
    for (const [map, p] of Object.entries(cj.projects || {})) if (Object.values(p.mcpServers || {}).some((s) => past(s, c.herken))) g.projecten.push(map);
  }
  const vertrouwd = Object.entries(cj.projects || {}).filter(([m, p]) => p.hasTrustDialogAccepted && fs.existsSync(m)).map(([m]) => m);
  return { gevonden, plugins, vertrouwd, servers: Object.keys(cj.mcpServers || {}) };
}

// Start Claude in een gloednieuwe, lege map. "/context" is een lokale opdracht: geen modelaanroep en geen kosten.
async function nieuwProject() {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-nieuw-project-'));
  try {
    const basis = ['-p', '/context', '--output-format', 'stream-json', '--verbose'];
    let r = await voerUit('claude', [...basis, '--no-session-persistence'], { tijd: 120, cwd: map });
    if (/unknown option/i.test(r.fout + r.uit)) r = await voerUit('claude', basis, { tijd: 120, cwd: map });
    for (const regel of r.uit.split('\n')) {
      let d; try { d = JSON.parse(regel); } catch { continue; }
      if (d.type === 'system' && d.subtype === 'init') return { skills: d.skills || [], mcp: d.mcp_servers || [], plugins: d.plugins || [], versie: d.claude_code_version };
    }
    return { fout: kort(r) };
  } finally { fs.rmSync(map, { recursive: true, force: true }); }
}

async function status(naam, map) {
  const r = await voerUit('claude', ['mcp', 'get', naam], { tijd: 60, cwd: map || os.tmpdir() });
  const m = /Status:\s*(.+)/i.exec(r.uit);
  const t = m ? m[1] : '';
  if (/not checked|pending approval/i.test(t)) return 'niet gecontroleerd';
  if (/needs? auth/i.test(t)) return 'aanmelden nodig';
  if (/connected/i.test(t) && !/not connected|fail/i.test(t)) return 'verbonden';
  return t ? 'fout' : 'onbekend';
}

// ---------- Connectors ----------
async function installeerPlugin(id) {
  const m = await voerUit('claude', ['plugin', 'marketplace', 'list', '--json'], { tijd: 60 });
  if (!m.uit.includes(`"${G.marketplace.naam}"`)) {
    const a = await voerUit('claude', ['plugin', 'marketplace', 'add', G.marketplace.bron], { tijd: 180 });
    if (a.code !== 0) return `marketplace toevoegen mislukt: ${kort(a)}`;
  }
  let r = await voerUit('claude', ['plugin', 'install', id, '--scope', 'user'], { tijd: 240 });
  if (r.code !== 0) {
    await voerUit('claude', ['plugin', 'marketplace', 'update', G.marketplace.naam], { tijd: 180 });
    r = await voerUit('claude', ['plugin', 'install', id, '--scope', 'user'], { tijd: 240 });
  }
  return r.code === 0 ? null : kort(r);
}

async function installeerConnector(c, inv, project) {
  const g = inv.gevonden[c.id];
  const res = { id: c.id, titel: c.titel, geinstalleerd: false, status: 'onbekend', naam: null, wijze: '', testen: [], aanmelden: c.aanmelden, kosten: c.kosten, prijzen: c.prijzen, voorbeeld: c.voorbeeld, locatie: '' };
  R.connectors.push(res);
  if (g.projecten.length) let_op(`${c.titel}: staat ook in ${g.projecten.length} losse project(en). Die instelling is niet gewijzigd en gaat daar voor.`);
  const viaAccount = (project.mcp || []).find((m) => /^claude\.ai /i.test(m.name) && c.herken.namen.some((n) => m.name.toLowerCase().includes(n)));

  if (g.gebruiker || g.plugin) {
    res.naam = g.gebruiker || g.plugin.naam; res.geinstalleerd = true;
    res.wijze = g.gebruiker ? 'MCP-server op gebruikersniveau (bestond al)' : `plugin ${g.plugin.id} (bestond al)`;
    if (g.gebruiker && g.plugin) let_op(`${c.titel} staat dubbel ingesteld: als server "${g.gebruiker}" en als plugin ${g.plugin.id}. Beide zijn behouden; schakel er zelf een uit via /mcp of /plugin.`);
    ok(`${c.titel}: al aanwezig als ${res.naam}, niet opnieuw geïnstalleerd`);
  } else if (viaAccount) {
    res.naam = viaAccount.name; res.geinstalleerd = true; res.wijze = 'connector in je Claude-account (bestond al)';
    ok(`${c.titel}: al beschikbaar via je Claude-account, niet dubbel geïnstalleerd`);
  } else if (ALLEEN) {
    console.log(`  [--]    ${c.titel}: nog niet geïnstalleerd`); return res;
  } else if (c.soort === 'plugin') {
    const f = g.pluginUit ? await voerUit('claude', ['plugin', 'enable', g.pluginUit, '--scope', 'user'], { tijd: 60 }).then((r) => (r.code === 0 ? null : kort(r))) : await installeerPlugin(c.plugin);
    if (f) { mis(`${c.titel}: installatie mislukt (${f})`); return res; }
    res.naam = c.naam; res.wijze = `officiële plugin ${c.plugin}`;
  } else {
    if (inv.servers.includes(c.naam)) { mis(`${c.titel}: de naam "${c.naam}" is al in gebruik door een andere server. Niets overschreven.`); return res; }
    const r = await voerUit('claude', ['mcp', 'add', '--scope', 'user', '--transport', 'http', c.naam, c.url], { tijd: 60 });
    if (r.code !== 0 || leesJson(C.json, {}).mcpServers?.[c.naam]?.url !== c.url) { mis(`${c.titel}: installatie mislukt (${kort(r)})`); return res; }
    res.naam = c.naam; res.wijze = 'officiële MCP-server op gebruikersniveau';
  }
  if (!res.geinstalleerd) { res.geinstalleerd = true; ok(`${c.titel}: geïnstalleerd (${res.wijze})`); }
  res.locatie = /plugin/.test(res.wijze) ? path.join(C.map, 'plugins') : /account/.test(res.wijze) ? 'claude.ai (Instellingen, Connectors)' : C.json;
  return res;
}

async function testConnector(c, res, inv) {
  if (!res.geinstalleerd) return;
  const noteer = (naam, goed, melding) => { res.testen.push({ naam, goed, melding }); (goed ? ok : mis)(`${c.titel}: ${goed ? '' : 'NIET geslaagd: '}${naam}${melding ? ` (${melding})` : ''}`); };
  if (c.id === 'playwright') {
    const site = http.createServer((q, a) => a.end('<!doctype html><html lang="nl"><title>Clean testpagina</title><h1>Lokale test</h1><button>Klik</button></html>'));
    await new Promise((k) => site.listen(0, '127.0.0.1', k));
    const url = `http://127.0.0.1:${site.address().port}/`;
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-playwright-')); // hier komen de tijdelijke testbestanden
    const t = await testStdio({ programma: 'npx', cwd: map, args: ['-y', '@playwright/mcp@latest', '--headless', '--isolated'], tijd: 240, aanroepen: [{ tool: 'browser_navigate', invoer: { url }, verwacht: 'Clean testpagina' }, { tool: 'browser_snapshot', verwacht: 'Lokale test' }, { tool: 'browser_close' }] });
    site.close();
    try { fs.rmSync(map, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* Windows ruimt de tijdelijke map later op */ }
    noteer('echte browser opent een lokale testpagina', t.ok, t.ok ? `${t.tools} tools` : t.melding);
    // De plugin zelf laten starten door Claude; dat mag alleen vanuit een map die de gebruiker al vertrouwt.
    res.status = inv.vertrouwd.length ? await status(res.naam, inv.vertrouwd[0]) : 'niet gecontroleerd';
    if (res.status === 'fout' && t.ok && win && !ALLEEN && res.naam === c.naam) {
      let_op('Playwright: de plugin start niet op deze computer. Overgestapt op de officiële MCP-server met Windows-opstart.');
      await voerUit('claude', ['plugin', 'disable', c.plugin, '--scope', 'user'], { tijd: 60 });
      const r = await voerUit('claude', ['mcp', 'add', '--scope', 'user', 'playwright', '--', 'cmd', '/c', 'npx', '-y', '@playwright/mcp@latest'], { tijd: 60 });
      if (r.code === 0) { res.naam = 'playwright'; res.wijze = 'officiële MCP-server op gebruikersniveau'; res.locatie = C.json; res.status = await status('playwright', inv.vertrouwd[0]); } else mis(`Playwright: omschakelen mislukt (${kort(r)})`);
    }
    if (res.status === 'niet gecontroleerd' && t.ok) res.status = 'klaar voor gebruik';
    return;
  }
  let t;
  if (!/account/.test(res.wijze)) {
    t = await testHttp({ url: c.url });
    noteer('officiële server bereikbaar', t.ok, t.ok ? (t.status === 'aanmelden nodig' ? 'vraagt terecht om aanmelding' : t.status) : t.melding);
  }
  res.status = await status(res.naam);
  if (res.status === 'fout' && t?.status === 'aanmelden nodig') res.status = 'aanmelden nodig';
}

// ---------- Skills ----------
const hash = (b) => crypto.createHash('sha256').update(fs.readFileSync(b)).digest('hex');
function bestanden(map, basis = map) {
  return fs.readdirSync(map, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(map, d.name);
    return d.isDirectory() ? bestanden(p, basis) : [path.relative(basis, p).split(path.sep).join('/')];
  }).sort();
}
const vingerafdruk = (map) => Object.fromEntries(bestanden(map).map((b) => [b, hash(path.join(map, b))]));
const gelijk = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function plaatsSkill(naam, bron, manifest) {
  const doel = path.join(C.skills, naam);
  const nieuw = vingerafdruk(bron);
  const oud = manifest.skills[naam];
  if (fs.existsSync(doel)) {
    const nu = vingerafdruk(doel);
    if (gelijk(nu, nieuw)) { manifest.skills[naam] = nieuw; return 'actueel'; }
    if (!oud) return 'naam bezet';
    if (!gelijk(nu, oud)) return 'eigen aanpassingen';
  }
  for (const b of Object.keys(nieuw)) {
    const p = path.join(doel, b);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.copyFileSync(path.join(bron, b), p);
  }
  for (const b of Object.keys(oud || {})) if (!nieuw[b]) fs.rmSync(path.join(doel, b), { force: true });
  if (!gelijk(vingerafdruk(doel), nieuw)) return 'kopie onjuist';
  manifest.skills[naam] = nieuw;
  return oud ? 'bijgewerkt' : 'geïnstalleerd';
}

async function haalOfficieel(namen) {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'anthropic-skills-'));
  const git = (...a) => voerUit('git', ['-C', map, ...a], { tijd: 240, env: { GIT_TERMINAL_PROMPT: '0' } });
  // Een vaste commit ophalen: Git controleert zelf dat de inhoud exact bij deze commit hoort.
  for (const a of [['init', '-q'], ['fetch', '-q', '--depth', '1', G.officieleSkills.bron, G.officieleSkills.commit], ['checkout', '-q', 'FETCH_HEAD', '--', ...namen.map((n) => `skills/${n}`)]]) {
    const r = await git(...a);
    if (r.code !== 0) return { map, fout: kort(r) };
  }
  return { map };
}

async function installeerSkills(project) {
  const manifestPad = path.join(C.setup, 'manifest.json');
  const manifest = leesJson(manifestPad, { skills: {} });
  const eigen = Object.keys(G.skills).filter((n) => !G.officieleSkills.skills.includes(n));
  const plaats = (naam, bron) => {
    let r; try { r = plaatsSkill(naam, bron, manifest); } catch (e) { r = `fout: ${maskeer(e.message)}`; }
    const goed = ['geïnstalleerd', 'actueel', 'bijgewerkt'].includes(r);
    if (goed) ok(`${naam}: ${r}`);
    else if (r === 'eigen aanpassingen') let_op(`Skill ${naam}: je hebt deze zelf aangepast. Jouw versie is behouden.`);
    else if (r === 'naam bezet') let_op(`Skill ${naam}: er bestaat al een andere Skill met deze naam. Die is behouden.`);
    else mis(`Skill ${naam}: ${r}`);
    R.skills.push({ naam, resultaat: r, geinstalleerd: goed || r === 'eigen aanpassingen' });
  };
  if (!ALLEEN) fs.mkdirSync(C.skills, { recursive: true });
  for (const n of eigen) {
    if (!ALLEEN) { plaats(n, path.join(PAKKET, 'skills', n)); continue; }
    const doel = path.join(C.skills, n), er = fs.existsSync(path.join(doel, 'SKILL.md'));
    const zelfde = er && gelijk(vingerafdruk(doel), vingerafdruk(path.join(PAKKET, 'skills', n)));
    R.skills.push({ naam: n, resultaat: !er ? 'ontbreekt' : zelfde ? 'actueel' : manifest.skills[n] ? 'andere versie' : 'andere Skill met deze naam', geinstalleerd: er && (zelfde || !!manifest.skills[n]) });
  }
  const elders = (n) => (project.skills || []).find((s) => s === n || s.endsWith(`:${n}`));
  const nodig = [];
  for (const n of G.officieleSkills.skills) {
    const hier = fs.existsSync(path.join(C.skills, n, 'SKILL.md'));
    if (!hier && elders(n)) { ok(`${n}: al beschikbaar via je Claude-account`); R.skills.push({ naam: n, resultaat: 'via account', geinstalleerd: true }); }
    else if (ALLEEN) R.skills.push({ naam: n, resultaat: hier ? 'aanwezig' : 'ontbreekt', geinstalleerd: hier });
    else nodig.push(n);
  }
  if (nodig.length) {
    const { map, fout } = await haalOfficieel(nodig);
    if (fout) { for (const n of nodig) { mis(`Skill ${n}: ophalen bij Anthropic mislukt (${fout})`); R.skills.push({ naam: n, resultaat: 'ophalen mislukt', geinstalleerd: false }); } }
    else for (const n of nodig) plaats(n, path.join(map, 'skills', n));
    fs.rmSync(map, { recursive: true, force: true });
  }
  if (!ALLEEN) fs.writeFileSync(manifestPad, JSON.stringify({ ...manifest, versie: G.versie }, null, 2));
}

async function vindPython() {
  for (const [naam, vast] of [['py', ['-3']], ['python', []], ['python3', []]]) {
    if (!programma(naam)) continue;
    const r = await voerUit(naam, [...vast, '--version'], { tijd: 20 });
    if (/Python 3\.\d+/.test(r.uit + r.fout)) return (args, o) => voerUit(naam, [...vast, ...args], o);
  }
  return null;
}

async function onderdelen() {
  // playwright-core voor de formuliertest; gebruikt de Chrome of Edge die al op de computer staat.
  const pakket = path.join(C.setup, 'package.json');
  if (leesJson(path.join(C.setup, 'node_modules', 'playwright-core', 'package.json'))?.version !== G.playwrightCore) {
    if (!fs.existsSync(pakket)) fs.writeFileSync(pakket, JSON.stringify({ name: 'clean-setup', private: true }, null, 2));
    const r = await voerUit('npm', ['install', '--no-audit', '--no-fund', '--save-exact', `playwright-core@${G.playwrightCore}`], { cwd: C.setup, tijd: 240 });
    if (r.code === 0) ok(`playwright-core ${G.playwrightCore} geplaatst`); else mis(`playwright-core installeren mislukt (${kort(r)})`);
  } else ok(`playwright-core ${G.playwrightCore} aanwezig`);
  // Python-onderdeel voor de officiële Skill webapp-testing.
  if (vlag('zonder-python') || !R.skills.find((s) => s.naam === 'webapp-testing' && s.geinstalleerd)) return;
  R.webappTesting = false;
  const python = await vindPython();
  if (!python) { let_op('Skill webapp-testing: Python ontbreekt, daarom werkt deze Skill nog niet.'); return; }
  const proef = ['-c', 'from playwright.sync_api import sync_playwright as s\nwith s() as p:\n b=p.chromium.launch(); g=b.new_page(); g.set_content("<title>ok</title>"); print("titel", g.title()); b.close()'];
  let r = await python(proef, { tijd: 60 });
  if (!r.uit.includes('titel ok')) {
    console.log('  [..]    Python-onderdeel en testbrowser voor webapp-testing ophalen (kan enkele minuten duren)');
    const p = await python(['-m', 'pip', 'install', '--user', '--disable-pip-version-check', '-q', 'playwright'], { tijd: 400 });
    if (p.code === 0) await python(['-m', 'playwright', 'install', 'chromium'], { tijd: 900 });
    r = await python(proef, { tijd: 90 });
    if (!r.uit.includes('titel ok')) { let_op(`Skill webapp-testing: Python-onderdeel werkt nog niet (${kort(p.code === 0 ? r : p)})`); return; }
  }
  R.webappTesting = true; ok('webapp-testing: Python-testbrowser werkt');
}

async function testSkills() {
  const v = await voerUit('claude', ['plugin', 'validate', path.join(PAKKET, 'skills')], { tijd: 60 });
  const geldig = v.code === 0;
  (geldig ? ok : mis)(`SKILL.md-bestanden ${geldig ? 'geldig volgens Claude Code' : `ongeldig: ${kort(v)}`}`);
  const p = await nieuwProject();
  if (p.fout) let_op(`Beschikbaarheid in een nieuw project kon niet worden gecontroleerd (${p.fout})`);
  for (const s of R.skills) {
    const g = G.skills[s.naam];
    s.testen = [];
    if (!s.geinstalleerd) continue;
    if (!p.fout) s.testen.push({ naam: 'beschikbaar in nieuw project', goed: p.skills.some((n) => n === s.naam || n.endsWith(`:${s.naam}`)) });
    if (!G.officieleSkills.skills.includes(s.naam)) s.testen.push({ naam: 'SKILL.md geldig', goed: geldig });
    if (g.zelftest) {
      const r = await voerUit('node', [path.join(C.skills, s.naam, g.zelftest), '--zelftest'], { tijd: 180 });
      s.testen.push({ naam: 'zelftest van het script', goed: r.code === 0, melding: r.code === 0 ? '' : kort(r) });
    }
    if (s.naam === 'webapp-testing' && R.webappTesting !== undefined) s.testen.push({ naam: 'testbrowser werkt', goed: R.webappTesting });
    const fout = s.testen.filter((t) => !t.goed && t.naam !== 'testbrowser werkt'); // staat al bij de onderdelen
    if (fout.length) mis(`Skill ${s.naam}: ${fout.map((t) => `${t.naam}${t.melding ? ` (${t.melding})` : ''}`).join(', ')} niet geslaagd`);
  }
  const goed = R.skills.filter((s) => s.geinstalleerd && s.testen.length && s.testen.every((t) => t.goed)).length;
  ok(`${goed} van ${R.skills.length} Skills geslaagd voor alle controles`);
}

// ---------- Aanmelden en functietest ----------
async function aanmelden() {
  const open = G.connectors.map((c) => [c, R.connectors.find((r) => r.id === c.id)]).filter(([, r]) => r?.geinstalleerd && r.status === 'aanmelden nodig' && !/account/.test(r.wijze));
  if (!open.length || ALLEEN || vlag('zonder-login') || !INTERACTIEF) return;
  stap('Aanmelden');
  console.log('  Je meldt je aan in je eigen browser. Kies nergens een betaald abonnement zonder dat je dat wilt.');
  for (const [c, r] of open) {
    console.log(`\n  ${c.titel}: ${c.aanmelden}\n  Kosten: ${c.kosten}`);
    if (!await vraagJa('Nu aanmelden?')) continue;
    const l = await voerUit('claude', ['mcp', 'login', r.naam], { interactief: true, tijd: 600 });
    if (l.code !== 0) let_op(`${c.titel}: aanmelden niet afgerond. Alternatief: start claude, typ /mcp, kies ${r.naam} en dan Authenticate.`);
    r.status = await status(r.naam);
    (r.status === 'verbonden' ? ok : let_op)(`${c.titel}: ${r.status}`);
  }
}

export function leesFunctietest(uit, tool) {
  let id = null, goed = null;
  for (const regel of uit.split('\n')) {
    let d; try { d = JSON.parse(regel); } catch { continue; }
    for (const b of (Array.isArray(d.message?.content) ? d.message.content : [])) {
      if (b.type === 'tool_use' && b.name === tool) id = b.id;
      if (b.type === 'tool_result' && b.tool_use_id === id) goed = !b.is_error;
    }
  }
  return goed;
}

async function functietest() {
  const klaar = G.connectors.filter((c) => c.functietest && R.connectors.some((r) => r.id === c.id && r.status === 'verbonden' && r.naam === c.naam));
  if (!klaar.length || ALLEEN || vlag('zonder-functietest')) return;
  stap('Functietest via Claude');
  console.log('  Claude roept per verbonden connector een ongevaarlijke leesfunctie aan. Dit gebruikt een klein beetje van je Claude-tegoed.');
  for (const c of klaar) console.log(`    - ${c.titel}: extra kosten ${c.functietest.kosten}`);
  if (!vlag('functietest') && !await vraagJa('Functietest uitvoeren?')) return;
  for (const c of klaar) {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-functietest-'));
    const r = await voerUit('claude', ['-p', c.functietest.opdracht, '--model', 'haiku', '--max-turns', '4', '--permission-mode', 'default', '--tools', 'ToolSearch', '--allowedTools', c.functietest.tool, '--output-format', 'stream-json', '--verbose', '--no-session-persistence'], { cwd: map, tijd: 150 });
    fs.rmSync(map, { recursive: true, force: true });
    const goed = leesFunctietest(r.uit, c.functietest.tool) === true;
    R.connectors.find((x) => x.id === c.id).testen.push({ naam: 'leesfunctie aangeroepen via Claude', goed });
    (goed ? ok : let_op)(`${c.titel}: leesfunctie ${goed ? 'werkt' : 'gaf geen geldig antwoord'}`);
  }
}

// ---------- Verloop ----------
async function hoofd() {
  const begin = waarde('start') ? leesJson(waarde('start'), {}) : {};
  Object.assign(R, { computer: begin.computer || { systeem: `${os.type()} ${os.release()}` }, programmas: begin.programmas?.value || begin.programmas || [], backup: begin.backup || null });
  if (!programma('claude')) { mis('Claude Code is niet gevonden. Installeer het en start dit programma opnieuw.'); return; }
  if (!ALLEEN && !R.backup) { mis('Er is geen back-up gemaakt. Start INSTALLEREN.cmd in plaats van dit bestand.'); return; }

  stap('Bestaande connectors, plugins en Skills');
  const inv = await inventaris();
  const project = await nieuwProject();
  if (project.fout) let_op(`Claude Code kon niet starten in een nieuwe map (${project.fout}). Is Claude Code aangemeld? Typ "claude" in een terminal.`);
  const eigenSkills = fs.existsSync(C.skills) ? fs.readdirSync(C.skills).filter((n) => fs.existsSync(path.join(C.skills, n, 'SKILL.md'))) : [];
  R.bestaand = { servers: inv.servers, plugins: inv.plugins.filter((p) => !p.id.endsWith('@builtin')).map((p) => p.id), skills: eigenSkills };
  ok(`${inv.servers.length} MCP-server(s), ${R.bestaand.plugins.length} plugin(s) en ${eigenSkills.length} Skill(s) gevonden`);

  stap('Connectors');
  if (!ALLEEN) fs.mkdirSync(C.setup, { recursive: true });
  for (const c of G.connectors) await installeerConnector(c, inv, project);
  for (const p of G.plugins) {
    const er = inv.plugins.find((x) => x.id === p.id);
    let goed = !!er?.enabled;
    if (!er && !ALLEEN) { const f = await installeerPlugin(p.id); goed = !f; if (f) mis(`Plugin ${p.titel}: ${f}`); }
    if (er && !er.enabled) let_op(`Plugin ${p.titel} staat uit. Dat is zo gelaten.`);
    if (goed) ok(`Plugin ${p.titel}: ${er ? 'al aanwezig' : 'geïnstalleerd'}`);
    R.plugins.push({ ...p, geinstalleerd: goed });
  }

  stap('Skills');
  await installeerSkills(project);
  if (!ALLEEN) { stap('Ondersteunende onderdelen'); await onderdelen(); }

  stap('Testen');
  await Promise.all(G.connectors.map((c) => testConnector(c, R.connectors.find((r) => r.id === c.id), inv)));
  await testSkills();
  await aanmelden();
  await functietest();
}

await hoofd().catch((e) => mis(`Onverwachte fout: ${maskeer(e.message)}`));
stap('Rapport');
const doelmap = ALLEEN ? fs.mkdtempSync(path.join(os.tmpdir(), 'clean-rapport-')) : C.setup;
fs.mkdirSync(doelmap, { recursive: true });
const rapport = maakRapport(R, G, doelmap);
for (const r of R.connectors) console.log(`  ${r.titel.padEnd(12)} ${r.geinstalleerd ? 'geïnstalleerd' : 'niet geïnstalleerd'}, ${r.status}`);
console.log(`  Skills       ${R.skills.filter((s) => s.geinstalleerd).length} van ${R.skills.length} beschikbaar`);
if (R.fouten.length) console.log(`\n  ${R.fouten.length} fout(en), zie het rapport.`);
console.log(`\n  Rapport: ${rapport}`);
if (win && INTERACTIEF) await voerUit(['cmd.exe', []], ['/c', 'start', '', rapport], { tijd: 15 });
process.exit(R.fouten.length ? 1 : 0);
