// Test een MCP-server zonder Claude: verbinding maken, tools opvragen en optioneel een ongevaarlijke tool aanroepen.
// Toont nooit sleutels of headers.
import { pathToFileURL } from 'node:url';
import { maskeer, start, stop } from './hulp.mjs';

const PROTOCOL = '2025-06-18';
const kennismaking = { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'clean-setup-test', version: '1.0.0' } };

export function testStdio({ programma, args = [], env = {}, cwd, tijd = 120, aanroepen = [] }) {
  return new Promise((klaar) => {
    let p, buffer = '', fout = '', id = 0, gestopt = false;
    const wachtend = new Map();
    const einde = (r) => { if (gestopt) return; gestopt = true; clearTimeout(wekker); stop(p); klaar(r); };
    const wekker = setTimeout(() => einde({ ok: false, melding: `geen antwoord binnen ${tijd} seconden` }), tijd * 1000);
    try { p = start(programma, args, { cwd, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { einde({ ok: false, melding: e.message }); return; }
    const stuur = (o) => p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`);
    const vraag = (method, params) => new Promise((ja, nee) => { id += 1; wachtend.set(id, [ja, nee]); stuur({ id, method, params }); });
    p.stdin.on('error', () => {});
    p.stderr.setEncoding('utf8').on('data', (d) => { fout = (fout + d).slice(-2000); });
    p.stdout.setEncoding('utf8').on('data', (d) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const regel = buffer.slice(0, i); buffer = buffer.slice(i + 1);
        let m; try { m = JSON.parse(regel); } catch { continue; }
        const w = wachtend.get(m.id);
        if (w) { wachtend.delete(m.id); if (m.error) w[1](new Error(m.error.message)); else w[0](m.result); }
      }
    });
    p.on('error', (e) => einde({ ok: false, melding: e.message }));
    p.on('close', (c) => einde({ ok: false, melding: maskeer(`gestopt met code ${c}. ${fout.trim().split('\n').pop() || ''}`) }));
    (async () => {
      const wie = await vraag('initialize', kennismaking);
      stuur({ method: 'notifications/initialized' });
      const { tools } = await vraag('tools/list', {});
      const resultaten = [];
      for (const a of aanroepen) {
        const r = await vraag('tools/call', { name: a.tool, arguments: a.invoer || {} });
        const tekst = (r.content || []).map((c) => c.text || '').join('\n');
        if (r.isError || (a.verwacht && !tekst.includes(a.verwacht))) { einde({ ok: false, tools: tools.length, melding: maskeer(`${a.tool}: ${tekst.replace(/\s+/g, ' ').slice(0, 200)}`) }); return; }
        resultaten.push(a.tool);
      }
      einde({ ok: true, server: wie.serverInfo?.name, versie: wie.serverInfo?.version, tools: tools.length, aangeroepen: resultaten });
    })().catch((e) => einde({ ok: false, melding: maskeer(e.message) }));
  });
}

export async function testHttp({ url, tijd = 25 }) {
  let sessie;
  const vraag = async (inhoud) => {
    const r = await fetch(url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(tijd * 1000),
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': PROTOCOL, ...(sessie ? { 'mcp-session-id': sessie } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', ...inhoud }),
    });
    sessie = r.headers.get('mcp-session-id') || sessie;
    if (!r.ok) { await r.body?.cancel(); return { http: r.status }; }
    if (inhoud.id === undefined) { await r.body?.cancel(); return { http: r.status }; }
    if (!(r.headers.get('content-type') || '').includes('event-stream')) return { http: r.status, ...(await r.json()) };
    let tekst = '';
    const lezer = r.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await lezer.read();
      if (value) tekst += value;
      for (const blok of tekst.split(/\r?\n\r?\n/)) {
        const data = blok.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
        try { const m = JSON.parse(data); if (m.id === inhoud.id) { await lezer.cancel(); return { http: r.status, ...m }; } } catch { /* nog niet compleet */ }
      }
      if (done) return { http: r.status, error: { message: 'antwoord onvolledig' } };
    }
  };
  try {
    const a = await vraag({ id: 1, method: 'initialize', params: kennismaking });
    if (a.http === 401) return { ok: true, status: 'aanmelden nodig', melding: 'server bereikbaar en vraagt om aanmelding' };
    if (a.http >= 300 || a.error) return { ok: false, status: 'fout', melding: maskeer(a.error?.message || `HTTP ${a.http}`) };
    await vraag({ method: 'notifications/initialized' });
    const b = await vraag({ id: 2, method: 'tools/list', params: {} });
    if (b.http === 401) return { ok: true, status: 'aanmelden nodig', melding: 'server bereikbaar en vraagt om aanmelding' };
    if (!b.result) return { ok: false, status: 'fout', melding: maskeer(b.error?.message || `HTTP ${b.http}`) };
    return { ok: true, status: 'verbonden', server: a.result?.serverInfo?.name, tools: b.result.tools.length };
  } catch (e) {
    return { ok: false, status: 'onbereikbaar', melding: maskeer(e.cause?.message || e.message) };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [soort, doel, ...rest] = process.argv.slice(2);
  const r = soort === 'http' ? await testHttp({ url: doel })
    : soort === 'stdio' ? await testStdio({ programma: doel, args: rest })
      : { ok: false, melding: 'Gebruik: node mcp-test.mjs http <url>  of  stdio <programma> [argumenten]' };
  console.log(`${r.ok ? 'OK' : 'NIET OK'}: ${[r.status, r.server, r.tools && `${r.tools} tools`, r.melding].filter(Boolean).join(', ')}`);
  process.exitCode = r.ok ? 0 : 1;
}
