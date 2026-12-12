"use client";
import { useCallback, useEffect, useState } from "react";
import { KeyRound, Activity, ExternalLink, FileText, Trash2, CheckCircle2, XCircle } from "lucide-react";
import { api, type AgentInfo, type ProviderInfo } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/components/shell";
import { ErrorBox, Modal, PageHeader, StatusBadge } from "@/components/ui";

function CredentialRow({ name, source, onSaved }: { name: string; source: string | null; onSaved: () => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const secret = !/(base_url|voice_id|client_id)$/.test(name);
  const save = async () => {
    setBusy(true); setError(null);
    try { await api("/providers/credentials", { method: "PUT", json: { name, value } }); setValue(""); onSaved(); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm(`${t("delete")} ${name}?`)) return;
    try { await api(`/providers/credentials/${name}`, { method: "DELETE" }); onSaved(); } catch (e: any) { setError(e.message); }
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <code className="text-xs text-slate-400">{name.toUpperCase()}</code>
        {source ? <span className="badge bg-emerald-500/10 text-emerald-300 ring-emerald-500/20">{source === "env" ? ".env" : "dashboard"}</span>
          : <span className="badge bg-white/5 text-slate-500 ring-white/10">—</span>}
      </div>
      {source !== "env" && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) save(); }}>
          <input className="input flex-1 py-2 text-sm" type={secret ? "password" : "text"} autoComplete="off" value={value}
            onChange={(e) => setValue(e.target.value)} placeholder={source ? "••••••••" : name} aria-label={name} />
          <button className="btn-primary px-3 py-2 text-xs" disabled={busy || !value.trim()}>{t("save")}</button>
          {source === "dashboard" && <button type="button" className="btn-ghost px-2.5 py-2" onClick={remove} aria-label={t("delete")}><Trash2 size={14} /></button>}
        </form>
      )}
      <ErrorBox message={error} />
    </div>
  );
}

export default function SettingsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const isAdmin = user.role === "admin";
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [checks, setChecks] = useState<Record<string, { ok: boolean; detail?: string } | "busy">>({});
  const [skill, setSkill] = useState<{ key: string; name: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [p, a] = await Promise.all([api<ProviderInfo[]>("/providers"), api<AgentInfo[]>("/agents")]);
      setProviders(p); setAgents(a);
    } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const check = async (name: string) => {
    setChecks((c) => ({ ...c, [name]: "busy" }));
    try { const r = await api<{ ok: boolean; detail?: string }>(`/providers/${name}/check`, { method: "POST" }); setChecks((c) => ({ ...c, [name]: r })); }
    catch (e: any) { setChecks((c) => ({ ...c, [name]: { ok: false, detail: e.message } })); }
  };
  const openSkill = async (a: AgentInfo) => {
    try { const r = await api<{ skill: string }>(`/agents/${a.key}/skill`); setSkill({ key: a.key, name: a.name, text: r.skill }); }
    catch (e: any) { setError(e.message); }
  };

  return (
    <>
      <PageHeader title={t("settings")} subtitle={t("key_hint")} />
      <ErrorBox message={error} />

      <div className="grid gap-4 lg:grid-cols-2">
        {providers.map((p) => {
          const c = checks[p.name];
          return (
            <section key={p.name} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-2 font-semibold text-white">{p.label}
                    <a href={p.docs_url} target="_blank" rel="noopener noreferrer" className="text-slate-500 hover:text-slate-300" aria-label="docs"><ExternalLink size={13} /></a></h2>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {p.kinds.map((k) => <span key={k} className="badge bg-white/5 text-slate-300 ring-white/10">{k}</span>)}
                    <span className={`badge ${p.paid ? "bg-amber-500/10 text-amber-300 ring-amber-500/20" : "bg-emerald-500/10 text-emerald-300 ring-emerald-500/20"}`}>{p.paid ? t("paid") : t("free")}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={p.configured ? "configured" : "not_configured"} />
                  {isAdmin && p.name !== "youtube" && p.configured && (
                    <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => check(p.name)} disabled={c === "busy"}><Activity size={14} />{t("check")}</button>
                  )}
                </div>
              </div>
              {c && c !== "busy" && (
                <p className={`mt-3 flex items-center gap-1.5 text-xs ${c.ok ? "text-emerald-300" : "text-rose-300"}`}>
                  {c.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}{c.detail ?? (c.ok ? "OK" : t("error"))}</p>
              )}
              {p.oauth_configured !== undefined && <p className="mt-3 text-xs text-slate-400">OAuth: {p.oauth_configured ? t("configured") : t("not_configured")}</p>}
              {p.models.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-xs">
                    <tbody>
                      {p.models.map((m) => (
                        <tr key={`${m.kind}-${m.id}`} className="border-t border-white/[0.05]">
                          <td className="py-1.5 pe-3 text-slate-200">{m.label}{m.default && <span className="ms-1.5 text-brand-300">★</span>}</td>
                          <td className="py-1.5 pe-3 text-slate-500">{m.kind}</td>
                          <td className="py-1.5 text-end tabular-nums text-slate-400">
                            {m.input_per_mtok || m.output_per_mtok ? `$${m.input_per_mtok} / $${m.output_per_mtok} per MTok`
                              : m.unit_price ? `$${m.unit_price} / ${m.unit}` : t("free")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {isAdmin && Object.keys(p.credentials).length > 0 && (
                <div className="mt-4 space-y-3 border-t border-white/[0.06] pt-4">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300"><KeyRound size={13} />{t("api_key")}</p>
                  {Object.entries(p.credentials).map(([n, src]) => <CredentialRow key={n} name={n} source={src} onSaved={load} />)}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <section className="card mt-8 overflow-hidden">
        <h2 className="border-b border-white/[0.06] px-5 py-4 font-semibold text-white">{t("agents")} ({agents.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="table-head">#</th><th className="table-head">{t("name")}</th><th className="table-head">{t("capability")}</th><th className="table-head">{t("required")}</th><th className="table-head" /></tr></thead>
            <tbody>
              {agents.map((a) => (
                <tr key={a.key}>
                  <td className="table-cell tabular-nums text-slate-500">{a.order + 1}</td>
                  <td className="table-cell"><div className="font-medium text-slate-100">{a.name}</div><div className="text-xs text-slate-500">{a.description}</div></td>
                  <td className="table-cell text-slate-400">{a.capability}</td>
                  <td className="table-cell">{a.required ? "✓" : ""}</td>
                  <td className="table-cell text-end">{a.has_skill && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => openSkill(a)}><FileText size={14} />{t("view_skill")}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={!!skill} onClose={() => setSkill(null)} title={skill ? `${skill.name} — SKILL.md` : ""} wide>
        <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap rounded-xl bg-black/40 p-4 text-xs leading-relaxed text-slate-300">{skill?.text}</pre>
      </Modal>
    </>
  );
}
