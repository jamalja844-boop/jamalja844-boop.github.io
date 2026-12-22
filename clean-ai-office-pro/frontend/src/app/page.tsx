"use client";
import { Avatar } from "@/components/Avatar";
import Workflow from "@/components/Workflow";
import { Badge, Kpi, Loading, PageHead, Progress, useToast } from "@/components/ui";
import { api, dt, eur, num, useApi } from "@/lib/api";
import { useState } from "react";

const STATUS_LABEL: Record<string, string> = { beschikbaar: "Beschikbaar", bezig: "Bezig", wachtend: "Wachtend", gereed: "Gereed" };

export default function Dashboard() {
  const { data, error, reload } = useApi<any>("/dashboard", 4000);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;
  const k = data.kpi;
  const runBriefing = async () => {
    setBusy(true);
    await api("/briefing/run", { method: "POST" }).catch((e) => toast(e.message));
    await reload();
    setBusy(false);
    toast("Managementoverzicht is bijgewerkt");
  };
  return (
    <>
      <PageHead title="Digitaal kantoor" sub={`Goedendag Jamal — ${new Date().toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })}`}>
        <button className="btn primary" onClick={runBriefing} disabled={busy}>{busy ? "Bezig…" : "📊 Managementoverzicht nu maken"}</button>
        <a className="btn" href="/groepschat">💬 Groepschat</a>
      </PageHead>

      <div className="kpis">
        <Kpi v={k.goedkeuringen} l="Wacht op uw goedkeuring" href="/goedkeuringen" />
        <Kpi v={k.open_taken} l="Openstaande taken" href="/taken" />
        <Kpi v={k.diensten_vandaag} l="Diensten vandaag" href="/planning" />
        <Kpi v={k.diensten_zonder_medewerker} l="Diensten zonder medewerker (week)" href="/planning" />
        <Kpi v={num(k.uren_deze_week)} l="Geplande uren deze week" href="/planning" />
        <Kpi v={k.open_meldingen} l="Open klantmeldingen" href="/klantenservice" />
        <Kpi v={eur(k.openstaand_bedrag)} l="Openstaande facturen" href="/financieel" />
        <Kpi v={`${k.klanten} / ${k.locaties}`} l="Klanten / locaties" href="/klanten" />
      </div>

      <h2>AI-medewerkers</h2>
      <div className="office" style={{ marginBottom: 22 }}>
        {data.agents.map((a: any) => (
          <a key={a.key} href={`/agenten/${a.key}`} className="desk" style={{ ["--c" as any]: a.color }}>
            <div className="who">
              <Avatar k={a.key} color={a.color} size={52} status={a.status} />
              <div>
                <div className="name">{a.name}</div>
                <div className="role">{a.title}</div>
              </div>
            </div>
            <div className="row">
              <span className={`dot st-${a.status}`} />
              <span className="small">{STATUS_LABEL[a.status] || a.status}</span>
            </div>
            <div className="task">{a.current_task || (a.status === "beschikbaar" ? "Klaar voor een nieuwe opdracht" : "")}</div>
            <Progress v={a.status === "beschikbaar" ? 0 : a.progress} />
          </a>
        ))}
      </div>

      <div className="grid g2">
        <div>
          <h2>Live samenwerking</h2>
          {data.workflows.length === 0 && <div className="card muted">Nog geen workflows. Een offerteaanvraag via Klantenservice start de samenwerking automatisch.</div>}
          {data.workflows.map((w: any) => <Workflow key={w.id} wf={w} />)}
        </div>
        <div className="stack">
          <div className="card">
            <h2>Managementoverzicht</h2>
            {data.laatste_briefing ? (
              <>
                <div className="small muted" style={{ marginBottom: 6 }}>Gemaakt {dt(data.laatste_briefing.created_at)} · dagelijks automatisch om 08:00</div>
                <pre className="wrap" style={{ maxHeight: 360, overflow: "auto" }}>{data.laatste_briefing.content}</pre>
              </>
            ) : <p className="muted">Nog geen overzicht. Het wordt elke ochtend om 08:00 gemaakt, of klik op de knop hierboven.</p>}
          </div>
          <div className="card">
            <h2>Recente activiteit</h2>
            <table><tbody>
              {data.activiteit.map((l: any) => (
                <tr key={l.id}><td className="small muted" style={{ whiteSpace: "nowrap" }}>{dt(l.ts)}</td><td className="small">{l.actor}</td><td className="small">{l.action.replace(/_/g, " ")}</td><td>{l.level !== "info" && <Badge s={l.level === "fout" ? "fout" : "waarschuwing"} />}</td></tr>
              ))}
            </tbody></table>
          </div>
        </div>
      </div>
    </>
  );
}
