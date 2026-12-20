"use client";
import { useState } from "react";
import { Badge, Loading, PageHead, Tabs, useToast } from "@/components/ui";
import { api, dt, useApi } from "@/lib/api";

const JOB_NAMES: Record<string, string> = {
  managementoverzicht: "Dagelijks managementoverzicht (08:00)", backup: "Automatische back-up (02:15)", systeemcontrole: "Systeemcontrole (elk uur)",
  betalingsherinneringen: "Betalingsherinneringen voorstellen (werkdagen 09:30)", hercontroles: "Kwaliteitshercontroles (07:30)",
  inbox: "Inbox ophalen (elke 10 min, alleen met koppeling)", weekplanning: "Planning volgende week (donderdag 10:00)",
};

export default function Systeem() {
  const [tab, setTab] = useState("status");
  const { data: h, reload } = useApi<any>("/system/health?website=true");
  const { data: backups, reload: reloadB } = useApi<any[]>(tab === "backups" ? "/system/backups" : null);
  const [actor, setActor] = useState("");
  const { data: logs } = useApi<any[]>(tab === "logboek" ? `/logs?limit=500${actor ? `&actor=${encodeURIComponent(actor)}` : ""}` : null, 10000);
  const toast = useToast();

  const backup = async () => { const b = await api("/system/backup", { method: "POST" }); toast(`Back-up ${b.status}: ${b.message}`); reloadB(); };
  const runJob = async (id: string) => { try { await api(`/system/jobs/${id}/run`, { method: "POST" }); toast("Taak uitgevoerd"); reload(); } catch (e: any) { toast(e.message); } };

  return (
    <>
      <PageHead title="Systeem & logboek" sub="IT-beheerder: systeemstatus, back-ups, geplande taken en volledig activiteitenlogboek">
        <button className="btn" onClick={reload}>Opnieuw controleren</button><button className="btn primary" onClick={backup}>Back-up maken</button>
      </PageHead>
      <Tabs tabs={[["status", "Status"], ["taken", "Geplande taken"], ["backups", "Back-ups"], ["logboek", "Activiteitenlogboek"]]} value={tab} onChange={setTab} />
      {tab === "status" && (!h ? <Loading /> : <div className="card"><table><tbody>
        {h.checks.map((c: any) => <tr key={c.naam}><td>{c.ok ? "✅" : "⚠️"}</td><td><b>{c.naam}</b></td><td>{c.detail}</td></tr>)}
        <tr><td>{h.dry_run ? "🧪" : "🔴"}</td><td><b>Modus</b></td><td>{h.dry_run ? "Simulatiemodus: externe acties worden niet echt uitgevoerd" : "Live: goedgekeurde acties worden echt uitgevoerd"}</td></tr></tbody></table>
        <p className="small muted">Gecontroleerd {dt(h.tijd)}</p></div>)}
      {tab === "taken" && (!h ? <Loading /> : <div className="card"><table><thead><tr><th>Taak</th><th>Volgende run</th><th></th></tr></thead><tbody>
        {h.jobs.map((j: any) => <tr key={j.id}><td>{JOB_NAMES[j.id] || j.id}</td><td>{j.next_run ? dt(j.next_run) : <span className="muted">planner uit</span>}</td><td><button className="btn sm" onClick={() => runJob(j.id)}>Nu uitvoeren</button></td></tr>)}</tbody></table>
        <p className="small muted">De planner draait mee met de backend (ENABLE_SCHEDULER=true in backend/.env).</p></div>)}
      {tab === "backups" && (!backups ? <Loading /> : <div className="card"><table><thead><tr><th>Tijd</th><th>Soort</th><th>Grootte</th><th>Status</th><th>Bestand</th></tr></thead><tbody>
        {backups.map((b) => <tr key={b.id}><td>{dt(b.ts)}</td><td>{b.kind}</td><td>{Math.round(b.size / 1024)} KB</td><td><Badge s={b.status === "ok" ? "ok" : "fout"}>{b.status}</Badge></td><td className="mono small">{b.path.split(/[\\/]/).pop()}</td></tr>)}</tbody></table>
        <p className="small muted">De laatste 30 back-ups worden bewaard in backend/data/backups. Kopieer ze regelmatig naar een externe schijf of cloudopslag.</p></div>)}
      {tab === "logboek" && <>
        <div className="row" style={{ marginBottom: 10 }}><input placeholder="Filter op actor (bijv. planner of e-mailadres)" value={actor} onChange={(e) => setActor(e.target.value)} style={{ width: 320 }} /></div>
        {!logs ? <Loading /> : <div className="card table-wrap"><table><thead><tr><th>Tijd</th><th>Actor</th><th>Actie</th><th>Object</th><th>Details</th><th>Niveau</th></tr></thead><tbody>
          {logs.map((l) => <tr key={l.id}><td className="small">{dt(l.ts)}</td><td>{l.actor}</td><td>{l.action.replace(/_/g, " ")}</td><td className="small">{l.entity ? `${l.entity} #${l.entity_id}` : ""}</td><td className="mono small">{Object.keys(l.details || {}).length ? JSON.stringify(l.details).slice(0, 140) : ""}</td><td><Badge s={l.level}>{l.level}</Badge></td></tr>)}</tbody></table></div>}
      </>}
    </>
  );
}
