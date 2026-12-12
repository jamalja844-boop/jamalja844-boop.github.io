"use client";
import { X, Loader2, CheckCircle2, XCircle, Clock, PauseCircle, MinusCircle, CircleDashed } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n";

const STATUS: Record<string, { cls: string; icon: ReactNode }> = {
  completed: { cls: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25", icon: <CheckCircle2 size={12} /> },
  published: { cls: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25", icon: <CheckCircle2 size={12} /> },
  approved: { cls: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25", icon: <CheckCircle2 size={12} /> },
  running: { cls: "bg-sky-500/10 text-sky-300 ring-sky-500/25", icon: <Loader2 size={12} className="animate-spin" /> },
  queued: { cls: "bg-sky-500/10 text-sky-300 ring-sky-500/25", icon: <Clock size={12} /> },
  awaiting_approval: { cls: "bg-amber-500/10 text-amber-300 ring-amber-500/25", icon: <PauseCircle size={12} /> },
  pending: { cls: "bg-slate-500/10 text-slate-400 ring-slate-500/20", icon: <CircleDashed size={12} /> },
  draft: { cls: "bg-slate-500/10 text-slate-400 ring-slate-500/20", icon: <CircleDashed size={12} /> },
  skipped: { cls: "bg-slate-500/10 text-slate-400 ring-slate-500/20", icon: <MinusCircle size={12} /> },
  failed: { cls: "bg-rose-500/10 text-rose-300 ring-rose-500/25", icon: <XCircle size={12} /> },
  rejected: { cls: "bg-rose-500/10 text-rose-300 ring-rose-500/25", icon: <XCircle size={12} /> },
  configured: { cls: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25", icon: <CheckCircle2 size={12} /> },
  not_configured: { cls: "bg-slate-500/10 text-slate-400 ring-slate-500/20", icon: <MinusCircle size={12} /> },
  cancelled: { cls: "bg-slate-500/10 text-slate-400 ring-slate-500/20", icon: <MinusCircle size={12} /> },
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const s = STATUS[status] ?? STATUS.pending;
  return <span className={`badge ${s.cls}`}>{s.icon}{t(status)}</span>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 animate-fade-up">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = "brand" }: { label: string; value: ReactNode; hint?: ReactNode; icon: ReactNode; tone?: "brand" | "amber" | "emerald" | "sky" }) {
  const tones = { brand: "from-brand-500/20 text-brand-300", amber: "from-amber-500/20 text-amber-300", emerald: "from-emerald-500/20 text-emerald-300", sky: "from-sky-500/20 text-sky-300" };
  return (
    <div className="card relative overflow-hidden p-5 animate-fade-up">
      <div className={`absolute -end-8 -top-8 h-28 w-28 rounded-full bg-gradient-to-br ${tones[tone]} to-transparent blur-2xl`} />
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</span>
        <span className={tones[tone].split(" ")[1]}>{icon}</span>
      </div>
      <div className="mt-3 text-3xl font-semibold tracking-tight text-white tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`card max-h-[92vh] w-full overflow-y-auto rounded-b-none p-6 animate-fade-up sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Close"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return <div className="card flex flex-col items-center justify-center gap-3 px-6 py-16 text-center text-sm text-slate-400">{icon}{children}</div>;
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200" role="alert">{message}</div>;
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-fuchsia-500 transition-all duration-700" style={{ width: `${Math.max(2, value)}%` }} />
    </div>
  );
}

export const usd = (n: number) => `$${(n ?? 0).toFixed(n < 1 ? 4 : 2)}`;
