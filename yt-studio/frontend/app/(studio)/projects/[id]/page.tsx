"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { Play, RotateCcw, Square, Calculator, ChevronDown, Download, ExternalLink, ArrowLeft, Trash2 } from "lucide-react";
import { api, type Approval, type Artifact, type Project, type Run, type Step } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/components/shell";
import { ApprovalCard } from "@/components/approval-card";
import { ErrorBox, PageHeader, ProgressBar, StatusBadge, usd } from "@/components/ui";
import { useRouter } from "next/navigation";

const ACTIVE = ["queued", "running", "awaiting_approval"];

function StepRow({ s, index }: { s: Step; index: number }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const qc = s.agent === "quality-control" && s.output?.checks;
  return (
    <li className="relative ps-10">
      <span className={`absolute start-3 top-4 h-full w-px ${index === 15 ? "hidden" : "bg-white/[0.06]"}`} />
      <span className={`absolute start-0 top-2.5 grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold ring-4 ring-ink-900 ${s.status === "completed" ? "bg-emerald-500/20 text-emerald-300" : s.status === "running" ? "bg-sky-500/20 text-sky-300" : s.status === "failed" ? "bg-rose-500/20 text-rose-300" : s.status === "awaiting_approval" ? "bg-amber-500/20 text-amber-300" : "bg-white/5 text-slate-500"}`}>{index + 1}</span>
      <button className="flex w-full flex-wrap items-center gap-3 rounded-xl px-3 py-2.5 text-start transition hover:bg-white/[0.03]" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-slate-100">{s.name}</span>
          <span className="block text-xs text-slate-500">{[s.provider, s.model].filter(Boolean).join(" · ") || "—"}{s.attempts > 1 ? ` · ${s.attempts}×` : ""}</span>
        </span>
        {s.cost_usd > 0 && <span className="text-xs tabular-nums text-slate-400">{usd(s.cost_usd)}</span>}
        <StatusBadge status={s.status} />
        <ChevronDown size={16} className={`text-slate-500 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {s.error && <p className={`mx-3 mb-2 text-xs ${s.status === "skipped" ? "text-slate-500" : "text-rose-300"}`}>{s.error}</p>}
      {open && (
        <div className="mx-3 mb-3 space-y-3">
          {qc && (
            <div className="rounded-xl bg-white/[0.03] p-3">
              <p className="mb-2 text-xs font-medium text-slate-300">{t("qc_report")}: {s.output?.summary}</p>
              <ul className="grid gap-1 sm:grid-cols-2">{s.output!.checks.map((c: any, i: number) => (
                <li key={i} className="flex items-start gap-2 text-xs"><span className={c.passed ? "text-emerald-400" : c.severity === "critical" ? "text-rose-400" : "text-amber-400"}>{c.passed ? "✓" : "✕"}</span><span className="text-slate-300">{c.name}<span className="text-slate-500"> {c.detail}</span></span></li>
              ))}</ul>
            </div>
          )}
          {s.output && <pre className="max-h-80 overflow-auto rounded-xl bg-black/40 p-3 text-[11px] leading-relaxed text-slate-300" dir="auto">{JSON.stringify(s.output, null, 2)}</pre>}
        </div>
      )}
    </li>
  );
}

export default function ProjectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const canEdit = user.role !== "viewer";
  const [project, setProject] = useState<Project | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [estimate, setEstimate] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const p = await api<Project>(`/projects/${id}`);
      setProject(p);
      if (p.last_run) setRun(await api<Run>(`/runs/${p.last_run.id}`));
      setArtifacts(await api<Artifact[]>(`/projects/${id}/artifacts`));
      setApprovals((await api<Approval[]>("/approvals?status=pending")).filter((a) => a.project_id === Number(id)));
    } catch (e: any) { setError(e.message); }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const active = run && ACTIVE.includes(run.status);
    const timer = setInterval(load, active ? 2000 : 10000);
    return () => clearInterval(timer);
  }, [run, load]);

  const action = async (fn: () => Promise<unknown>) => { setError(null); try { await fn(); await load(); } catch (e: any) { setError(e.message); } };
  if (!project) return <div className="h-64 animate-pulse rounded-2xl bg-white/[0.03]" />;

  const latest = (kind: string) => artifacts.find((a) => a.kind === kind && (!run || a.step_id === null || run.steps.some((s) => s.id === a.step_id)));
  const video = latest("video"), thumb = latest("thumbnail"), audio = latest("audio");
  const images = artifacts.filter((a) => a.kind === "image" && run?.steps.some((s) => s.id === a.step_id)).sort((a, b) => (a.meta.scene ?? 0) - (b.meta.scene ?? 0));
  const seo = run?.steps.find((s) => s.agent === "youtube-seo")?.output;
  const isActive = run && ACTIVE.includes(run.status);

  return (
    <>
      <Link href="/projects" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft size={14} className="rtl:-scale-x-100" />{t("projects")}</Link>
      <PageHeader title={project.title} subtitle={`${project.channel_name} · ${project.language.toUpperCase()} · ${t(project.video_format)} · ${project.target_duration_sec}s`}
        actions={canEdit && <>
          <button className="btn-ghost" onClick={() => action(async () => setEstimate(await api(`/projects/${id}/estimate`)))}><Calculator size={16} />{t("estimate")}</button>
          {!isActive && <button className="btn-primary" onClick={() => action(() => api(`/projects/${id}/runs`, { method: "POST" }))}><Play size={16} />{t("start_run")}</button>}
          {run?.status === "failed" && <button className="btn-ghost" onClick={() => action(() => api(`/runs/${run.id}/retry`, { method: "POST" }))}><RotateCcw size={16} />{t("retry")}</button>}
          {isActive && <button className="btn-danger" onClick={() => action(() => api(`/runs/${run!.id}/cancel`, { method: "POST" }))}><Square size={14} />{t("cancel_run")}</button>}
          {!isActive && <button className="btn-danger" aria-label={t("delete")} onClick={() => confirm(`${t("delete")}?`) && action(async () => { await api(`/projects/${id}`, { method: "DELETE" }); router.push("/projects"); })}><Trash2 size={14} /></button>}
        </>} />
      <div className="mb-6 space-y-3">
        <ErrorBox message={error} />
        {estimate && (
          <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
            <span className="font-medium text-white">{t("estimated_cost")}: {usd(estimate.total_usd)}</span>
            {Object.entries(estimate.breakdown).filter(([, v]) => Number(v) > 0).map(([k, v]) => <span key={k} className="text-slate-400">{k}: {usd(Number(v))}</span>)}
            <span className="text-xs text-slate-500">{estimate.note}</span>
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs uppercase tracking-wide text-slate-500">{t("status")}</div><div className="mt-2 flex items-center gap-3">{run ? <StatusBadge status={run.status} /> : <StatusBadge status={project.status} />}{run?.current_agent && <span className="text-xs text-slate-400">{run.current_agent}</span>}</div>{run && <div className="mt-3"><ProgressBar value={run.progress} /></div>}</div>
        <div className="card p-4"><div className="text-xs uppercase tracking-wide text-slate-500">{t("spent")}</div><div className="mt-1 text-2xl font-semibold tabular-nums text-white">{usd(project.spent_usd)}</div><div className="text-xs text-slate-500">{t("approved_budget")}: {usd(project.approved_budget_usd)} · max {usd(project.budget_usd)}</div></div>
        <div className="card p-4"><div className="text-xs uppercase tracking-wide text-slate-500">YouTube</div>{project.youtube_video_id ? <a className="mt-2 inline-flex items-center gap-1 text-sm text-brand-300 hover:underline" target="_blank" rel="noopener noreferrer" href={`https://www.youtube.com/watch?v=${project.youtube_video_id}`}>{project.youtube_video_id}<ExternalLink size={12} /></a> : <div className="mt-2 text-sm text-slate-500">—</div>}</div>
      </div>
      {run?.error && <div className="mt-4"><ErrorBox message={run.error} /></div>}

      {approvals.length > 0 && canEdit && <div className="mt-6 grid gap-4 lg:grid-cols-2">{approvals.map((a) => <ApprovalCard key={a.id} a={a} onDone={load} showProject={false} />)}</div>}

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <section className="card p-4 xl:col-span-3">
          <h2 className="mb-3 px-1 text-sm font-semibold text-white">{t("agents")}</h2>
          {run ? <ol className="space-y-0.5">{run.steps.map((s, i) => <StepRow key={s.id} s={s} index={i} />)}</ol> : <p className="px-1 py-8 text-center text-sm text-slate-500">—</p>}
        </section>

        <section className="space-y-6 xl:col-span-2">
          {video && (
            <div className="card overflow-hidden">
              <video key={video.id} controls preload="metadata" className={`w-full bg-black ${project.video_format === "short" ? "mx-auto max-h-[70vh] w-auto" : ""}`} src={video.url} poster={thumb?.url} />
              <div className="flex items-center justify-between p-3 text-xs text-slate-400">
                <span>{video.meta.width}×{video.meta.height} · {Number(video.meta.duration).toFixed(1)}s</span>
                <a className="btn-ghost px-3 py-1.5 text-xs" href={`${video.url}?download=true`}><Download size={14} />{t("download")}</a>
              </div>
            </div>
          )}
          {thumb && <div className="card p-3"><p className="mb-2 text-xs font-medium text-slate-400">{t("thumbnail")}</p><img src={thumb.url} alt={t("thumbnail")} className="w-full rounded-lg" /></div>}
          {audio && <div className="card p-3"><p className="mb-2 text-xs font-medium text-slate-400">{t("audio")}</p><audio controls src={audio.url} className="w-full" /></div>}
          {seo && (
            <div className="card space-y-2 p-4" dir="auto">
              <p className="text-xs font-medium text-slate-400">{t("metadata")}</p>
              <p className="font-medium text-white">{seo.title}</p>
              <p className="whitespace-pre-line text-sm text-slate-400">{seo.description}</p>
              <div className="flex flex-wrap gap-1.5">{(seo.tags ?? []).map((tg: string) => <span key={tg} className="badge bg-white/5 text-slate-300 ring-white/10">{tg}</span>)}</div>
            </div>
          )}
          {images.length > 0 && (
            <div className="card p-3">
              <p className="mb-2 text-xs font-medium text-slate-400">{t("images")}</p>
              <div className={`grid gap-2 ${project.video_format === "short" ? "grid-cols-4" : "grid-cols-2"}`}>{images.map((im) => <img key={im.id} src={im.url} alt={`scene ${im.meta.scene}`} loading="lazy" className="w-full rounded-md" />)}</div>
            </div>
          )}
        </section>
      </div>

      {run && run.events.length > 0 && (
        <section className="card mt-6 p-4">
          <h2 className="mb-3 text-sm font-semibold text-white">{t("events")}</h2>
          <ol className="max-h-80 space-y-1 overflow-auto font-mono text-xs">
            {[...run.events].reverse().map((e) => (
              <li key={e.id} className="flex gap-3"><span className="shrink-0 text-slate-600">{new Date(e.created_at).toLocaleTimeString()}</span>
                <span className={e.level === "error" ? "text-rose-300" : e.level === "warning" ? "text-amber-300" : "text-slate-300"}>{e.agent && <span className="text-slate-500">[{e.agent}] </span>}{e.message}</span></li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
