// Maakt het eindrapport als HTML en Markdown. Bevat nooit sleutels of tokens.
import fs from 'node:fs';
import path from 'node:path';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const cel = (t) => String(t ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const ja = (b) => (b ? 'Ja' : 'Nee');

function connectorRijen(R) {
  return R.connectors.map((r) => ({
    ...r,
    verbonden: r.status === 'verbonden' ? 'Ja' : r.status === 'klaar voor gebruik' ? 'Start automatisch' : r.geinstalleerd && r.status !== 'aanmelden nodig' ? 'Niet bevestigd' : 'Nee',
    getest: !r.testen.length ? 'Niet getest' : r.testen.every((t) => t.goed) ? r.testen.map((t) => t.naam).join('; ') : `Niet geslaagd: ${r.testen.filter((t) => !t.goed).map((t) => t.naam).join('; ')}`,
    getestGoed: r.testen.length > 0 && r.testen.every((t) => t.goed),
    auth: r.status === 'aanmelden nodig' ? `Ja. ${r.aanmelden} Opdracht: claude mcp login ${r.naam}` : ['verbonden', 'klaar voor gebruik'].includes(r.status) ? 'Nee' : `Onbekend (${r.status})`,
  }));
}

function skillRijen(R, G) {
  const st = Object.fromEntries(R.connectors.map((c) => [c.id, c]));
  return R.skills.map((s) => {
    const g = G.skills[s.naam];
    const open = g.vereist.filter((id) => !['verbonden', 'klaar voor gebruik'].includes(st[id]?.status));
    const goed = s.geinstalleerd && s.testen?.length > 0 && s.testen.every((t) => t.goed);
    return {
      ...s, ...g, goed,
      getest: !s.geinstalleerd ? 'Nee' : !s.testen?.length ? 'Niet getest' : s.testen.map((t) => `${t.naam}: ${t.goed ? 'ja' : 'nee'}`).join('; '),
      auth: open.length ? `Eerst aanmelden bij ${open.map((id) => st[id]?.titel || id).join(' en ')}` : 'Nee',
      locatie: s.resultaat === 'via account' ? 'Claude-account' : path.join(R.locaties.skills, s.naam),
    };
  });
}

export function maakRapport(R, G, map) {
  const con = connectorRijen(R), skl = skillRijen(R, G);
  const datum = new Date(R.datum).toLocaleString('nl-NL', { dateStyle: 'long', timeStyle: 'short' });
  const nodig = con.filter((c) => c.status === 'aanmelden nodig');
  const titel = R.alleenControleren ? 'Controlerapport' : 'Installatierapport';

  const md = [`# ${titel} Claude Code`, '', `${datum}`, '',
    '## Connectors', '', '| Connector | Geïnstalleerd | Verbonden | Getest en werkend | Nog aanmelden | Kosten | Locatie | Voorbeeldopdracht |', '|---|---|---|---|---|---|---|---|',
    ...con.map((c) => `| ${[c.titel, `${ja(c.geinstalleerd)}${c.wijze ? ` (${c.wijze})` : ''}`, c.verbonden, c.getest, c.auth, c.kosten, c.locatie, c.voorbeeld].map(cel).join(' | ')} |`), '',
    '## Skills', '', '| Skill | Geïnstalleerd | Getest en werkend | Nog aanmelden | Kosten | Locatie | Voorbeeldopdracht |', '|---|---|---|---|---|---|---|',
    ...skl.map((s) => `| ${[s.naam, `${ja(s.geinstalleerd)} (${s.resultaat})`, s.getest, s.auth, s.kosten, s.locatie, s.voorbeeld].map(cel).join(' | ')} |`), '',
    '## Aandachtspunten', '', ...(R.fouten.length || R.aandacht.length ? [...R.fouten.map((f) => `- FOUT: ${f}`), ...R.aandacht.map((a) => `- ${a}`)] : ['- Geen']), '',
    '## Computer', '', ...Object.entries(R.computer).map(([k, v]) => `- ${k}: ${v}`), ...R.programmas.map((p) => `- ${p.naam}: ${p.versie || 'niet aanwezig'}${p.actie ? ` (${p.actie})` : ''}`), `- Back-up: ${R.backup || 'niet gemaakt'}`, ''].join('\n');

  const pil = (soort, t) => `<span class="pil ${soort}">${esc(t)}</span>`;
  const statusPil = (c) => (!c.geinstalleerd ? pil('rood', 'Niet geïnstalleerd') : ['verbonden', 'klaar voor gebruik'].includes(c.status) ? pil('groen', c.status === 'verbonden' ? 'Verbonden' : 'Klaar voor gebruik') : c.status === 'aanmelden nodig' ? pil('oranje', 'Aanmelden nodig') : pil('rood', 'Niet bevestigd'));
  const kaarten = con.map((c) => `<article class="kaart"><header><h3>${esc(c.titel)}</h3>${statusPil(c)}</header>
<dl><dt>Geïnstalleerd</dt><dd>${ja(c.geinstalleerd)}${c.wijze ? `, ${esc(c.wijze)}` : ''}</dd><dt>Getest</dt><dd>${esc(c.getest)}</dd><dt>Aanmelden</dt><dd>${esc(c.auth)}</dd><dt>Kosten</dt><dd>${esc(c.kosten)} <a href="${esc(c.prijzen)}">Actuele prijzen</a></dd><dt>Locatie</dt><dd><code>${esc(c.locatie || '-')}</code></dd></dl>
<p class="voorbeeld"><strong>Voorbeeldopdracht</strong><br>${esc(c.voorbeeld)}</p></article>`).join('\n');
  const groepen = [...new Set(skl.map((s) => s.groep))].map((g) => `<h3 class="groep">${esc(g)}</h3><div class="tabel"><table><thead><tr><th>Skill</th><th>Status</th><th>Aanmelden</th><th>Kosten</th><th>Voorbeeldopdracht</th></tr></thead><tbody>${skl.filter((s) => s.groep === g).map((s) => `<tr><td><strong>${esc(s.titel)}</strong><code>${esc(s.naam)}</code></td><td>${s.goed ? pil('groen', 'Getest') : s.geinstalleerd ? pil('oranje', s.testen?.length ? 'Controle niet geslaagd' : 'Geïnstalleerd') : pil('rood', s.resultaat)}</td><td>${esc(s.auth)}</td><td>${esc(s.kosten)}</td><td>${esc(s.voorbeeld)}</td></tr>`).join('')}</tbody></table></div>`).join('\n');
  const punten = [...R.fouten.map((f) => `<li class="fout">${esc(f)}</li>`), ...R.aandacht.map((a) => `<li>${esc(a)}</li>`)].join('');
  const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titel} Claude Code</title><style>
:root{--inkt:#14211d;--grijs:#5c6b66;--lijn:#dfe6e2;--vlak:#f5f8f6;--wit:#fff;--merk:#0b5d47;--groen:#0b6b43;--groenv:#e1f3ea;--oranje:#8a4b00;--oranjev:#fdf0dc;--rood:#a3261c;--roodv:#fbe6e3}
@media(prefers-color-scheme:dark){:root{--inkt:#e9f0ed;--grijs:#a2b1ab;--lijn:#2b3a35;--vlak:#101815;--wit:#17211d;--merk:#6fd0b0;--groen:#8fe0b8;--groenv:#12372a;--oranje:#f4c27c;--oranjev:#3d2b10;--rood:#f3a49b;--roodv:#43201c}}
*{box-sizing:border-box}body{margin:0;background:var(--vlak);color:var(--inkt);font:16px/1.55 "Segoe UI",system-ui,sans-serif}main{max-width:1120px;margin:0 auto;padding:48px 24px 80px}
h1{font-size:clamp(1.8rem,4vw,2.6rem);line-height:1.15;letter-spacing:-.02em;margin:0 0 6px}h2{font-size:1.35rem;margin:52px 0 16px}h3{margin:0;font-size:1.1rem}.groep{margin:26px 0 10px;color:var(--grijs);font-size:1rem}.sub{color:var(--grijs);margin:0}
.actie{margin-top:28px;padding:20px 22px;border-radius:12px;background:var(--merk);color:var(--wit)}.actie p{margin:0 0 6px}.actie ul{margin:0;padding-left:20px}
.raster{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:18px}.kaart{background:var(--wit);border:1px solid var(--lijn);border-radius:12px;padding:22px}.kaart header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}
dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:8px 14px;font-size:.93rem}dt{color:var(--grijs)}dd{margin:0;min-width:0;overflow-wrap:anywhere}.voorbeeld{margin:16px 0 0;padding:12px 14px;border-radius:8px;background:var(--vlak);font-size:.93rem}
.pil{display:inline-block;padding:3px 11px;border-radius:99px;font-size:.82rem;font-weight:600;white-space:nowrap}.groen{background:var(--groenv);color:var(--groen)}.oranje{background:var(--oranjev);color:var(--oranje)}.rood{background:var(--roodv);color:var(--rood)}
.tabel{overflow-x:auto;background:var(--wit);border:1px solid var(--lijn);border-radius:12px}table{width:100%;min-width:820px;border-collapse:collapse;font-size:.92rem}th,td{text-align:left;vertical-align:top;padding:12px 16px;border-bottom:1px solid var(--lijn)}th{color:var(--grijs);font-weight:600}tr:last-child td{border-bottom:0}td code{display:block;color:var(--grijs)}
code{font:.85em Consolas,monospace}a{color:var(--merk)}.lijst{background:var(--wit);border:1px solid var(--lijn);border-radius:12px;padding:16px 20px 16px 38px;margin:0}.lijst li+li{margin-top:6px}.fout{color:var(--rood);font-weight:600}
</style></head><body><main><h1>${titel} Claude Code</h1><p class="sub">${esc(datum)}, versie ${esc(R.versie)}</p>
${nodig.length ? `<div class="actie"><p><strong>Nog te doen</strong></p><ul>${nodig.map((c) => `<li>${esc(c.titel)}: typ in een terminal <code>claude mcp login ${esc(c.naam)}</code></li>`).join('')}</ul></div>` : ''}
<h2>Connectors</h2><div class="raster">${kaarten}</div><h2>Skills</h2>${groepen}
${punten ? `<h2>Aandachtspunten</h2><ul class="lijst">${punten}</ul>` : ''}
<h2>Computer en locaties</h2><ul class="lijst">${Object.entries(R.computer).map(([k, v]) => `<li>${esc(k)}: ${esc(v)}</li>`).join('')}${R.programmas.map((p) => `<li>${esc(p.naam)}: ${esc(p.versie || 'niet aanwezig')}${p.actie ? ` (${esc(p.actie)})` : ''}</li>`).join('')}<li>Skills: <code>${esc(R.locaties.skills)}</code></li><li>MCP-instellingen: <code>${esc(R.locaties.mcp)}</code></li><li>Back-up: <code>${esc(R.backup || 'niet gemaakt')}</code></li></ul>
</main></body></html>`;
  fs.writeFileSync(path.join(map, 'rapport.md'), md);
  const pad = path.join(map, 'rapport.html');
  fs.writeFileSync(pad, html);
  return pad;
}
