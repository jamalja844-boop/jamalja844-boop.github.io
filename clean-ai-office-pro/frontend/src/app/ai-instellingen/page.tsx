"use client";
import { useState } from "react";
import { Badge, Loading, Modal, PageHead, useToast } from "@/components/ui";
import { api, dt, useApi } from "@/lib/api";

const PROVIDERS: [string, string][] = [["intern", "Ingebouwd (zonder AI)"], ["codex", "Codex (ChatGPT-abonnement)"], ["ollama", "Ollama (lokaal)"]];

type Conn = {
  key: string; title: string; det: string; actions: string[]; undo?: string; explain: string; consent: string;
};
const CONNS: Conn[] = [
  { key: "codex", title: "Codex", det: "codex", actions: ["connect_codex", "install_mcp_codex"], undo: "uninstall_mcp_codex",
    explain: "Voert AI-opdrachten uit met uw eigen ChatGPT-abonnement (Plus, Pro, Business, Edu of Enterprise) via de officiële Codex CLI op uw pc.",
    consent: "Op de pc wordt de officiële aanmelding van Codex gestart (browser, inloggen met uw ChatGPT-account; uw wachtwoord gaat alleen naar OpenAI). Daarna wordt de Clean Business MCP Server toegevoegd aan Codex met 'codex mcp add clean_business' (alleen dit ene item in ~/.codex/config.toml; andere instellingen blijven ongewijzigd)." },
  { key: "claude_code", title: "Claude Code", det: "claude_code", actions: ["install_mcp_claude_code"], undo: "uninstall_mcp_claude_code",
    explain: "U werkt zelf in Claude Code (met uw Claude-abonnement) en gebruikt daar de Clean Business-functies. CLEAN BUSINESS PRO start Claude niet automatisch: dat staat Anthropic niet toe met een abonnement.",
    consent: "Op de pc wordt 'claude mcp add -s user clean_business' uitgevoerd (alleen dit ene item; andere instellingen blijven ongewijzigd)." },
  { key: "claude_desktop", title: "Claude Desktop", det: "claude_desktop", actions: ["install_mcp_claude_desktop"], undo: "uninstall_mcp_claude_desktop",
    explain: "Gebruik de Clean Business-functies in de officiële Claude Desktop-app met uw Claude-abonnement (u stelt de vragen in Claude Desktop).",
    consent: "Op de pc wordt in claude_desktop_config.json alleen het item 'clean_business' toegevoegd. Er wordt eerst een reservekopie gemaakt; andere servers en instellingen blijven ongewijzigd. Herstart Claude Desktop daarna." },
  { key: "ollama", title: "Ollama", det: "ollama", actions: ["check_ollama"],
    explain: "Optioneel: een lokaal taalmodel op uw eigen pc. Geen abonnement en geen gegevens naar de cloud; kwaliteit hangt af van het model en de pc.",
    consent: "De connector controleert of Ollama op http://localhost:11434 draait en welke modellen er zijn. Er wordt niets geïnstalleerd." },
];

export default function AiInstellingen() {
  const { data, reload, error } = useApi<any>("/ai/status", 5000);
  const me = useApi<any>("/auth/me");
  const [code, setCode] = useState<any>(null);
  const [consent, setConsent] = useState<{ c: Conn; con: any; undo?: boolean } | null>(null);
  const [prov, setProv] = useState<Record<string, string>>({});
  const [models, setModels] = useState<Record<string, string>>({});
  const [toolsFor, setToolsFor] = useState<any>(null);
  const toast = useToast();

  if (!data) return <Loading error={error} />;
  const director = me.data?.role === "directeur";
  const con = data.connectors.find((c: any) => !c.token_revoked);
  const det = con?.detection || {};

  const newCode = async () => { try { setCode(await api("/ai/pairing-code", { method: "POST" })); } catch (e: any) { toast(e.message); } };
  const runActions = async (c: Conn, undo = false) => {
    const acts = undo ? [c.undo!] : c.actions;
    try {
      for (const a of acts) await api(`/ai/connectors/${con.id}/actions`, { method: "POST", json: { action: a } });
      toast(con.online ? "Opdracht naar uw pc gestuurd" : "Pc offline: wordt uitgevoerd zodra de connector verbinding heeft");
      setConsent(null); reload();
    } catch (e: any) { toast(e.message); }
  };
  const saveSettings = async (body: any) => {
    try { await api("/ai/settings", { method: "PUT", json: body }); toast("Opgeslagen"); reload(); } catch (e: any) { toast(e.message); }
  };
  const revoke = async (t: any) => {
    if (!confirm(`Pc ontkoppelen? De sleutel ${t.prefix}… werkt daarna direct niet meer (connector én MCP-server op die pc).`)) return;
    await api(`/ai/tokens/${t.id}/revoke`, { method: "POST" }); reload(); toast("Ontkoppeld");
  };
  const saveTools = async () => {
    try { await api(`/ai/tokens/${toolsFor.id}`, { method: "PATCH", json: { allowed_tools: toolsFor.allowed_tools } }); setToolsFor(null); reload(); toast("Rechten opgeslagen"); }
    catch (e: any) { toast(e.message); }
  };
  const statusOf = (c: Conn) => {
    const d = det[c.det];
    if (!con) return ["", "geen pc gekoppeld"];
    if (!d) return ["", "nog niet gecontroleerd"];
    if (!d.installed) return ["fout", "niet geïnstalleerd"];
    if (c.key === "codex") return d.login === "chatgpt" ? (d.mcp_ingesteld ? ["gekoppeld", "aangemeld (ChatGPT) · MCP ingesteld"] : ["gekoppeld", "aangemeld (ChatGPT)"]) : d.login === "api_key" ? ["fout", "API-sleutel (geweigerd)"] : ["wachtend", "niet aangemeld"];
    if (c.key === "ollama") return d.bruikbaar ? ["gekoppeld", `${d.models.length} model(len)`] : ["wachtend", "geen model"];
    return d.mcp_ingesteld ? ["gekoppeld", "MCP ingesteld"] : ["wachtend", "geïnstalleerd, nog niet gekoppeld"];
  };
  const tw = data.wachtrij;
  return (
    <>
      <PageHead title="AI-koppelingen" sub="Gebruik uw bestaande abonnementen via de officiële apps op uw eigen pc · geen API-sleutels nodig · geen betaalde API-fallback" />
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="kpi"><div className="v"><Badge s={data.online ? "online" : "offline"}>{data.online ? "online" : "offline"}</Badge></div><div className="l">Verbinding met pc</div></div>
        <div className="kpi"><div className="v">{tw.in_wachtrij}</div><div className="l">In wachtrij</div></div>
        <div className="kpi"><div className="v">{tw.bezig}</div><div className="l">Bezig</div></div>
        <div className="kpi"><div className="v">{tw.onderbroken + tw.mislukt}</div><div className="l">Onderbroken / mislukt</div></div>
      </div>

      <div className="grid g2" style={{ marginBottom: 16 }}>
        {CONNS.map((c) => {
          const [s, label] = statusOf(c);
          const d = det[c.det] || {};
          return (
            <div key={c.key} className="card">
              <div className="row"><b>{c.title}</b><Badge s={s}>{label}</Badge></div>
              <p className="small muted">{c.explain}</p>
              {d.version && <div className="small">Versie: <span className="mono">{d.version}</span></div>}
              {d.melding && <div className="small">{d.melding}</div>}
              {c.key === "ollama" && d.models?.length > 0 && <div className="small">Modellen: {d.models.join(", ")}</div>}
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn sm primary" disabled={!director || !con} onClick={() => setConsent({ c, con })}>Verbinden met {c.title}</button>
                {c.undo && <button className="btn sm" disabled={!director || !con} onClick={() => setConsent({ c, con, undo: true })}>Ontkoppelen</button>}
              </div>
            </div>);
        })}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Pc koppelen (CleanAIConnector)</h3>
        <p className="small">De connector draait op uw eigen pc, maakt alleen een uitgaande, versleutelde verbinding met deze server en bewaart zijn eigen sleutel in de beveiligde opslag van Windows. Er worden geen wachtwoorden, cookies of tokens van ChatGPT, Codex of Claude gelezen of naar deze server gestuurd.</p>
        {director && <button className="btn primary" onClick={newCode}>{data.connectors.length ? "Opnieuw verbinden (nieuwe koppelcode)" : "Koppelcode maken"}</button>}
        {code && <div className="alert ok" style={{ marginTop: 10 }}>Koppelcode: <b className="mono" style={{ fontSize: "1.3rem" }}>{code.code}</b> (10 minuten geldig, één keer te gebruiken).<br />
          Vul de code in tijdens de installatie van CleanAIConnector, of voer op de pc uit:<br />
          <code>CleanAIConnector pair --server {typeof window !== "undefined" ? location.origin : ""} --code {code.code}</code></div>}
        <table style={{ marginTop: 12 }}><thead><tr><th>Pc</th><th>Status</th><th>Laatst gezien</th><th>Kan uitvoeren</th><th>Versie</th><th></th></tr></thead>
          <tbody>{data.connectors.map((c: any) => (
            <tr key={c.id}><td>{c.hostname}<div className="small muted">{c.os}</div></td>
              <td>{c.token_revoked ? <Badge s="afgemeld">ontkoppeld</Badge> : <Badge s={c.online ? "online" : "offline"}>{c.online ? "online" : "offline"}</Badge>}</td>
              <td className="small">{dt(c.last_seen)}</td><td className="small">{c.providers?.join(", ") || "–"}</td><td className="small mono">{c.version}</td>
              <td>{!c.token_revoked && director && <button className="btn sm" onClick={() => api(`/ai/connectors/${c.id}/actions`, { method: "POST", json: { action: "check" } }).then(() => { toast("Controle aangevraagd"); reload(); })}>Verbinding controleren</button>}</td></tr>))}
            {!data.connectors.length && <tr><td colSpan={6} className="muted small">Nog geen pc gekoppeld.</td></tr>}</tbody></table>
        {con?.acties?.length > 0 && <details style={{ marginTop: 10 }}><summary className="small">Laatste acties op de pc</summary>
          {con.acties.map((a: any) => <div key={a.id} className="small" style={{ margin: "4px 0" }}><Badge s={a.status} /> {data.acties[a.action] || a.action} · {dt(a.created_at)}
            {a.result?.melding && <> — {a.result.melding}</>}{a.result?.wijziging && <pre className="mono small">{a.result.wijziging}</pre>}</div>)}</details>}
      </div>

      {director && data.tokens?.length > 0 && <div className="card" style={{ marginBottom: 16 }}>
        <h3>Sleutels en rechten per functie</h3>
        <table><thead><tr><th>Naam</th><th>Sleutel</th><th>Functies</th><th>Laatst gebruikt</th><th></th></tr></thead>
          <tbody>{data.tokens.map((t: any) => (
            <tr key={t.id}><td>{t.name}</td><td className="mono small">{t.prefix}…</td><td className="small">{t.revoked ? "–" : `${t.allowed_tools.length} van ${data.functies.length}`}</td>
              <td className="small">{dt(t.last_used_at)}</td>
              <td>{!t.revoked && <div className="row"><button className="btn sm" onClick={() => setToolsFor({ ...t })}>Rechten</button><button className="btn sm bad" onClick={() => revoke(t)}>Ontkoppelen</button></div>}
                {t.revoked && <Badge s="afgemeld">ingetrokken</Badge>}</td></tr>))}</tbody></table>
      </div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>AI per medewerker</h3>
        <p className="small muted">"Ingebouwd" werkt altijd (vaste opdrachten, zonder AI). Codex en Ollama draaien op uw gekoppelde pc. Claude gebruikt u zelf in Claude Desktop of Claude Code via MCP.</p>
        <div className="row" style={{ marginBottom: 10, flexWrap: "wrap" }}>
          <label className="small">Standaard&nbsp;<select defaultValue={data.instellingen.standaard_provider} disabled={!director} onChange={(e) => saveSettings({ standaard_provider: e.target.value })}>
            {PROVIDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="small">Codex-model&nbsp;<input placeholder="standaard van Codex" defaultValue={data.instellingen.codex_model} disabled={!director}
            onChange={(e) => setModels({ ...models, codex_model: e.target.value })} /></label>
          <label className="small">Ollama-model&nbsp;<input list="ollama-models" placeholder="eerste beschikbare" defaultValue={data.instellingen.ollama_model} disabled={!director}
            onChange={(e) => setModels({ ...models, ollama_model: e.target.value })} /></label>
          <datalist id="ollama-models">{(det.ollama?.models || []).map((m: string) => <option key={m} value={m} />)}</datalist>
          {director && Object.keys(models).length > 0 && <button className="btn sm" onClick={() => { saveSettings(models); setModels({}); }}>Modellen opslaan</button>}
        </div>
        <table><thead><tr><th>Medewerker</th><th>AI</th><th>Toegestane functies</th></tr></thead>
          <tbody>{data.agents.map((a: any) => (
            <tr key={a.key}><td><b>{a.naam}</b><div className="small muted">{a.titel}</div></td>
              <td><select value={prov[a.key] ?? a.provider} disabled={!director} onChange={(e) => { setProv({ ...prov, [a.key]: e.target.value }); saveSettings({ agent_providers: { [a.key]: e.target.value } }); }}>
                {PROVIDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td className="small">{a.functies.join(", ") || "–"}</td></tr>))}</tbody></table>
      </div>

      <div className="card">
        <h3>Account en gebruikslimieten</h3>
        <ul className="small">
          <li><b>Codex:</b> {det.codex?.login_tekst ? <span className="mono">{det.codex.login_tekst.split("\n").slice(-1)[0]}</span> : "onbekend"}. Gebruikslimieten en resterend tegoed toont OpenAI niet via de Codex CLI aan andere programma's; bekijk ze in ChatGPT/Codex zelf. Bij een bereikte limiet ziet u de melding bij de opdracht; er wordt nooit overgeschakeld naar een betaalde API.</li>
          <li><b>Claude Code:</b> {det.claude_code?.installed ? (det.claude_code.logged_in ? `aangemeld (${det.claude_code.auth_method || "account"})` : "niet aangemeld") : "niet gevonden"}. Limieten ziet u in Claude zelf.</li>
          <li><b>Ollama:</b> lokaal, geen limieten behalve de rekenkracht van de pc.</li>
        </ul>
        <p className="small muted">Uitgevoerde opdrachten en de wachtrij: <a href="/ai">AI-chat</a>. Elke uitgevoerde functie staat in het logboek (Systeem &amp; logboek).</p>
      </div>

      {consent && <Modal title={`${consent.undo ? "Ontkoppelen" : "Verbinden"}: ${consent.c.title}`} onClose={() => setConsent(null)}>
        <p>{consent.undo ? "Op de pc wordt alleen het item 'clean_business' verwijderd (met reservekopie waar van toepassing). Andere instellingen blijven ongewijzigd." : consent.c.consent}</p>
        {!consent.con.online && <div className="alert warn small">De pc is nu offline; de actie wordt uitgevoerd zodra de connector weer verbinding heeft.</div>}
        <div className="row"><button className="btn primary" onClick={() => runActions(consent.c, consent.undo)}>Ja, ik geef toestemming</button><button className="btn" onClick={() => setConsent(null)}>Annuleren</button></div>
      </Modal>}

      {toolsFor && <Modal title={`Rechten: ${toolsFor.name}`} onClose={() => setToolsFor(null)}>
        <p className="small muted">Welke functies mag de AI op deze pc gebruiken? Daarnaast geldt altijd: per AI-medewerker alleen de eigen functies, en nooit versturen, definitief maken, betalen of verwijderen.</p>
        {data.functies.map((f: any) => (
          <label key={f.name} className="row small" style={{ margin: "4px 0", alignItems: "flex-start" }}>
            <input type="checkbox" checked={toolsFor.allowed_tools.includes(f.name)} onChange={(e) => setToolsFor({ ...toolsFor,
              allowed_tools: e.target.checked ? [...toolsFor.allowed_tools, f.name] : toolsFor.allowed_tools.filter((n: string) => n !== f.name) })} />
            <span><b className="mono">{f.name}</b> {f.read_only ? <Badge>lezen</Badge> : <Badge s="concept">voorbereiden</Badge>}<br /><span className="muted">{f.description}</span></span>
          </label>))}
        <div className="row" style={{ marginTop: 10 }}><button className="btn primary" onClick={saveTools}>Opslaan</button><button className="btn" onClick={() => setToolsFor(null)}>Annuleren</button></div>
      </Modal>}
    </>
  );
}
