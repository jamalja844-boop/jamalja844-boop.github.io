#!/usr/bin/env node
// Tests all three Adobe MCP servers end-to-end: start server (stdio) → list tools → call a live check.
// Usage: node ~/.adobe-mcp/scripts/test-connections.mjs [photoshop|premiere-pro|after-effects ...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const BASE = path.join(os.homedir(), '.adobe-mcp');
const cfgFile = path.join(BASE, 'last-configure.json');
if (!fs.existsSync(cfgFile)) { console.error('Run the installer first (missing ' + cfgFile + ')'); process.exit(2); }
const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
const only = process.argv.slice(2);

const checks = {
  photoshop: [['photoshop_ping', {}], ['photoshop_get_version', {}]],
  'premiere-pro': [['verify_premiere_connection', {}]],
  'after-effects': [['run-script', { script: 'getProjectInfo', parameters: {} }], ['__wait', 6000], ['get-results', {}]],
};

function session(name, s) {
  return new Promise(resolve => {
    const p = spawn(cfg.node, [s.entry], { env: { ...process.env, ...s.env } });
    let buf = '', id = 0; const pending = new Map();
    const res = { name, ok: false, tools: 0, calls: [] };
    const send = (method, params) => new Promise(r => { const i = ++id; pending.set(i, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n'); });
    p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(l); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } } catch { } } });
    p.stderr.on('data', () => { });
    const timer = setTimeout(() => { res.error = 'timeout'; p.kill(); resolve(res); }, 180000);
    (async () => {
      const init = await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'adobe-studio-test', version: '1.0' } });
      res.server = init.result?.serverInfo;
      p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
      res.tools = (await send('tools/list', {})).result?.tools?.length || 0;
      let allOk = true;
      for (const [tool, a] of checks[name]) {
        if (tool === '__wait') { await new Promise(r => setTimeout(r, a)); continue; }
        let r, text, tries = tool === 'get-results' ? 4 : 1;
        do {
          r = await send('tools/call', { name: tool, arguments: a });
          text = (r.result?.content || []).map(c => c.text || '').join(' ').replace(/\s+/g, ' ').slice(0, 300);
          if (!/"status":\s*"waiting"/.test(text)) break;
          await new Promise(res => setTimeout(res, 4000));
        } while (--tries > 0);
        const bad = r.error || r.result?.isError || /not (running|found|connected)|error|failed|timed? ?out|no active|not open|"status":\s*"waiting"|"ready":\s*false/i.test(text);
        if (bad) allOk = false;
        res.calls.push({ tool, ok: !bad, text: r.error ? JSON.stringify(r.error) : text });
      }
      res.ok = allOk && res.tools > 0;
      clearTimeout(timer); p.kill(); resolve(res);
    })();
  });
}

const results = [];
for (const [name, s] of Object.entries(cfg.servers)) {
  if (only.length && !only.includes(name)) continue;
  process.stdout.write(`Testing ${name} ... `);
  const r = await session(name, s);
  results.push(r);
  console.log(r.ok ? 'OK' : 'NOT CONNECTED');
  console.log(`   server ${JSON.stringify(r.server)} · tools: ${r.tools}`);
  for (const c of r.calls) console.log(`   ${c.ok ? '✔' : '✘'} ${c.tool}: ${c.text}`);
  if (r.error) console.log('   error:', r.error);
}
fs.writeFileSync(path.join(BASE, 'last-test.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2));
console.log('\nSaved: ' + path.join(BASE, 'last-test.json'));
process.exit(results.every(r => r.ok) ? 0 : 1);
