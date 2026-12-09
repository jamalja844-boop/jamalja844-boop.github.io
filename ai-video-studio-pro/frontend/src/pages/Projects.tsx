import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, fmtDate, fmtDuration, fmtUsd, mediaUrl } from "../lib/api";
import type { Project } from "../lib/types";
import { Empty, PageHeader, Status } from "../components/ui";

export default function Projects() {
  const q = useQuery({ queryKey: ["projects"], queryFn: () => api<Project[]>("/api/projects") });
  return (
    <>
      <PageHeader title="Videoprojecten" actions={<Link className="btn btn-primary" to="/new">Nieuwe video</Link>} />
      {q.data?.length === 0 && <Empty>Nog geen projecten. <Link className="text-tally underline" to="/new">Maak je eerste video</Link>.</Empty>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {q.data?.map((p) => (
          <Link key={p.id} to={`/projects/${p.id}`} className="panel block overflow-hidden hover:border-tally/60">
            <div className="grid aspect-video place-items-center bg-ink text-muted">
              {p.output_url ? <video src={mediaUrl(p.output_url)} preload="metadata" muted className="h-full w-full object-cover" /> : <span className="text-sm">{p.resolution}, {p.aspect_ratio}</span>}
            </div>
            <div className="p-3">
              <div className="mb-1 flex items-start justify-between gap-2"><h2 className="font-semibold leading-tight">{p.title}</h2><Status value={p.status} /></div>
              <p className="text-sm text-muted">{fmtDuration(p.duration_seconds)}, {p.resolution}, kosten {fmtUsd(p.cost_actual)}</p>
              <p className="text-xs text-muted">{fmtDate(p.updated_at)}</p>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
