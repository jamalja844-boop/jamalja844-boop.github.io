import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, fmtDate, fmtUsd } from "../lib/api";
import type { Job } from "../lib/types";
import { Empty, Modal, PageHeader, Progress, Status } from "../components/ui";

const KIND: Record<string, string> = { produce: "Volledige productie", plan: "Storyboard", scene: "Scène", export: "Export", model_install: "Model installeren" };

export default function Jobs() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [logs, setLogs] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["jobs", filter], queryFn: () => api<Job[]>(`/api/jobs?limit=200${filter ? `&status=${filter}` : ""}`), refetchInterval: 3000 });
  const act = useMutation({ mutationFn: ({ id, a }: { id: string; a: string }) => api(`/api/jobs/${id}/${a}`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["jobs"] }) });
  return (
    <>
      <PageHeader title="Wachtrij" intro="Taken blijven bewaard in de database. Na een herstart of storing gaan ze verder vanaf de laatst voltooide stap."
        actions={<select className="input w-48" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter op status">
          <option value="">Alle statussen</option>{["queued", "running", "awaiting_approval", "succeeded", "failed", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>} />
      {q.data?.length === 0 ? <Empty>Geen taken.</Empty> : (
        <div className="panel overflow-x-auto">
          <table className="table">
            <thead><tr><th>Taak</th><th>Status</th><th className="w-48">Voortgang</th><th>Kosten</th><th>Gestart</th><th /></tr></thead>
            <tbody>
              {q.data?.map((j) => (
                <tr key={j.id}>
                  <td>{j.project_id ? <Link className="hover:underline" to={`/projects/${j.project_id}`}>{KIND[j.kind] ?? j.kind}</Link> : KIND[j.kind] ?? j.kind}
                    {j.error && <div className="max-w-sm text-xs text-fail">{j.error}</div>}</td>
                  <td><Status value={j.status} />{j.attempts > 1 && <div className="text-xs text-muted">poging {j.attempts}/{j.max_attempts}</div>}</td>
                  <td><div className="mb-1 text-xs text-muted">{j.step}</div><Progress value={j.progress} /></td>
                  <td className="whitespace-nowrap">{fmtUsd(j.cost_actual)}<div className="text-xs text-muted">schatting {fmtUsd(j.cost_estimate)}</div></td>
                  <td className="whitespace-nowrap text-muted">{fmtDate(j.started_at ?? j.created_at)}</td>
                  <td className="whitespace-nowrap text-right">
                    <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setLogs(j.id)}>Logboek</button>
                    {["queued", "running", "awaiting_approval"].includes(j.status) && <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => act.mutate({ id: j.id, a: "cancel" })}>Annuleren</button>}
                    {["failed", "cancelled"].includes(j.status) && <button className="btn px-2 py-1 text-xs" onClick={() => act.mutate({ id: j.id, a: "resume" })}>Hervatten</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {logs && <LogModal id={logs} onClose={() => setLogs(null)} />}
    </>
  );
}

function LogModal({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ["logs", id], queryFn: () => api<{ ts: string; level: string; message: string }[]>(`/api/jobs/${id}/logs`), refetchInterval: 3000 });
  return (
    <Modal title="Logboek" onClose={onClose} wide>
      <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded bg-ink p-3 text-xs leading-relaxed">
        {q.data?.map((l) => `${new Date(l.ts).toLocaleTimeString("nl-NL")} ${l.level === "info" ? "" : l.level.toUpperCase() + " "}${l.message}`).join("\n") || "Nog geen regels."}
      </pre>
    </Modal>
  );
}
