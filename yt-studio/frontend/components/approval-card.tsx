"use client";
import Link from "next/link";
import { useState } from "react";
import { Wallet, Upload, Loader2, AlertTriangle } from "lucide-react";
import { api, type Approval } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { ErrorBox, usd } from "@/components/ui";

export function ApprovalCard({ a, onDone, showProject = true }: { a: Approval; onDone: () => void; showProject?: boolean }) {
  const { t } = useI18n();
  const [privacy, setPrivacy] = useState<"private" | "unlisted" | "public">("private");
  const [confirmPublic, setConfirmPublic] = useState(false);
  const [exportOnly, setExportOnly] = useState(!a.payload?.channel_connected);
  const [title, setTitle] = useState<string>(a.payload?.title ?? "");
  const [description, setDescription] = useState<string>(a.payload?.description ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (kind: "approve" | "reject") => {
    setBusy(true); setError(null);
    try {
      const json = kind === "reject" ? { note } : a.kind === "publish"
        ? { privacy, confirm_public: confirmPublic, export_only: exportOnly, title, description, note }
        : { note };
      await api(`/approvals/${a.id}/${kind}`, { method: "POST", json });
      onDone();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const publicBlocked = a.kind === "publish" && privacy === "public" && !confirmPublic && !exportOnly;

  return (
    <article className="card space-y-4 p-5 animate-fade-up">
      <header className="flex flex-wrap items-center gap-3">
        <span className={`grid h-9 w-9 place-items-center rounded-xl ${a.kind === "cost" ? "bg-amber-500/15 text-amber-300" : "bg-brand-500/15 text-brand-300"}`}>
          {a.kind === "cost" ? <Wallet size={18} /> : <Upload size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-white">{a.kind === "cost" ? t("cost_approval") : t("publish_approval")}</h3>
          {showProject && <Link href={`/projects/${a.project_id}`} className="text-xs text-slate-400 hover:text-brand-300">{a.project_title}</Link>}
        </div>
        {a.kind === "cost" && <span className="text-2xl font-semibold tabular-nums text-amber-200">{usd(a.amount_usd)}</span>}
      </header>
      <ErrorBox message={error} />

      {a.kind === "cost" && (
        <div className="rounded-xl bg-white/[0.03] p-4 text-sm">
          <p className="mb-2 text-slate-400">{t("estimated_cost")} (+15% marge):</p>
          {Object.entries(a.payload?.breakdown ?? {}).map(([k, v]) => (
            <div key={k} className="flex justify-between py-0.5"><span className="text-slate-300">{k}</span><span className="tabular-nums text-slate-200">{usd(Number(v))}</span></div>
          ))}
          <p className="mt-3 text-xs text-slate-500">{t("spent")}: {usd(a.payload?.spent_usd ?? 0)} · {t("budget")}: {usd(a.payload?.project_cap_usd ?? 0)}</p>
        </div>
      )}

      {a.kind === "publish" && (
        <div className="space-y-3">
          <div><label className="label">{t("title")}</label><input className="input" dir="auto" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><label className="label">{t("description")}</label><textarea className="input min-h-24" dir="auto" maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          {a.payload?.tags?.length > 0 && <div className="flex flex-wrap gap-1.5">{a.payload.tags.map((tg: string) => <span key={tg} className="badge bg-white/5 text-slate-300 ring-white/10">{tg}</span>)}</div>}
          {a.payload?.qc_summary && <p className="text-xs text-emerald-300/80">QC: {a.payload.qc_summary}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">{t("privacy")}</label>
              <select className="input" value={privacy} disabled={exportOnly} onChange={(e) => { setPrivacy(e.target.value as any); setConfirmPublic(false); }}>
                <option value="private">{t("private")}</option><option value="unlisted">{t("unlisted")}</option><option value="public">{t("public")}</option>
              </select>
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-300">
              <input type="checkbox" className="accent-violet-500" checked={exportOnly} onChange={(e) => setExportOnly(e.target.checked)} />{t("export_only")}
            </label>
          </div>
          {!a.payload?.channel_connected && <p className="flex items-center gap-2 text-xs text-amber-300"><AlertTriangle size={14} />{t("not_connected")} — {t("export_only")}</p>}
          {privacy === "public" && !exportOnly && (
            <label className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-100">
              <input type="checkbox" className="mt-1 accent-rose-500" checked={confirmPublic} onChange={(e) => setConfirmPublic(e.target.checked)} />{t("confirm_public")}
            </label>
          )}
        </div>
      )}
      <div><label className="label">{t("note")}</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <div className="flex justify-end gap-2">
        <button className="btn-danger" disabled={busy} onClick={() => act("reject")}>{t("reject")}</button>
        <button className="btn-primary" disabled={busy || publicBlocked} onClick={() => act("approve")}>{busy && <Loader2 size={16} className="animate-spin" />}{t("approve")}</button>
      </div>
    </article>
  );
}
