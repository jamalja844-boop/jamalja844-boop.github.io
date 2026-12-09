import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fmtDate, fmtUsd } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { User } from "../lib/types";
import { CopyBox, Empty, ErrorNote, Field, Modal, PageHeader, Section } from "../components/ui";

const TABS = { users: "Gebruikers", secrets: "API-sleutels", budget: "Budget en instellingen", updates: "Updates", licenses: "Licenties", audit: "Auditlog", system: "Systeem" } as const;
type Tab = keyof typeof TABS;

export default function Admin() {
  const [tab, setTab] = useState<Tab>("users");
  return (
    <>
      <PageHeader title="Beheer" />
      <div role="tablist" className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t ? "border-tally text-text" : "border-transparent text-muted hover:text-text"}`}>{TABS[t]}</button>
        ))}
      </div>
      {tab === "users" && <Users />}
      {tab === "secrets" && <Secrets />}
      {tab === "budget" && <Budget />}
      {tab === "updates" && <Updates />}
      {tab === "licenses" && <Licenses />}
      {tab === "audit" && <Audit />}
      {tab === "system" && <System />}
    </>
  );
}

function Users() {
  const qc = useQueryClient();
  const { user: me } = useAuth();
  const q = useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("/api/admin/users") });
  const [edit, setEdit] = useState<Partial<User> & { password?: string } | null>(null);
  const del = useMutation({ mutationFn: (id: string) => api(`/api/admin/users/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }) });
  const save = useMutation({
    mutationFn: () => api(edit?.id ? `/api/admin/users/${edit.id}` : "/api/admin/users", { method: edit?.id ? "PUT" : "POST", body: { email: edit?.email, full_name: edit?.full_name ?? "", role: edit?.role ?? "editor", is_active: edit?.is_active !== false, password: edit?.password || null, permissions: edit?.permissions ?? [] } }),
    onSuccess: () => { setEdit(null); qc.invalidateQueries({ queryKey: ["users"] }); },
  });
  return (
    <Section title="Gebruikers en rechten" actions={<button className="btn btn-primary" onClick={() => setEdit({ role: "editor", is_active: true })}>Gebruiker toevoegen</button>}>
      <p className="mb-3 text-sm text-muted">Beheerder: alles. Editor: eigen projecten maken en produceren. Kijker: alleen bekijken.</p>
      <ErrorNote error={del.error} />
      <table className="table"><thead><tr><th>E-mail</th><th>Naam</th><th>Rol</th><th>Actief</th><th /></tr></thead>
        <tbody>{q.data?.map((u) => (
          <tr key={u.id}><td>{u.email}</td><td>{u.full_name}</td><td>{u.role}</td><td>{u.is_active ? "ja" : "nee"}</td>
            <td className="text-right"><button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setEdit(u)}>Bewerken</button>
              {u.id !== me?.id && <button className="btn btn-ghost px-2 py-1 text-xs text-fail" onClick={() => confirm(`${u.email} verwijderen?`) && del.mutate(u.id)}>Verwijderen</button>}</td></tr>))}</tbody></table>
      {edit && (
        <Modal title={edit.id ? "Gebruiker bewerken" : "Gebruiker toevoegen"} onClose={() => setEdit(null)}>
          <div className="grid gap-3">
            <Field label="E-mail"><input className="input" type="email" value={edit.email ?? ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Naam"><input className="input" value={edit.full_name ?? ""} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></Field>
            <Field label="Rol"><select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as User["role"] })}><option value="admin">Beheerder</option><option value="editor">Editor</option><option value="viewer">Kijker</option></select></Field>
            <Field label={edit.id ? "Nieuw wachtwoord (optioneel)" : "Wachtwoord"}><input className="input" type="password" autoComplete="new-password" value={edit.password ?? ""} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.is_active !== false} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> Actief</label>
            <ErrorNote error={save.error} />
            <button className="btn btn-primary" onClick={() => save.mutate()}>Opslaan</button>
          </div>
        </Modal>
      )}
    </Section>
  );
}

function Secrets() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["secrets"], queryFn: () => api<{ id: string; name: string; description: string; last4: string; updated_at: string }[]>("/api/admin/secrets") });
  const [f, setF] = useState({ name: "", value: "", description: "" });
  const save = useMutation({ mutationFn: () => api("/api/admin/secrets", { body: f }), onSuccess: () => { setF({ name: "", value: "", description: "" }); qc.invalidateQueries({ queryKey: ["secrets"] }); } });
  const del = useMutation({ mutationFn: (id: string) => api(`/api/admin/secrets/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["secrets"] }) });
  return (
    <Section title="API-sleutels">
      <p className="mb-3 text-sm text-muted">Sleutels worden versleuteld opgeslagen en nooit teruggetoond. Een sleutel met een bestaande naam wordt vervangen.</p>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_2fr_1fr_auto]">
        <input className="input" placeholder="Naam, bijv. replicate" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Naam" />
        <input className="input" type="password" autoComplete="off" placeholder="Sleutel" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} aria-label="Sleutel" />
        <input className="input" placeholder="Omschrijving" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} aria-label="Omschrijving" />
        <button className="btn btn-primary" disabled={!f.name || !f.value} onClick={() => save.mutate()}>Opslaan</button>
      </div>
      <ErrorNote error={save.error} />
      {q.data?.length ? <table className="table"><thead><tr><th>Naam</th><th>Eindigt op</th><th>Omschrijving</th><th>Gewijzigd</th><th /></tr></thead>
        <tbody>{q.data.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.last4 ? `…${s.last4}` : "–"}</td><td className="text-muted">{s.description}</td><td>{fmtDate(s.updated_at)}</td><td className="text-right"><button className="btn btn-ghost px-2 py-1 text-xs text-fail" onClick={() => confirm("Sleutel verwijderen?") && del.mutate(s.id)}>Verwijderen</button></td></tr>)}</tbody></table>
        : <Empty>Nog geen sleutels.</Empty>}
    </Section>
  );
}

function Budget() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<{ values: Record<string, unknown>; month_spent: number }>("/api/admin/settings") });
  const [v, setV] = useState<Record<string, unknown> | null>(null);
  const values = v ?? q.data?.values ?? {};
  const save = useMutation({ mutationFn: () => api("/api/admin/settings", { method: "PUT", body: { values } }), onSuccess: () => { setV(null); qc.invalidateQueries({ queryKey: ["admin-settings"] }); } });
  const set = (k: string, val: unknown) => setV({ ...values, [k]: val });
  return (
    <Section title="Budget en instellingen">
      <p className="mb-4 text-sm text-muted">Betaalde taken starten alleen als de geschatte kosten binnen het goedgekeurde projectbudget én de maandlimiet vallen. Een maandlimiet van $0 blokkeert alle betaalde taken. Deze maand besteed: {fmtUsd(q.data?.month_spent ?? 0)}.</p>
      <div className="grid max-w-xl gap-4">
        <Field label="Maandlimiet (USD)"><input type="number" min={0} step={1} className="input" value={Number(values["budget.monthly_limit"] ?? 0)} onChange={(e) => set("budget.monthly_limit", +e.target.value)} /></Field>
        <Field label="Standaardbudget per project (USD)"><input type="number" min={0} step={1} className="input" value={Number(values["budget.per_project_default"] ?? 0)} onChange={(e) => set("budget.per_project_default", +e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!values["license.commercial_enabled"]} onChange={(e) => set("license.commercial_enabled", e.target.checked)} /> Commerciële distributie activeren (licenties uitgeven)</label>
        <ErrorNote error={save.error} />{save.isSuccess && <p className="text-sm text-done">Opgeslagen.</p>}
        <button className="btn btn-primary w-fit" disabled={!v} onClick={() => save.mutate()}>Opslaan</button>
      </div>
    </Section>
  );
}

interface UpdateStatus { current_version: string; updater: { state?: string; message?: string; version?: string; at?: string }; pending_request: { action: string; version: string } | null; history: { action: string; version: string; result: string; at: string }[]; releases: { tag: string; name: string; published_at: string; prerelease: boolean; notes: string }[]; releases_error?: string }

function Updates() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["updates"], queryFn: () => api<UpdateStatus>("/api/admin/updates") });
  const [manual, setManual] = useState("");
  const req = useMutation({ mutationFn: (b: { action: string; version: string }) => api("/api/admin/updates", { body: b }), onSuccess: () => qc.invalidateQueries({ queryKey: ["updates"] }) });
  const d = q.data;
  return (
    <Section title="Software-updates">
      <p className="mb-3 text-sm text-muted">Huidige versie: <strong className="text-text">{d?.current_version}</strong>. Een update of rollback wordt uitgevoerd door de updater op de server (scripts/updater.sh). Die haalt het image uit GitHub Container Registry, controleert de gezondheid en zet bij een fout automatisch de vorige versie terug.</p>
      {d?.updater?.state && <p className="mb-3 text-sm">Laatste updaterstatus: {d.updater.state} {d.updater.version} {d.updater.message} ({fmtDate(d.updater.at)})</p>}
      {d?.pending_request && <p className="mb-3 rounded-md border border-tally/40 bg-tally/5 p-2 text-sm">Wacht op updater: {d.pending_request.action} naar {d.pending_request.version}</p>}
      <ErrorNote error={req.error} />
      {d?.releases_error && <p className="mb-2 text-sm text-muted">Releases konden niet worden opgehaald: {d.releases_error}</p>}
      <ul className="mb-4 divide-y divide-line">{d?.releases.map((r) => (
        <li key={r.tag} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
          <div><strong>{r.tag}</strong> {r.prerelease && <span className="text-tally">voorversie</span>} <span className="text-muted">{fmtDate(r.published_at)}</span>
            {r.notes && <details><summary className="cursor-pointer text-muted">Wijzigingen</summary><pre className="whitespace-pre-wrap text-xs">{r.notes}</pre></details>}</div>
          <button className="btn px-2 py-1 text-xs" onClick={() => confirm(`Installeren: ${r.tag}?`) && req.mutate({ action: "update", version: r.tag })}>Installeren</button>
        </li>))}</ul>
      <div className="flex max-w-md gap-2">
        <input className="input" placeholder="Versie voor rollback, bijv. v0.1.0" value={manual} onChange={(e) => setManual(e.target.value)} />
        <button className="btn" disabled={!manual} onClick={() => confirm(`Terugzetten naar ${manual}?`) && req.mutate({ action: "rollback", version: manual })}>Terugzetten</button>
      </div>
      {!!d?.history.length && <ul className="mt-4 text-xs text-muted">{d.history.map((h, i) => <li key={i}>{fmtDate(h.at)}: {h.action} {h.version} {h.result}</li>)}</ul>}
    </Section>
  );
}

function Licenses() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["licenses"], queryFn: () => api<{ enabled: boolean; public_key: string | null; items: { id: string; customer: string; plan: string; seats: number; expires_at: string | null; key: string; revoked: boolean; created_at: string }[] }>("/api/admin/licenses") });
  const [f, setF] = useState({ customer: "", plan: "standard", seats: 1, expires_at: "" });
  const create = useMutation({ mutationFn: () => api("/api/admin/licenses", { body: { ...f, expires_at: f.expires_at ? new Date(f.expires_at).toISOString() : null } }), onSuccess: () => qc.invalidateQueries({ queryKey: ["licenses"] }) });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/api/admin/licenses/${id}/revoke`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["licenses"] }) });
  if (q.data && !q.data.enabled) return <Section title="Licenties"><Empty>Commerciële distributie staat uit. Zet hem aan onder Budget en instellingen om licenties uit te geven.</Empty></Section>;
  return (
    <Section title="Softwarelicenties">
      <p className="mb-3 text-sm text-muted">Licenties zijn met Ed25519 ondertekend en offline te verifiëren met de publieke sleutel hieronder.</p>
      <div className="mb-4 grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <input className="input" placeholder="Klant" aria-label="Klant" value={f.customer} onChange={(e) => setF({ ...f, customer: e.target.value })} />
        <input className="input" placeholder="Plan" aria-label="Plan" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} />
        <input className="input" type="number" min={1} aria-label="Plaatsen" value={f.seats} onChange={(e) => setF({ ...f, seats: +e.target.value })} />
        <input className="input" type="date" aria-label="Verloopt op" value={f.expires_at} onChange={(e) => setF({ ...f, expires_at: e.target.value })} />
        <button className="btn btn-primary" disabled={!f.customer} onClick={() => create.mutate()}>Uitgeven</button>
      </div>
      <ErrorNote error={create.error} />
      <ul className="space-y-3">{q.data?.items.map((l) => (
        <li key={l.id} className={`rounded-md border border-line p-3 text-sm ${l.revoked ? "opacity-50" : ""}`}>
          <div className="mb-2 flex justify-between"><span>{l.customer}, {l.plan}, {l.seats} plaatsen, verloopt {fmtDate(l.expires_at)}</span>{!l.revoked ? <button className="btn btn-ghost px-2 py-1 text-xs text-fail" onClick={() => revoke.mutate(l.id)}>Intrekken</button> : <span className="text-fail">ingetrokken</span>}</div>
          <CopyBox text={l.key} />
        </li>))}</ul>
      {q.data?.public_key && <div className="mt-4"><span className="label">Publieke sleutel</span><CopyBox text={q.data.public_key} /></div>}
    </Section>
  );
}

function Audit() {
  const q = useQuery({ queryKey: ["audit"], queryFn: () => api<{ ts: string; user_id: string; action: string; detail: Record<string, unknown> }[]>("/api/admin/audit") });
  return (
    <Section title="Auditlog">
      <div className="overflow-x-auto"><table className="table"><thead><tr><th>Tijd</th><th>Actie</th><th>Details</th></tr></thead>
        <tbody>{q.data?.map((a, i) => <tr key={i}><td className="whitespace-nowrap">{fmtDate(a.ts)}</td><td>{a.action}</td><td className="text-xs text-muted">{JSON.stringify(a.detail)}</td></tr>)}</tbody></table></div>
    </Section>
  );
}

function System() {
  const q = useQuery({ queryKey: ["system"], queryFn: () => api<Record<string, unknown>>("/api/admin/system") });
  return <Section title="Systeem"><pre className="overflow-auto text-xs">{JSON.stringify(q.data, null, 2)}</pre></Section>;
}
