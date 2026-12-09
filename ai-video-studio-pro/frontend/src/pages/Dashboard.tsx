import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, fmtDate, fmtDuration, fmtUsd } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Job, Project } from "../lib/types";
import { Empty, PageHeader, Progress, Section, Status } from "../components/ui";

export default function Dashboard() {
  const { user } = useAuth();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api<Project[]>("/api/projects") });
  const jobs = useQuery({ queryKey: ["jobs", "active"], queryFn: () => api<Job[]>("/api/jobs?limit=20"), refetchInterval: 4000 });
  const settings = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<{ values: Record<string, number>; month_spent: number }>("/api/admin/settings"), enabled: user?.role === "admin" });
  const active = (jobs.data ?? []).filter((j) => ["queued", "running", "awaiting_approval"].includes(j.status));
  const done = (projects.data ?? []).filter((p) => p.status === "done").length;

  return (
    <>
      <PageHeader title={`Welkom${user?.full_name ? `, ${user.full_name}` : ""}`} intro="Wat er nu in de studio gebeurt."
        actions={<Link className="btn btn-primary" to="/new">Nieuwe video maken</Link>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Videoprojecten" value={projects.data?.length ?? "–"} sub={`${done} klaar`} />
        <Stat label="Taken bezig of in wachtrij" value={active.length} sub={active.some((j) => j.status === "awaiting_approval") ? "Er wacht een taak op budgetgoedkeuring" : "Geen blokkades"} />
        {settings.data && <Stat label="Besteed deze maand" value={fmtUsd(settings.data.month_spent)} sub={`Limiet ${fmtUsd(settings.data.values["budget.monthly_limit"])}`} />}
      </div>
      <Section title="Lopende productie">
        {active.length === 0 ? <Empty>Er draait niets. Start een video vanuit <Link className="text-tally underline" to="/new">Nieuwe video</Link>.</Empty> : (
          <ul className="space-y-3">
            {active.map((j) => (
              <li key={j.id} className="rounded-md border border-line p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <Link to={j.project_id ? `/projects/${j.project_id}` : "/jobs"} className="font-medium hover:underline">{j.kind === "produce" ? "Volledige productie" : j.kind}</Link>
                  <span className="flex items-center gap-2 text-muted">{j.step} <Status value={j.status} /></span>
                </div>
                <Progress value={j.progress} />
                {j.error && <p className="mt-2 text-sm text-fail">{j.error}</p>}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Recente projecten" actions={<Link className="text-sm text-muted hover:text-text" to="/projects">Alle projecten</Link>}>
        {projects.data?.length ? (
          <table className="table">
            <thead><tr><th>Titel</th><th>Lengte</th><th>Status</th><th className="hidden sm:table-cell">Bijgewerkt</th></tr></thead>
            <tbody>
              {projects.data.slice(0, 6).map((p) => (
                <tr key={p.id}>
                  <td><Link className="hover:underline" to={`/projects/${p.id}`}>{p.title}</Link></td>
                  <td>{fmtDuration(p.duration_seconds)}</td>
                  <td><Status value={p.status} /></td>
                  <td className="hidden text-muted sm:table-cell">{fmtDate(p.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>Nog geen projecten.</Empty>}
      </Section>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub: string }) {
  return (
    <div className="panel p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="font-cond text-3xl font-semibold">{value}</div>
      <div className="text-xs text-muted">{sub}</div>
    </div>
  );
}
