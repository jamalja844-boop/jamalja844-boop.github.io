import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CopyBox, Empty, ErrorNote, Field, JsonInput, Modal, PageHeader, Section } from "../components/ui";

interface Tool { name: string; description: string; input_schema?: Record<string, unknown> }
interface Server { id: string; name: string; transport: string; url: string; command: string; args: string[]; env: Record<string, string>; headers: Record<string, string>; enabled: boolean; tools: Tool[]; disabled_tools: string[]; last_status: { ok?: boolean; detail?: string } }
interface Own { endpoint: string; tools: { name: string; description: string }[]; snippets: { claude_code_cli: string; claude_json: unknown; codex_toml: string; stdio: unknown } }

export default function Mcp() {
  const { user } = useAuth();
  const own = useQuery({ queryKey: ["mcp-own"], queryFn: () => api<Own>("/api/mcp/own") });
  const isAdmin = user?.role === "admin";
  return (
    <>
      <PageHeader title="MCP" intro="Laat Claude Code, Codex en andere MCP-clients hele videoprojecten maken, genereren, bewerken en exporteren, en koppel externe MCP-servers aan de studio." />
      <Section title="De MCP-server van deze studio">
        {own.data && (
          <div className="grid gap-4 text-sm">
            <p>Adres: <code className="rounded bg-ink px-1.5 py-0.5">{own.data.endpoint}</code>. Verbinden vraagt een API-token; maak er een aan bij <Link to="/account" className="text-tally underline">Account</Link>.</p>
            <Field label="Claude Code"><CopyBox text={own.data.snippets.claude_code_cli} /></Field>
            <Field label="Codex (~/.codex/config.toml)"><CopyBox text={own.data.snippets.codex_toml} /></Field>
            <Field label="JSON-configuratie (Claude Desktop, Cursor e.a.)"><CopyBox text={JSON.stringify(own.data.snippets.claude_json, null, 2)} /></Field>
            <details><summary className="cursor-pointer text-muted">{own.data.tools.length} beschikbare tools</summary>
              <ul className="mt-2 space-y-1">{own.data.tools.map((t) => <li key={t.name}><code className="text-tally">{t.name}</code> <span className="text-muted">{t.description.split("\n")[0]}</span></li>)}</ul>
            </details>
          </div>
        )}
        <ErrorNote error={own.error} />
      </Section>
      {isAdmin && <ExternalServers />}
    </>
  );
}

function ExternalServers() {
  const qc = useQueryClient();
  const servers = useQuery({ queryKey: ["mcp-servers"], queryFn: () => api<Server[]>("/api/mcp/servers") });
  const [edit, setEdit] = useState<Partial<Server> | null>(null);
  const [imp, setImp] = useState(false);
  const [call, setCall] = useState<{ server: Server; tool: Tool } | null>(null);
  const inval = () => qc.invalidateQueries({ queryKey: ["mcp-servers"] });
  const test = useMutation({ mutationFn: (id: string) => api(`/api/mcp/servers/${id}/test`, { method: "POST" }), onSuccess: inval });
  const del = useMutation({ mutationFn: (id: string) => api(`/api/mcp/servers/${id}`, { method: "DELETE" }), onSuccess: inval });
  const toggleTool = useMutation({
    mutationFn: ({ s, tool }: { s: Server; tool: string }) => api(`/api/mcp/servers/${s.id}`, { method: "PUT", body: { ...s, disabled_tools: s.disabled_tools.includes(tool) ? s.disabled_tools.filter((t) => t !== tool) : [...s.disabled_tools, tool] } }),
    onSuccess: inval,
  });
  return (
    <Section title="Externe MCP-servers" actions={<div className="flex gap-2"><button className="btn" onClick={() => setImp(true)}>Configuratie importeren</button><button className="btn btn-primary" onClick={() => setEdit({ transport: "http", args: [], env: {}, headers: {}, enabled: true, disabled_tools: [] })}>Server toevoegen</button></div>}>
      <ErrorNote error={test.error || del.error} />
      {servers.data?.length ? (
        <ul className="space-y-3">{servers.data.map((s) => (
          <li key={s.id} className="rounded-md border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><span className="font-medium">{s.name}</span> <span className="text-sm text-muted">{s.transport === "http" ? s.url : `${s.command} ${s.args.join(" ")}`}</span></div>
              <div className="flex gap-1">
                <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => test.mutate(s.id)}>Verbinding testen</button>
                <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setEdit(s)}>Bewerken</button>
                <button className="btn btn-ghost px-2 py-1 text-xs text-fail" onClick={() => confirm("Verwijderen?") && del.mutate(s.id)}>Verwijderen</button>
              </div>
            </div>
            {s.last_status?.detail && <p className={`text-sm ${s.last_status.ok ? "text-done" : "text-fail"}`}>{s.last_status.detail}</p>}
            {s.tools.length > 0 && <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{s.tools.map((t) => (
              <li key={t.name} className="flex items-center gap-2">
                <input type="checkbox" aria-label={`${t.name} inschakelen`} checked={!s.disabled_tools.includes(t.name)} onChange={() => toggleTool.mutate({ s, tool: t.name })} />
                <button className="truncate text-left hover:underline" title={t.description} onClick={() => setCall({ server: s, tool: t })}>{t.name}</button>
              </li>))}</ul>}
          </li>))}</ul>
      ) : <Empty>Nog geen externe servers. Importeer een bestaande configuratie van Claude Desktop, Claude Code, VS Code of Codex.</Empty>}
      {edit && <ServerModal value={edit} onClose={() => { setEdit(null); inval(); }} />}
      {imp && <ImportModal onClose={() => { setImp(false); inval(); }} />}
      {call && <CallModal {...call} onClose={() => setCall(null)} />}
    </Section>
  );
}

function ServerModal({ value, onClose }: { value: Partial<Server>; onClose: () => void }) {
  const [f, setF] = useState(value);
  const save = useMutation({ mutationFn: () => api(f.id ? `/api/mcp/servers/${f.id}` : "/api/mcp/servers", { method: f.id ? "PUT" : "POST", body: { name: f.name, transport: f.transport, url: f.url ?? "", command: f.command ?? "", args: f.args ?? [], env: f.env ?? {}, headers: f.headers ?? {}, enabled: f.enabled !== false, disabled_tools: f.disabled_tools ?? [] } }), onSuccess: onClose });
  return (
    <Modal title="MCP-server" onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Naam"><input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Verbinding"><select className="input" value={f.transport} onChange={(e) => setF({ ...f, transport: e.target.value })}><option value="http">HTTP (Streamable HTTP)</option><option value="stdio">Lokaal programma (stdio)</option></select></Field>
        {f.transport === "http" ? (
          <>
            <div className="sm:col-span-2"><Field label="URL"><input className="input" value={f.url ?? ""} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://example.com/mcp" /></Field></div>
            <div className="sm:col-span-2"><Field label="Headers (JSON)" hint='Gebruik "secret:naam" om een versleutelde sleutel te gebruiken, bv. {"Authorization": "secret:github-mcp"}.'><JsonInput value={f.headers} onChange={(v) => setF({ ...f, headers: v as Record<string, string> })} rows={3} /></Field></div>
          </>
        ) : (
          <>
            <Field label="Command"><input className="input" value={f.command ?? ""} onChange={(e) => setF({ ...f, command: e.target.value })} placeholder="npx" /></Field>
            <Field label="Argumenten (één per regel)"><textarea className="input" rows={3} value={(f.args ?? []).join("\n")} onChange={(e) => setF({ ...f, args: e.target.value.split("\n").filter(Boolean) })} /></Field>
            <div className="sm:col-span-2"><Field label="Omgevingsvariabelen (JSON)" hint='Waarden als "secret:naam" worden uit de versleutelde sleutels gehaald.'><JsonInput value={f.env} onChange={(v) => setF({ ...f, env: v as Record<string, string> })} rows={3} /></Field></div>
          </>
        )}
      </div>
      <ErrorNote error={save.error} />
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Annuleren</button><button className="btn btn-primary" disabled={!f.name} onClick={() => save.mutate()}>Opslaan</button></div>
    </Modal>
  );
}

function ImportModal({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const m = useMutation({ mutationFn: () => api<{ created: string[]; skipped: string[] }>("/api/mcp/import", { body: { config: text } }) });
  return (
    <Modal title="Configuratie importeren" onClose={onClose} wide>
      <p className="mb-2 text-sm text-muted">Plak de inhoud van claude_desktop_config.json, .mcp.json, .vscode/mcp.json of ~/.codex/config.toml.</p>
      <textarea className="input font-mono text-xs" rows={12} value={text} onChange={(e) => setText(e.target.value)} />
      <ErrorNote error={m.error} />
      {m.data && <p className="mt-2 text-sm text-done">Toegevoegd: {m.data.created.join(", ") || "geen"}{m.data.skipped.length ? `. Overgeslagen (bestond al): ${m.data.skipped.join(", ")}` : ""}</p>}
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Sluiten</button><button className="btn btn-primary" disabled={!text.trim()} onClick={() => m.mutate()}>Importeren</button></div>
    </Modal>
  );
}

function CallModal({ server, tool, onClose }: { server: Server; tool: Tool; onClose: () => void }) {
  const [args, setArgs] = useState<unknown>({});
  const m = useMutation({ mutationFn: () => api<unknown>(`/api/mcp/servers/${server.id}/call`, { body: { tool: tool.name, arguments: args } }) });
  return (
    <Modal title={`${tool.name} uitvoeren`} onClose={onClose} wide>
      <p className="mb-2 text-sm text-muted">{tool.description}</p>
      {tool.input_schema && <details className="mb-2 text-xs"><summary className="cursor-pointer text-muted">Invoerschema</summary><pre className="overflow-auto">{JSON.stringify(tool.input_schema, null, 2)}</pre></details>}
      <Field label="Argumenten (JSON)"><JsonInput value={args} onChange={setArgs} rows={5} /></Field>
      <ErrorNote error={m.error} />
      {m.data !== undefined && <pre className="mt-3 max-h-72 overflow-auto rounded bg-ink p-3 text-xs">{JSON.stringify(m.data, null, 2)}</pre>}
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Sluiten</button><button className="btn btn-primary" onClick={() => m.mutate()} disabled={m.isPending}>Uitvoeren</button></div>
    </Modal>
  );
}
