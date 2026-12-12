"use client";
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api, type Approval } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/components/shell";
import { ApprovalCard } from "@/components/approval-card";
import { Empty, PageHeader, StatusBadge, usd } from "@/components/ui";

export default function ApprovalsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [pending, setPending] = useState<Approval[]>([]);
  const [history, setHistory] = useState<Approval[]>([]);
  const load = () => {
    api<Approval[]>("/approvals?status=pending").then(setPending);
    api<Approval[]>("/approvals?status=").then((a) => setHistory(a.filter((x) => x.status !== "pending").slice(0, 30)));
  };
  useEffect(() => { load(); const id = setInterval(load, 8000); return () => clearInterval(id); }, []);

  return (
    <>
      <PageHeader title={t("approvals")} subtitle={t("publish_warning")} />
      {pending.length === 0 ? <Empty icon={<ShieldCheck size={32} className="text-slate-600" />}>{t("no_approvals")}</Empty> : (
        <div className="grid gap-4 xl:grid-cols-2">
          {pending.map((a) => user.role === "viewer"
            ? <div key={a.id} className="card p-5 text-sm text-slate-300">{a.project_title} · {a.kind} · <StatusBadge status={a.status} /></div>
            : <ApprovalCard key={a.id} a={a} onDone={load} />)}
        </div>
      )}
      {history.length > 0 && (
        <section className="card mt-8 overflow-x-auto">
          <table className="w-full min-w-[560px]">
            <thead><tr><th className="table-head">{t("projects")}</th><th className="table-head">Type</th><th className="table-head">{t("estimated_cost")}</th><th className="table-head">{t("status")}</th><th className="table-head">{t("note")}</th></tr></thead>
            <tbody>{history.map((a) => (
              <tr key={a.id}><td className="table-cell">{a.project_title}</td><td className="table-cell">{a.kind === "cost" ? t("cost_approval") : t("publish_approval")}</td>
                <td className="table-cell tabular-nums">{a.kind === "cost" ? usd(a.amount_usd) : a.payload?.export_only ? t("export_only") : t(a.payload?.privacy ?? "private")}</td>
                <td className="table-cell"><StatusBadge status={a.status} /></td><td className="table-cell text-slate-400">{a.note ?? "—"}</td></tr>
            ))}</tbody>
          </table>
        </section>
      )}
    </>
  );
}
