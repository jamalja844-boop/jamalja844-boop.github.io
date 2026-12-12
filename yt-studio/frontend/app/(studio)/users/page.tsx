"use client";
import { useCallback, useEffect, useState } from "react";
import { UserPlus, ShieldCheck } from "lucide-react";
import { api, type User } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/components/shell";
import { Empty, ErrorBox, Modal, PageHeader } from "@/components/ui";

type AuditRow = { id: number; user: string | null; action: string; entity: string | null; entity_id: number | null; data: Record<string, unknown>; created_at: string };

export default function UsersPage() {
  const { t } = useI18n();
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ email: "", full_name: "", password: "", role: "editor", language: "nl" });
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [u, a] = await Promise.all([api<User[]>("/users"), api<AuditRow[]>("/audit?limit=100")]);
      setUsers(u); setAudit(a);
    } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { if (me.role === "admin") load(); }, [load, me.role]);

  if (me.role !== "admin") return <Empty icon={<ShieldCheck />}>403 — admin</Empty>;

  const update = async (id: number, body: Partial<Pick<User, "role" | "is_active">>) => {
    setError(null);
    try { await api(`/users/${id}`, { method: "PATCH", json: body }); await load(); } catch (e: any) { setError(e.message); }
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setFormError(null);
    try {
      await api("/users", { method: "POST", json: form });
      setOpen(false); setForm({ email: "", full_name: "", password: "", role: "editor", language: "nl" }); await load();
    } catch (err: any) { setFormError(err.message); }
  };

  return (
    <>
      <PageHeader title={t("users")} actions={<button className="btn-primary" onClick={() => setOpen(true)}><UserPlus size={16} />{t("add_user")}</button>} />
      <ErrorBox message={error} />
      <section className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="table-head">{t("name")}</th><th className="table-head">{t("email")}</th><th className="table-head">{t("role")}</th><th className="table-head">{t("active")}</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td className="table-cell font-medium text-slate-100">{u.full_name || "—"}</td>
                <td className="table-cell text-slate-400">{u.email}</td>
                <td className="table-cell">
                  <select className="input w-32 py-1.5" value={u.role} disabled={u.id === me.id} aria-label={t("role")}
                    onChange={(e) => update(u.id, { role: e.target.value as User["role"] })}>
                    <option value="admin">admin</option><option value="editor">editor</option><option value="viewer">viewer</option>
                  </select>
                </td>
                <td className="table-cell">
                  <input type="checkbox" className="h-4 w-4 accent-brand-500" checked={u.is_active} disabled={u.id === me.id} aria-label={t("active")}
                    onChange={(e) => update(u.id, { is_active: e.target.checked })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card mt-8 overflow-x-auto">
        <h2 className="px-4 py-4 font-semibold text-white">{t("audit")}</h2>
        <table className="w-full">
          <thead><tr><th className="table-head">Tijd</th><th className="table-head">{t("email")}</th><th className="table-head">Actie</th><th className="table-head">Object</th></tr></thead>
          <tbody>
            {audit.map((r) => (
              <tr key={r.id}>
                <td className="table-cell whitespace-nowrap text-xs text-slate-500">{new Date(r.created_at).toLocaleString()}</td>
                <td className="table-cell text-xs text-slate-400">{r.user ?? "—"}</td>
                <td className="table-cell"><code className="text-xs text-brand-300">{r.action}</code></td>
                <td className="table-cell text-xs text-slate-400">{r.entity ? `${r.entity}${r.entity_id ? ` #${r.entity_id}` : ""}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title={t("add_user")}>
        <form onSubmit={create} className="space-y-4">
          <div><label className="label" htmlFor="u-name">{t("name")}</label><input id="u-name" className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
          <div><label className="label" htmlFor="u-email">{t("email")}</label><input id="u-email" type="email" required className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div><label className="label" htmlFor="u-pw">{t("password")}</label><input id="u-pw" type="password" required minLength={10} autoComplete="new-password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <p className="mt-1 text-xs text-slate-500">≥ 10 tekens, 1 hoofdletter, 1 cijfer</p></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="u-role">{t("role")}</label><select id="u-role" className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="admin">admin</option><option value="editor">editor</option><option value="viewer">viewer</option></select></div>
            <div><label className="label" htmlFor="u-lang">{t("language")}</label><select id="u-lang" className="input" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}><option value="nl">Nederlands</option><option value="en">English</option><option value="ar">العربية</option></select></div>
          </div>
          <ErrorBox message={formError} />
          <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{t("cancel")}</button><button className="btn-primary">{t("save")}</button></div>
        </form>
      </Modal>
    </>
  );
}
