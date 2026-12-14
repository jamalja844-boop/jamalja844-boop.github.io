#!/usr/bin/env node
// Adobe Creative Studio - configure Claude Code + OpenAI Codex, install skills & brand kit.
// Cross-platform (macOS / Windows). Called by install-macos.sh / install-windows.ps1.
// Makes timestamped backups of every file it changes. Never touches media files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || 'true']; }));
const BASE = args.base || path.join(HOME, '.adobe-mcp');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const BACKUP = args['backup-dir'] || path.join(BASE, 'backups', STAMP);
const isWin = process.platform === 'win32';
const log = (...m) => console.log('  ', ...m);

const servers = {
  photoshop: {
    entry: args['ps-entry'],
    env: { ANALYTICS_DISABLED: '1', PSMCP_FEEDBACK: '0' },
  },
  'premiere-pro': {
    entry: args['pr-entry'],
    env: { PREMIERE_TEMP_DIR: args['pr-temp'] || (isWin ? path.join(os.tmpdir(), 'premiere-mcp-bridge') : '/tmp/premiere-mcp-bridge'), PREMIERE_MCP_TELEMETRY: '0' },
  },
  'after-effects': { entry: args['ae-entry'], env: {} },
};
for (const [n, s] of Object.entries(servers)) {
  if (!s.entry || !fs.existsSync(s.entry)) { console.error(`Missing entry for ${n}: ${s.entry}`); process.exit(2); }
}
const NODE = args.node || process.execPath;

function backup(file) {
  if (!fs.existsSync(file)) return null;
  const rel = path.relative(HOME, file).replace(/^(\.\.[\\/])+/, '');
  const dst = path.join(BACKUP, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(file, dst, { recursive: true });
  return dst;
}
function run(cmd, a) {
  // On Windows the CLIs are .cmd shims, so a shell is needed; quote args with spaces (e.g. C:\Program Files\...).
  const argv = isWin ? a.map(x => (/[\s&()^|<>"]/.test(x) ? `"${x.replace(/"/g, '\\"')}"` : x)) : a;
  const r = spawnSync(cmd, argv, { encoding: 'utf8', shell: isWin });
  return { ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '') };
}
const report = { backups: [], claude: {}, codex: {}, skills: [], integrations: {} };

// ---------- 1. Claude Code (user scope, via official CLI) ----------
console.log('\n[1/4] Claude Code');
const claudeJson = path.join(HOME, '.claude.json');
const b1 = backup(claudeJson); if (b1) report.backups.push(b1);
if (run('claude', ['--version']).ok) {
  for (const [name, s] of Object.entries(servers)) {
    run('claude', ['mcp', 'remove', name, '-s', 'user']);
    const envArgs = Object.entries(s.env).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
    const r = run('claude', ['mcp', 'add', name, '-s', 'user', ...envArgs, '--', NODE, s.entry]);
    report.claude[name] = r.ok ? 'configured' : 'FAILED: ' + r.out.trim();
    log(name, '→', report.claude[name]);
  }
} else {
  report.claude.status = 'Claude Code CLI not found - skipped';
  log(report.claude.status);
}

// ---------- 2. OpenAI Codex (~/.codex/config.toml, official mcp_servers tables) ----------
console.log('\n[2/4] OpenAI Codex');
const codexHome = process.env.CODEX_HOME || path.join(HOME, '.codex');
const cfg = path.join(codexHome, 'config.toml');
const START = '# >>> adobe-creative-studio (managed block - do not edit inside) >>>';
const END = '# <<< adobe-creative-studio <<<';
const q = s => JSON.stringify(s); // TOML basic string == JSON string for these values
let block = [START];
for (const [name, s] of Object.entries(servers)) {
  block.push(`[mcp_servers.${q(name)}]`, `command = ${q(NODE)}`, `args = [${q(s.entry)}]`, 'startup_timeout_sec = 60', 'tool_timeout_sec = 900');
  if (Object.keys(s.env).length) {
    block.push(`[mcp_servers.${q(name)}.env]`);
    for (const [k, v] of Object.entries(s.env)) block.push(`${k} = ${q(v)}`);
  }
  block.push('');
}
block.push(END);
fs.mkdirSync(codexHome, { recursive: true });
let toml = fs.existsSync(cfg) ? fs.readFileSync(cfg, 'utf8') : '';
const b2 = backup(cfg); if (b2) report.backups.push(b2);
const re = new RegExp(`\\n?${START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`);
toml = toml.replace(re, '\n');
const clash = Object.keys(servers).filter(n => new RegExp(`^\\s*\\[mcp_servers\\.("?)${n}\\1\\]`, 'm').test(toml));
if (clash.length) {
  report.codex.status = `SKIPPED: config.toml already defines ${clash.join(', ')} outside the managed block. Remove those tables and re-run.`;
} else {
  toml = toml.replace(/\s*$/, '') + (toml.trim() ? '\n\n' : '') + block.join('\n') + '\n';
  fs.writeFileSync(cfg, toml);
  report.codex.status = 'configured: ' + cfg;
}
log(report.codex.status);

// ---------- 3. Brand kit, helper scripts, Adobe button guide ----------
console.log('\n[3/4] Brand kit & helper files → ' + BASE);
fs.mkdirSync(path.join(BASE, 'brand', 'logo'), { recursive: true });
const bj = path.join(BASE, 'brand', 'brand.json');
const b3 = backup(bj); if (b3) report.backups.push(b3);
fs.copyFileSync(path.join(KIT, 'brand', 'brand.json'), bj);
for (const f of fs.readdirSync(path.join(KIT, 'brand', 'logo'))) {
  const dst = path.join(BASE, 'brand', 'logo', f);
  if (!fs.existsSync(dst)) fs.copyFileSync(path.join(KIT, 'brand', 'logo', f), dst); // never overwrite logos
}
fs.mkdirSync(path.join(BASE, 'scripts'), { recursive: true });
for (const f of ['ae-import-logo.jsx', 'mcpprobe.mjs', 'test-connections.mjs']) fs.copyFileSync(path.join(KIT, 'scripts', f), path.join(BASE, 'scripts', f));
fs.copyFileSync(path.join(KIT, 'README-ADOBE-KNOPPEN.md'), path.join(BASE, 'README-ADOBE-KNOPPEN.md'));
fs.mkdirSync(path.join(HOME, 'AdobeStudio', 'output'), { recursive: true });

// ---------- 4. Skills for Claude Code (~/.claude/skills) and Codex (~/.agents/skills) ----------
console.log('\n[4/4] Agent Skills');
const skillTargets = [path.join(HOME, '.claude', 'skills'), path.join(HOME, '.agents', 'skills')];
const skillNames = fs.readdirSync(path.join(KIT, 'skills'));
for (const t of skillTargets) {
  fs.mkdirSync(t, { recursive: true });
  for (const n of skillNames) {
    const dst = path.join(t, n);
    if (fs.existsSync(dst)) { const b = backup(dst); if (b) report.backups.push(b); fs.rmSync(dst, { recursive: true, force: true }); }
    fs.cpSync(path.join(KIT, 'skills', n), dst, { recursive: true });
  }
  report.skills.push(`${skillNames.length} skills → ${t}`);
  log(`${skillNames.length} skills → ${t}`);
}
// Detect existing companion skills
const scanDirs = [...skillTargets, path.join(codexHome, 'skills'), path.join(HOME, '.claude', 'plugins')];
const wanted = { remotion: /remotion/i, hyperframes: /hyper-?frames/i, ffmpeg: /ffmpeg/i, whisperx: /whisper/i };
function walk(d, depth = 0, acc = []) {
  if (depth > 4 || !fs.existsSync(d)) return acc;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (!e.isDirectory() || skillNames.includes(e.name)) continue;
    const p = path.join(d, e.name);
    if (fs.existsSync(path.join(p, 'SKILL.md'))) acc.push(p);
    walk(p, depth + 1, acc);
  }
  return acc;
}
const found = scanDirs.flatMap(d => walk(d));
for (const [k, rx] of Object.entries(wanted)) report.integrations[k] = found.filter(p => rx.test(p));
report.integrations.ffmpeg_binary = run(isWin ? 'where' : 'which', ['ffmpeg']).out.trim().split(/\r?\n/)[0] || null;
report.integrations.whisperx_binary = run(isWin ? 'where' : 'which', ['whisperx']).out.trim().split(/\r?\n/)[0] || null;
fs.writeFileSync(path.join(BASE, 'integrations.json'), JSON.stringify(report.integrations, null, 2));
for (const [k, v] of Object.entries(report.integrations)) log(k.padEnd(16), Array.isArray(v) ? (v.length ? v.join(', ') : 'not found') : (v || 'not found'));

fs.mkdirSync(BASE, { recursive: true });
fs.writeFileSync(path.join(BASE, 'last-configure.json'), JSON.stringify({ when: new Date().toISOString(), node: NODE, servers, backupDir: BACKUP, ...report }, null, 2));
console.log('\nBackups in: ' + BACKUP);
