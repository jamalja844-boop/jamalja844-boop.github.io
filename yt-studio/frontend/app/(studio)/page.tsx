"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Wallet, ShieldCheck, Activity, Clapperboard, CheckCircle2, XCircle, ArrowUpRight } from "lucide-react";
import { api, type Approval, type Project } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { PageHeader, ProgressBar, StatCard, StatusBadge, usd } from "@/components/ui";

type Costs = { month_spent_usd: number; monthly_budget_usd: number; by_provider: { provider: string; cost_usd: number }[] };
type Sys = { database: boolean; queue: { mode: string; ok: boolean; workers?: number }; ffmpeg: boolean; espeak: boolean;
  capabilities: Record<string, boolean>; youtube: { data_api: boolean; oauth: boolean }; skills_loaded: number; agents: number };

function Dot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center justify-between py-2 text-sm">
      <span className="text-slate-300">{label}</span>
      {ok ? <CheckCircle2 size={16} className="text-emerald-400" /> : <XCircle size={16} className="text-slate-600" />}
    </div>
  );
}

export default function Dashboard() {
  const { t } = useI18n();
  const [projects, setProjects] = useState<Project[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [costs, setCosts] = useState<Costs | null>(null);
  const [sys, setSys] = useState<Sys | null>(null);

  useEffect(() => {
    const load = () => {
      api<Project[]>("/projects").then(setProjects).catch(() => {});
      api<Approval[]>("/approvals").then(setApprovals).catch(() => {});
      api<Costs>("/costs/summary").then(setCosts).catch(() => {});
      api<Sys>("/system/status").then(setSys).catch(() => {});
    };
    load();
    const id = setInterval(load, 8000);
    return () => clearInterval(id);
  }, []);

  const active = projects.filter((p) => ["queued", "running", "awaiting_approval"].includes(p.status)).length;
  const pct = costs ? Math.min(100, (costs.month_spent_usd / Math.max(costs.monthly_budget_usd, 0.01)) * 100) : 0;

  return (
    <>
      <PageHeader title={t("overview")} subtitle={t("tagline")}
        actions={<Link href="/projects?new=1" className="btn-primary"><Clapperboard size={16} />{t("new_project")}</Link>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("month_cost")} icon={<Wallet size={18} />} value={costs ? usd(costs.month_spent_usd) : "—"}
          hint={costs && <div className="mt-2 space-y-1.5"><ProgressBar value={pct} /><span>{usd(costs.monthly_budget_usd)} {t("of_budget")}</span></div>} />
        <StatCard label={t("pending_approvals")} icon={<ShieldCheck size={18} />} value={approvals.length} tone="amber"
          hint={<Link href="/approvals" className="text-amber-300/80 hover:underline">{t("open")} →</Link>} />
        <StatCard label={t("active_runs")} icon={<Activity size={18} />} value={active} tone="sky" />
        <StatCard label={t("total_projects")} icon={<Clapperboard size={18} />} value={projects.length} tone="emerald" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="card overflow-hidden lg:col-span-2">
          <h2 className="border-b border-white/5 px-5 py-4 text-sm font-semibold text-white">{t("recent_projects")}</h2>
          {projects.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">{t("no_projects")}</p> : (
            <ul>
              {projects.slice(0, 8).map((p) => (
                <li key={p.id} className="border-t border-white/[0.04] first:border-0">
                  <Link href={`/projects/${p.id}`} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-white/[0.03]">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-100">{p.title}</div>
                      <div className="text-xs text-slate-500">{p.channel_name} · {p.language.toUpperCase()} · {t(p.video_format)}</div>
                      {p.last_run && ["running", "queued"].includes(p.last_run.status) && <div className="mt-2 max-w-xs"><ProgressBar value={p.last_run.progress} /></div>}
                    </div>
                    <span className="hidden text-xs tabular-nums text-slate-500 sm:block">{usd(p.spent_usd)}</span>
                    <StatusBadge status={p.status} />
                    <ArrowUpRight size={16} className="text-slate-600 rtl:-scale-x-100" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-6">
          <div className="card p-5">
            <h2 className="mb-2 text-sm font-semibold text-white">{t("system")}</h2>
            {sys ? (
              <div className="divide-y divide-white/5">
                <Dot ok={sys.database} label="PostgreSQL" />
                <Dot ok={sys.queue.ok} label={`Queue (${sys.queue.mode}${sys.queue.workers !== undefined ? ` · ${sys.queue.workers} workers` : ""})`} />
                <Dot ok={sys.ffmpeg} label="FFmpeg" />
                <Dot ok={sys.capabilities.llm} label="LLM" />
                <Dot ok={sys.capabilities.image} label="Image" />
                <Dot ok={sys.capabilities.tts} label="Voice (TTS)" />
                <Dot ok={sys.youtube.data_api} label="YouTube Data API" />
                <Dot ok={sys.youtube.oauth} label="YouTube OAuth" />
                <Dot ok={sys.skills_loaded === sys.agents} label={`SKILL.md (${sys.skills_loaded}/${sys.agents})`} />
              </div>
            ) : <div className="h-40 animate-pulse rounded-xl bg-white/[0.03]" />}
          </div>
          {costs && costs.by_provider.length > 0 && (
            <div className="card p-5">
              <h2 className="mb-3 text-sm font-semibold text-white">{t("spent")}</h2>
              {costs.by_provider.map((c) => (
                <div key={c.provider} className="flex justify-between py-1 text-sm"><span className="text-slate-400">{c.provider}</span><span className="tabular-nums text-slate-200">{usd(c.cost_usd)}</span></div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
