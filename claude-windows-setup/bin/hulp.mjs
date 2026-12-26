// Gedeelde hulpfuncties: programma's vinden en starten, configuratie lezen, geheimen maskeren.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const win = process.platform === 'win32';

export function configuratie() {
  const eigen = process.env.CLAUDE_CONFIG_DIR;
  const map = eigen ? path.resolve(eigen) : path.join(os.homedir(), '.claude');
  return {
    map,
    json: eigen ? path.join(map, '.claude.json') : path.join(os.homedir(), '.claude.json'),
    skills: path.join(map, 'skills'),
    setup: path.join(map, 'clean-setup'),
  };
}

export function leesJson(bestand, standaard = null) {
  try { return JSON.parse(fs.readFileSync(bestand, 'utf8').replace(/^\uFEFF/, '')); } catch { return standaard; }
}

// Uitvoer van programma's kan sleutels bevatten. Alles wat in scherm of rapport komt gaat hierdoor.
export function maskeer(tekst) {
  return String(tekst ?? '')
    .replace(/\b(pplx|fc|phx|phc|phs|pha|ak|uak|sk|pk|ghp|gho|github_pat|xox[abp])[-_][A-Za-z0-9_-]{6,}/g, '$1-***')
    .replace(/(bearer\s+)[^\s"',}]+/gi, '$1***')
    .replace(/((?:api[-_]?key|token|secret|password|authorization)["']?\s*[=:]\s*["']?)(?!bearer)[^\s"',&}]+/gi, '$1***')
    .replace(/(https?:\/\/[^\s?"']+)\?[^\s"')]+/g, '$1?***')
    .replace(/(https?:\/\/)[^\s/@"']+@/g, '$1***@');
}

function opPad(naam) {
  const uitgangen = win ? ['.exe', '.cmd', '.bat'] : [''];
  for (const map of (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean)) {
    for (const u of uitgangen) {
      const p = path.join(map.replace(/^"|"$/g, ''), naam + u);
      try { if (fs.statSync(p).isFile()) return p; } catch { /* volgende */ }
    }
  }
  return null;
}

const eerste = (lijst) => lijst.find((p) => fs.existsSync(p)) || null;

// Geeft [programma, vaste argumenten]. Omzeilt .cmd-bestanden waar dat kan: die gaan slecht om met aanhalingstekens.
export function programma(naam) {
  const nodeMap = path.dirname(process.execPath);
  if (naam === 'node') return [process.execPath, []];
  if (naam === 'npm' || naam === 'npx') {
    const cli = eerste([
      path.join(nodeMap, 'node_modules', 'npm', 'bin', `${naam}-cli.js`),
      path.join(nodeMap, '..', 'lib', 'node_modules', 'npm', 'bin', `${naam}-cli.js`),
    ]);
    if (cli) return [process.execPath, [cli]];
  }
  if (naam === 'claude') {
    const thuis = path.join(os.homedir(), '.local', 'bin', win ? 'claude.exe' : 'claude');
    const gevonden = opPad('claude') || (fs.existsSync(thuis) ? thuis : null);
    if (gevonden && /\.(cmd|bat)$/i.test(gevonden)) {
      const pakket = path.join(path.dirname(gevonden), 'node_modules', '@anthropic-ai', 'claude-code');
      const exe = eerste([path.join(pakket, 'bin', 'claude.exe')]);
      if (exe) return [exe, []];
      const cli = eerste([path.join(pakket, 'cli.js')]);
      if (cli) return [process.execPath, [cli]];
    }
    return gevonden ? [gevonden, []] : null;
  }
  const p = opPad(naam);
  return p ? [p, []] : null;
}

export const cmdArgument = (a) => `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;

export function start(naam, args = [], opties = {}) {
  const gevonden = Array.isArray(naam) ? naam : programma(naam);
  if (!gevonden) throw new Error(`${naam} is niet gevonden`);
  let [exe, vast] = gevonden;
  let alles = [...vast, ...args];
  const o = { windowsHide: true, ...opties };
  if (win && /\.(cmd|bat)$/i.test(exe)) {
    alles = ['/d', '/s', '/c', `"${[exe, ...alles].map(cmdArgument).join(' ')}"`];
    exe = process.env.ComSpec || 'cmd.exe';
    o.windowsVerbatimArguments = true;
  }
  return spawn(exe, alles, o);
}

export function stop(proces) {
  if (!proces || proces.exitCode !== null || !proces.pid) return;
  if (win) spawn('taskkill', ['/pid', String(proces.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
  else proces.kill('SIGKILL');
}

export function voerUit(naam, args = [], { tijd = 120, cwd, env, interactief = false, invoer } = {}) {
  return new Promise((klaar) => {
    let uit = '', fout = '', teLaat = false, p;
    try {
      p = start(naam, args, { cwd, env: { ...process.env, ...env }, stdio: interactief ? 'inherit' : ['pipe', 'pipe', 'pipe'] });
    } catch (e) { klaar({ code: -1, uit: '', fout: e.message }); return; }
    const wekker = setTimeout(() => { teLaat = true; stop(p); }, tijd * 1000);
    if (!interactief) {
      p.stdout.setEncoding('utf8').on('data', (d) => { uit += d; });
      p.stderr.setEncoding('utf8').on('data', (d) => { fout += d; });
      p.stdin.on('error', () => {});
      p.stdin.end(invoer || '');
    }
    p.on('error', (e) => { clearTimeout(wekker); klaar({ code: -1, uit, fout: e.message }); });
    p.on('close', (code) => { clearTimeout(wekker); klaar({ code: teLaat ? -2 : code, uit, fout: teLaat ? `${fout}\nGestopt na ${tijd} seconden` : fout }); });
  });
}

// Eerste zinvolle foutregel, gemaskeerd en ingekort.
export function kort(r) {
  const regels = `${r.fout}\n${r.uit}`.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return maskeer(regels.find((l) => /error|fail|fout|not |denied|gestopt/i.test(l)) || regels[0] || `code ${r.code}`).slice(0, 220);
}
