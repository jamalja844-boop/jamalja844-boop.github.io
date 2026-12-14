import { spawn } from 'node:child_process';
const [cmd, ...args] = process.argv.slice(2);
const p = spawn(cmd, args, { env: { ...process.env, ANALYTICS_DISABLED: '1', PREMIERE_MCP_TELEMETRY: '0', DO_NOT_TRACK:'1' } });
let buf = '';
const send = m => p.stdin.write(JSON.stringify(m) + '\n');
p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1);
  try { const m = JSON.parse(l);
    if (m.id === 1) { console.log('server:', JSON.stringify(m.result?.serverInfo)); send({ jsonrpc: '2.0', method: 'notifications/initialized' }); send({ jsonrpc: '2.0', id: 2, method: 'tools/list' }); }
    if (m.id === 2) { const t = m.result.tools.map(x => x.name); console.log('tools:', t.length, t.slice(0, 12).join(', ')); p.kill(); process.exit(0); }
  } catch {} } });
p.stderr.on('data', () => {});
send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'probe', version: '1' } } });
setTimeout(() => { console.log('TIMEOUT'); p.kill(); process.exit(1); }, 90000);
