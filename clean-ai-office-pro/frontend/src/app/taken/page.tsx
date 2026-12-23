"use client";
import { FormEvent, useState } from "react";
import { Badge, Field, Loading, PageHead, Progress, Tabs, useToast } from "@/components/ui";
import { api, d, dt, useApi } from "@/lib/api";

export default function Tasks() {
  const [tab, setTab] = useState("open,bezig,wachtend");
  const { data, reload } = useApi<any[]>(`/tasks?status=${tab}`, 6000);
  const { data: agents } = useApi<any[]>("/agents");
  const { data: wfs } = useApi<any[]>("/workflows", 8000);
  const [form, setForm] = useState({ agent_key: "directie", title: "", priority: "normaal", due_date: "" });
  const toast = useToast();
  const names = Object.fromEntries((agents || []).map((a) => [a.key, a.name]));
  const add = async (e: FormEvent) => {
    e.preventDefault();
    await api("/tasks", { method: "POST", json: { ...form, due_date: form.due_date || null } });
    setForm({ ...form, title: "" });
    toast("Taak toegewezen");
    reload();
  };
  const run = async (id: number) => { await api(`/tasks/${id}/run`, { method: "POST" }); reload(); };
  const set = async (id: number, status: string) => { await api(`/tasks/${id}`, { method: "PATCH", json: { status } }); reload(); };
  return (
    <>
      <PageHead title="Takenbeheer" sub="Taken van en voor de AI-medewerkers" />
      <form className="card" onSubmit={add} style={{ marginBottom: 16 }}>
        <div className="form-grid">
          <Field label="AI-medewerker"><select value={form.agent_key} onChange={(e) => setForm({ ...form, agent_key: e.target.value })}>{(agents || []).map((a) => <option key={a.key} value={a.key}>{a.name} · {a.title}</option>)}</select></Field>
          <Field label="Opdracht"><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="bv. Controleer dubbele afspraken" /></Field>
          <Field label="Prioriteit"><select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{["laag", "normaal", "hoog", "spoed"].map((p) => <option key={p}>{p}</option>)}</select></Field>
          <Field label="Deadline"><input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></Field>
        </div>
        <button className="btn primary">Taak toewijzen</button>
      </form>
      <Tabs tabs={[["open,bezig,wachtend", "Open"], ["gereed", "Gereed"], ["open,bezig,wachtend,gereed,mislukt,afgewezen,geannuleerd", "Alles"], ["workflows", "Workflows"]]} value={tab} onChange={setTab} />
      {tab === "workflows" ? (
        <div className="card"><table><thead><tr><th>Workflow</th><th>Status</th><th>Stap</th><th>Gestart</th></tr></thead><tbody>
          {(wfs || []).map((w) => <tr key={w.id}><td>{w.title}</td><td><Badge s={w.status} /></td><td>{w.current_step + 1}/{w.steps.length} · {w.steps[w.current_step]?.titel}</td><td className="small">{dt(w.created_at)}</td></tr>)}
        </tbody></table></div>
      ) : !data ? <Loading /> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Medewerker</th><th>Taak</th><th>Status</th><th>Prioriteit</th><th>Deadline</th><th>Voortgang</th><th></th></tr></thead>
          <tbody>{data.map((t) => (
            <tr key={t.id}>
              <td><a href={`/agenten/${t.agent_key}`}>{names[t.agent_key] || t.agent_key}</a></td>
              <td>{t.title}{t.result?.tekst && <details className="small muted"><summary>Resultaat</summary><pre className="wrap">{t.result.tekst}</pre></details>}</td>
              <td><Badge s={t.status} /></td><td>{t.priority}</td><td className="small">{d(t.due_date)}</td>
              <td style={{ minWidth: 90 }}><Progress v={t.progress} /></td>
              <td style={{ whiteSpace: "nowrap" }}>{t.action ? <a className="btn sm" href="/commandocentrum">AI-team</a> : t.status !== "gereed" && <><button className="btn sm" onClick={() => run(t.id)}>▶</button> <button className="btn sm" onClick={() => set(t.id, "gereed")}>✓</button></>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
