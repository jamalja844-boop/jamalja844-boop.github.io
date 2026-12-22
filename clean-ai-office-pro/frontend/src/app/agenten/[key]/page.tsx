"use client";
import { use } from "react";
import { Avatar } from "@/components/Avatar";
import Chat from "@/components/Chat";
import { Badge, Loading, Progress, useToast } from "@/components/ui";
import { api, d, eur, useApi } from "@/lib/api";

export default function AgentPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = use(params);
  const { data: agents } = useApi<any[]>("/agents", 5000);
  const { data: tasks, reload } = useApi<any[]>(`/tasks?agent=${key}`, 8000);
  const toast = useToast();
  if (!agents) return <Loading />;
  const a = agents.find((x) => x.key === key);
  if (!a) return <div className="alert bad">Onbekende AI-medewerker</div>;
  const run = async (id: number) => { await api(`/tasks/${id}/run`, { method: "POST" }).catch((e) => toast(e.message)); reload(); };
  const done = async (id: number) => { await api(`/tasks/${id}`, { method: "PATCH", json: { status: "gereed" } }); reload(); };
  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0,2fr) minmax(280px,1fr)" }}>
      <div>
        <div className="row" style={{ marginBottom: 12 }}>
          <Avatar k={a.key} color={a.color} size={56} status={a.status} />
          <div>
            <h1>{a.name} · {a.title}</h1>
            <div className="row"><Badge s={a.status} />{a.current_task && <span className="small muted">{a.current_task}</span>}</div>
          </div>
        </div>
        <Chat channel={`agent:${key}`} agents={agents} examples={a.voorbeelden} />
      </div>
      <div className="stack">
        <div className="card">
          <h3>Verantwoordelijkheden</h3>
          <p className="small">{a.description}</p>
          <h3 style={{ marginTop: 10 }}>Rechten</h3>
          <div className="row">{a.permissions.map((p: string) => <span key={p} className="badge">{p}</span>)}</div>
          <h3 style={{ marginTop: 10 }}>AI-kosten deze maand</h3>
          <p className="small">{eur(a.kosten_maand)} van budget {eur(a.monthly_budget_eur)} · model: {a.llm_provider === "auto" ? "standaard" : a.llm_provider}</p>
          <Progress v={(a.kosten_maand / Math.max(a.monthly_budget_eur, 0.01)) * 100} />
        </div>
        <div className="card">
          <h3>Taken ({tasks?.filter((t) => t.status !== "gereed").length || 0} open)</h3>
          {(tasks || []).slice(0, 25).map((t) => (
            <div key={t.id} style={{ borderBottom: "1px solid var(--line)", padding: "8px 0" }}>
              <div className="row"><Badge s={t.status} /><Badge s={t.priority === "hoog" || t.priority === "spoed" ? "hoog" : ""}>{t.priority}</Badge>{t.due_date && <span className="small muted">deadline {d(t.due_date)}</span>}</div>
              <div className="small" style={{ margin: "4px 0" }}>{t.title}</div>
              {t.result?.tekst && <details className="small muted"><summary>Resultaat</summary><pre className="wrap">{t.result.tekst}</pre></details>}
              {t.status !== "gereed" && (
                <div className="row"><button className="btn sm" onClick={() => run(t.id)}>▶ Uitvoeren</button><button className="btn sm ghost" onClick={() => done(t.id)}>✓ Gereed</button></div>
              )}
            </div>
          ))}
          {tasks?.length === 0 && <p className="muted small">Geen taken.</p>}
        </div>
      </div>
    </div>
  );
}
