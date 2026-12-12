"use client";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Clapperboard, ArrowUpRight } from "lucide-react";
import { api, type AgentInfo, type Channel, type Project, type ProviderInfo } from "@/lib/api";
import { LANGS, useI18n } from "@/lib/i18n";
import { useAuth } from "@/components/shell";
import { modelOptions } from "@/lib/models";
import { Empty, ErrorBox, Modal, PageHeader, ProgressBar, StatusBadge, usd } from "@/components/ui";

const KINDS = [
  { key: "llm", label: "LLM (tekst)" },
  { key: "image", label: "Image" },
  { key: "tts", label: "Voice (TTS)" },
] as const;

function ProjectsInner() {
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [items, setItems] = useState<Project[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<number | "all">("all");
  const [form, setForm] = useState({
    channel_id: 0, title: "", topic: "", language: "nl", video_format: "short", target_duration_sec: 45,
    manual_script: "", budget_usd: 2, model_selection: {} as Record<string, string>, agents_enabled: [] as string[],
  });

  const load = () => api<Project[]>("/projects").then(setItems).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    api<Channel[]>("/channels").then((c) => { setChannels(c); if (c[0]) setForm((f) => ({ ...f, channel_id: c[0].id, language: c[0].language })); });
    api<ProviderInfo[]>("/providers").then(setProviders);
    api<AgentInfo[]>("/agents").then((a) => { setAgents(a); setForm((f) => ({ ...f, agents_enabled: a.map((x) => x.key) })); });
    const id = setInterval(load, 6000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { if (params.get("new")) setOpen(true); }, [params]);

  const optional = useMemo(() => agents.filter((a) => !a.required), [agents]);
  const shown = items.filter((p) => filter === "all" || p.channel_id === filter);

  const create = async (start: boolean) => {
    setError(null);
    try {
      const body = { ...form, manual_script: form.manual_script.trim() || null };
      const p = await api<Project>("/projects", { method: "POST", json: body });
      if (start) await api(`/projects/${p.id}/runs`, { method: "POST" });
      router.push(`/projects/${p.id}`);
    } catch (e: any) { setError(e.message); }
  };

  return (
    <>
      <PageHeader title={t("projects")}
        actions={<>
          <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value === "all" ? "all" : Number(e.target.value))} aria-label={t("channels")}>
            <option value="all">{t("all")} {t("channels").toLowerCase()}</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {user.role !== "viewer" && <button className="btn-primary" onClick={() => setOpen(true)} disabled={!channels.length}><Plus size={16} />{t("new_project")}</button>}
        </>} />
      {!channels.length && <div className="mb-4"><Empty>{t("no_channels")} <Link className="text-brand-300 hover:underline" href="/channels">{t("new_channel")} →</Link></Empty></div>}
      {shown.length === 0 ? channels.length > 0 && <Empty icon={<Clapperboard className="text-slate-600" size={32} />}>{t("no_projects")}</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead><tr><th className="table-head">{t("title")}</th><th className="table-head">{t("channels")}</th><th className="table-head">{t("format")}</th><th className="table-head">{t("progress")}</th><th className="table-head">{t("spent")}</th><th className="table-head">{t("status")}</th><th className="table-head" /></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="cursor-pointer transition hover:bg-white/[0.02]" onClick={() => router.push(`/projects/${p.id}`)}>
                  <td className="table-cell"><div className="font-medium text-slate-100">{p.title}</div><div className="max-w-xs truncate text-xs text-slate-500">{p.topic}</div></td>
                  <td className="table-cell text-slate-400">{p.channel_name}</td>
                  <td className="table-cell text-slate-400">{t(p.video_format)} · {p.language.toUpperCase()}</td>
                  <td className="table-cell w-40">{p.last_run ? <ProgressBar value={p.last_run.progress} /> : <span className="text-slate-600">—</span>}</td>
                  <td className="table-cell tabular-nums text-slate-300">{usd(p.spent_usd)}</td>
                  <td className="table-cell"><StatusBadge status={p.status} /></td>
                  <td className="table-cell"><Link href={`/projects/${p.id}`} aria-label={t("open")}><ArrowUpRight size={16} className="text-slate-500 rtl:-scale-x-100" /></Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={t("new_project")} wide>
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); create(true); }}>
          <ErrorBox message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">{t("channels")}</label><select className="input" value={form.channel_id} onChange={(e) => setForm({ ...form, channel_id: Number(e.target.value) })}>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="label">{t("language")}</label><select className="input" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>{LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></div>
          </div>
          <div><label className="label">{t("title")}</label><input className="input" required maxLength={255} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><label className="label">{t("topic")}</label><textarea className="input min-h-20" required minLength={3} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} /></div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><label className="label">{t("format")}</label><select className="input" value={form.video_format} onChange={(e) => setForm({ ...form, video_format: e.target.value, target_duration_sec: e.target.value === "short" ? 45 : 180 })}><option value="short">{t("short")}</option><option value="long">{t("long")}</option></select></div>
            <div><label className="label">{t("duration")}</label><input type="number" className="input" min={10} max={form.video_format === "short" ? 180 : 3600} value={form.target_duration_sec} onChange={(e) => setForm({ ...form, target_duration_sec: Number(e.target.value) })} /></div>
            <div><label className="label">{t("budget")}</label><input type="number" step="0.5" min={0} max={1000} className="input" value={form.budget_usd} onChange={(e) => setForm({ ...form, budget_usd: Number(e.target.value) })} /></div>
          </div>
          <div>
            <label className="label">{t("manual_script")}</label>
            <textarea className="input min-h-28" dir="auto" value={form.manual_script} onChange={(e) => setForm({ ...form, manual_script: e.target.value })} />
            <p className="mt-1 text-xs text-slate-500">{t("manual_script_hint")}</p>
          </div>
          <fieldset className="rounded-xl border border-white/5 p-4">
            <legend className="px-2 text-xs font-medium uppercase tracking-wide text-slate-400">{t("models")}</legend>
            <div className="grid gap-3">
              {KINDS.map((k) => (
                <div key={k.key}><label className="label">{k.label}</label>
                  <select className="input" value={form.model_selection[k.key] ?? ""} onChange={(e) => {
                    const ms = { ...form.model_selection };
                    if (e.target.value) ms[k.key] = e.target.value; else delete ms[k.key];
                    setForm({ ...form, model_selection: ms });
                  }}>
                    <option value="">{t("model_auto")}</option>
                    {modelOptions(providers, k.key).map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </fieldset>
          <fieldset className="rounded-xl border border-white/5 p-4">
            <legend className="px-2 text-xs font-medium uppercase tracking-wide text-slate-400">{t("optional_agents")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {optional.map((a) => (
                <label key={a.key} className="flex items-start gap-2 text-sm text-slate-300">
                  <input type="checkbox" className="mt-1 accent-violet-500" checked={form.agents_enabled.includes(a.key)}
                    onChange={(e) => setForm({ ...form, agents_enabled: e.target.checked ? [...form.agents_enabled, a.key] : form.agents_enabled.filter((x) => x !== a.key) })} />
                  <span><span className="font-medium text-slate-200">{a.name}</span><span className="block text-xs text-slate-500">{a.description}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="rounded-xl bg-amber-500/5 px-4 py-3 text-xs text-amber-200/80 ring-1 ring-amber-500/20">{t("cost_warning")} {t("publish_warning")}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => create(false)}>{t("save")}</button>
            <button className="btn-primary">{t("start_run")}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export default function ProjectsPage() {
  return <Suspense><ProjectsInner /></Suspense>;
}
