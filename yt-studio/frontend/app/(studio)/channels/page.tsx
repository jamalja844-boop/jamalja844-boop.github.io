"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Tv, Link2, Unlink, Pencil, Trash2, BarChart3, Loader2 } from "lucide-react";
import { api, type Channel } from "@/lib/api";
import { LANGS, useI18n } from "@/lib/i18n";
import { useAuth } from "@/components/shell";
import { Empty, ErrorBox, Modal, PageHeader } from "@/components/ui";

const blank = { name: "", youtube_channel_id: "", language: "nl", niche: "", description: "", target_audience: "" };

function ChannelsInner() {
  const { t } = useI18n();
  const { user } = useAuth();
  const params = useSearchParams();
  const canEdit = user.role !== "viewer";
  const [items, setItems] = useState<Channel[]>([]);
  const [form, setForm] = useState<typeof blank & { id?: number }>(blank);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stats, setStats] = useState<Record<number, any>>({});
  const [busy, setBusy] = useState<number | null>(null);

  const load = () => api<Channel[]>("/channels").then(setItems).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const o = params.get("oauth");
    if (o) setNotice(o === "connected" ? t("connected") : `OAuth: ${o}`);
  }, [params, t]);

  const save = async () => {
    setError(null);
    try {
      const body = { ...form, youtube_channel_id: form.youtube_channel_id || null };
      if (form.id) await api(`/channels/${form.id}`, { method: "PUT", json: body });
      else await api("/channels", { method: "POST", json: body });
      setOpen(false); load();
    } catch (e: any) { setError(e.message); }
  };
  const remove = async (c: Channel) => {
    if (!confirm(`${t("delete")}: ${c.name}?`)) return;
    await api(`/channels/${c.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message));
  };
  const connect = async (c: Channel) => {
    try { const { url } = await api<{ url: string }>(`/channels/${c.id}/oauth/start`, { method: "POST" }); window.location.href = url; }
    catch (e: any) { setError(e.message); }
  };
  const disconnect = async (c: Channel) => { await api(`/channels/${c.id}/oauth/disconnect`, { method: "POST" }); load(); };
  const loadStats = async (c: Channel) => {
    setBusy(c.id);
    try { const s = await api(`/channels/${c.id}/stats`); setStats((x) => ({ ...x, [c.id]: s })); }
    catch (e: any) { setStats((x) => ({ ...x, [c.id]: { error: e.message } })); }
    finally { setBusy(null); }
  };

  return (
    <>
      <PageHeader title={t("channels")} actions={canEdit && <button className="btn-primary" onClick={() => { setForm(blank); setOpen(true); }}><Plus size={16} />{t("new_channel")}</button>} />
      <div className="mb-4 space-y-3"><ErrorBox message={error} />{notice && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{notice}</div>}</div>
      {items.length === 0 ? <Empty icon={<Tv className="text-slate-600" size={32} />}>{t("no_channels")}</Empty> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((c) => (
            <article key={c.id} className="card flex flex-col p-5 animate-fade-up">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold text-white">{c.name}</h3>
                  <p className="text-xs text-slate-500">{c.niche || "—"} · {c.language.toUpperCase()} · {c.project_count} {t("projects").toLowerCase()}</p>
                </div>
                <span className={`badge ${c.connected ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25" : "bg-slate-500/10 text-slate-400 ring-slate-500/20"}`}>{c.connected ? t("connected") : t("not_connected")}</span>
              </div>
              {c.description && <p className="mt-3 line-clamp-2 text-sm text-slate-400">{c.description}</p>}
              {stats[c.id] && (stats[c.id].error ? <p className="mt-3 text-xs text-rose-300">{stats[c.id].error}</p> : (
                <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-white/[0.03] p-3 text-center">
                  {[["subscribers", stats[c.id].subscribers], ["views", stats[c.id].views], ["videos", stats[c.id].videos]].map(([k, v]) => (
                    <div key={k}><dt className="text-[11px] text-slate-500">{t(k)}</dt><dd className="text-sm font-semibold tabular-nums text-white">{Number(v).toLocaleString()}</dd></div>
                  ))}
                </dl>
              ))}
              <div className="mt-5 flex flex-wrap gap-2">
                {c.youtube_channel_id && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => loadStats(c)} disabled={busy === c.id}>{busy === c.id ? <Loader2 size={14} className="animate-spin" /> : <BarChart3 size={14} />}{t("stats")}</button>}
                {canEdit && (c.connected
                  ? <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => disconnect(c)}><Unlink size={14} />{t("disconnect")}</button>
                  : <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => connect(c)}><Link2 size={14} />{t("connect_youtube")}</button>)}
                {canEdit && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => { setForm({ ...c, youtube_channel_id: c.youtube_channel_id ?? "" }); setOpen(true); }}><Pencil size={14} />{t("edit")}</button>}
                {canEdit && <button className="btn-danger px-3 py-1.5 text-xs" onClick={() => remove(c)} aria-label={t("delete")}><Trash2 size={14} /></button>}
              </div>
            </article>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={form.id ? t("edit") : t("new_channel")}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <ErrorBox message={error} />
          <div><label className="label">{t("name")}</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">{t("language")}</label><select className="input" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>{LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></div>
            <div><label className="label">{t("niche")}</label><input className="input" value={form.niche} onChange={(e) => setForm({ ...form, niche: e.target.value })} /></div>
          </div>
          <div><label className="label">{t("youtube_channel_id")}</label><input className="input font-mono" placeholder="UC…" value={form.youtube_channel_id} onChange={(e) => setForm({ ...form, youtube_channel_id: e.target.value })} /></div>
          <div><label className="label">{t("description")}</label><textarea className="input min-h-20" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div><label className="label">{t("target_audience")}</label><textarea className="input min-h-16" value={form.target_audience} onChange={(e) => setForm({ ...form, target_audience: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{t("cancel")}</button><button className="btn-primary">{t("save")}</button></div>
        </form>
      </Modal>
    </>
  );
}

export default function ChannelsPage() {
  return <Suspense><ChannelsInner /></Suspense>;
}
