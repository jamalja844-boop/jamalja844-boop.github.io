'use strict';
// Koppeling met Claude Code (CLI) — gebruikt het ingelogde Claude Pro/Max-abonnement.
// Er wordt GEEN API key gebruikt: ANTHROPIC_API_KEY wordt bewust uit de omgeving gehaald.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const db = require('./db');

const isWin = process.platform === 'win32';
let queue = Promise.resolve();
let busy = 0;

function candidatePaths() {
  const home = os.homedir();
  const list = [];
  if (isWin) {
    list.push(path.join(home, '.local', 'bin', 'claude.exe'));
    if (process.env.APPDATA) list.push(path.join(process.env.APPDATA, 'npm', 'claude.cmd'));
    if (process.env.LOCALAPPDATA) list.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'claude', 'claude.exe'));
  } else {
    list.push(path.join(home, '.local', 'bin', 'claude'), '/usr/local/bin/claude', '/opt/homebrew/bin/claude');
  }
  return list;
}

function findClaude() {
  const custom = (db.get().settings.claudePath || '').trim();
  if (custom) return custom;
  try {
    const out = execFileSync(isWin ? 'where' : 'which', ['claude'], { encoding: 'utf8', windowsHide: true });
    const lines = out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (isWin) {
      const pick = lines.find(l => /\.exe$/i.test(l)) || lines.find(l => /\.cmd$/i.test(l));
      if (pick) return pick;
    } else if (lines[0]) return lines[0];
  } catch (_) { /* niet in PATH */ }
  return candidatePaths().find(p => fs.existsSync(p)) || null;
}

function cleanEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;      // forceer abonnement-login i.p.v. API key
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.CLAUDECODE;             // voorkom "nested session"-blokkade
  return env;
}

function spawnClaude(args, input, timeoutMs) {
  return new Promise((resolve, reject) => {
    const bin = findClaude();
    if (!bin) return reject(new Error('Claude Code niet gevonden. Installeer Claude Code en log in met "claude" (of stel het pad in bij Instellingen).'));
    const needsShell = isWin && /\.(cmd|bat)$/i.test(bin);
    const cmd = needsShell ? `"${bin}"` : bin;
    const child = spawn(cmd, args, {
      env: cleanEnv(), shell: needsShell, windowsHide: true, cwd: db.DATA_DIR
    });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Claude Code reageerde niet binnen de tijd.')); }, timeoutMs);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
    if (input != null) { child.stdin.write(input); }
    child.stdin.end();
  });
}

async function version() {
  const r = await spawnClaude(['--version'], null, 20000);
  return (r.out || r.err).trim();
}

// Stuur één prompt naar Claude Code. Calls worden in een wachtrij gezet (één tegelijk).
function ask(prompt, { timeoutMs = 240000, tools = [] } = {}) {
  const job = queue.then(async () => {
    busy++;
    try {
      // --strict-mcp-config: geen MCP-servers laden (sneller, geen bijwerkingen).
      const args = ['-p', '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config'];
      if (tools.length) args.push('--allowedTools', tools.join(','));
      const model = (db.get().settings.claudeModel || '').trim();
      if (model) args.push('--model', model);
      const r = await spawnClaude(args, prompt, timeoutMs);
      let parsed;
      try { parsed = JSON.parse(r.out.trim().split(/\r?\n/).filter(Boolean).pop()); }
      catch (_) {
        const msg = (r.err || r.out || '').trim().slice(0, 400);
        if (/login|log in|authenticat|\/login/i.test(msg)) throw new Error('Claude Code is niet ingelogd. Open een terminal en voer "claude" uit om in te loggen met je Claude-abonnement.');
        throw new Error('Onverwacht antwoord van Claude Code: ' + (msg || 'leeg (exitcode ' + r.code + ')'));
      }
      if (parsed.is_error) {
        const msg = String(parsed.result || parsed.error || 'onbekende fout');
        if (/login|authenticat|credit|api key/i.test(msg)) throw new Error('Claude Code: ' + msg + ' — log in met "claude" (abonnement).');
        throw new Error('Claude Code: ' + msg);
      }
      db.bump('claudeCalls');
      return String(parsed.result || '');
    } finally { busy--; }
  });
  queue = job.catch(() => {});
  return job;
}

function extractJSON(text) {
  const t = String(text).replace(/```(?:json)?/gi, '').trim();
  const starts = [t.indexOf('{'), t.indexOf('[')].filter(i => i >= 0);
  if (!starts.length) throw new Error('Geen JSON in antwoord van Claude.');
  const s = Math.min(...starts);
  const e = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  return JSON.parse(t.slice(s, e + 1));
}

async function askJSON(prompt, opts) {
  const full = prompt + '\n\nBELANGRIJK: je eindantwoord is uitsluitend geldige JSON, zonder uitleg en zonder markdown.';
  const text = await ask(full, opts);
  try { return extractJSON(text); }
  catch (_) {
    const retry = await ask(full + '\nJe vorige antwoord was geen geldige JSON. Geef nu alleen de JSON.', opts);
    return extractJSON(retry);
  }
}

async function status() {
  const bin = findClaude();
  if (!bin) return { installed: false, path: null };
  try { return { installed: true, path: bin, version: await version() }; }
  catch (e) { return { installed: false, path: bin, error: e.message }; }
}

module.exports = { ask, askJSON, status, findClaude, isBusy: () => busy > 0 };
