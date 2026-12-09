import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fmtDate } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CopyBox, ErrorNote, Field, PageHeader, Section } from "../components/ui";

export default function Account() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const tokens = useQuery({ queryKey: ["tokens"], queryFn: () => api<{ id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; expires_at: string | null; revoked: boolean }[]>("/api/auth/tokens") });
  const change = useMutation({ mutationFn: () => api("/api/auth/password", { body: pw }), onSuccess: () => setPw({ current_password: "", new_password: "" }) });
  const create = useMutation({ mutationFn: () => api<{ token: string }>("/api/auth/tokens", { body: { name } }), onSuccess: (d) => { setCreated(d.token); setName(""); qc.invalidateQueries({ queryKey: ["tokens"] }); } });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/api/auth/tokens/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["tokens"] }) });
  return (
    <>
      <PageHeader title="Account" intro={`${user?.email}, rol ${user?.role}`} />
      <Section title="API-tokens">
        <p className="mb-3 text-sm text-muted">Voor MCP-clients (Claude Code, Codex) en scripts. Een token geeft dezelfde rechten als jouw account.</p>
        <div className="mb-3 flex gap-2"><input className="input" placeholder="Naam, bijv. Claude Code laptop" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn btn-primary" disabled={!name} onClick={() => create.mutate()}>Token maken</button></div>
        {created && <div className="mb-3"><p className="mb-1 text-sm text-tally">Kopieer dit token nu. Het wordt niet opnieuw getoond.</p><CopyBox text={created} /></div>}
        <table className="table"><thead><tr><th>Naam</th><th>Begin</th><th>Laatst gebruikt</th><th>Verloopt</th><th /></tr></thead>
          <tbody>{tokens.data?.map((t) => <tr key={t.id} className={t.revoked ? "opacity-40" : ""}><td>{t.name}</td><td><code>{t.prefix}…</code></td><td>{fmtDate(t.last_used_at)}</td><td>{fmtDate(t.expires_at)}</td><td className="text-right">{!t.revoked && <button className="btn btn-ghost px-2 py-1 text-xs text-fail" onClick={() => revoke.mutate(t.id)}>Intrekken</button>}</td></tr>)}</tbody></table>
      </Section>
      <Section title="Wachtwoord wijzigen">
        <div className="grid max-w-md gap-3">
          <Field label="Huidig wachtwoord"><input type="password" className="input" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
          <Field label="Nieuw wachtwoord"><input type="password" className="input" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
          <ErrorNote error={change.error} />{change.isSuccess && <p className="text-sm text-done">Wachtwoord gewijzigd.</p>}
          <button className="btn btn-primary w-fit" onClick={() => change.mutate()}>Wachtwoord wijzigen</button>
        </div>
      </Section>
    </>
  );
}
