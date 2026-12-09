import { useEffect, useState, type ReactNode } from "react";
import { STATUS_LABEL } from "../lib/types";

export function PageHeader({ title, intro, actions }: { title: string; intro?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-semibold">{title}</h1>
        {intro && <p className="mt-1 text-muted">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="panel mb-6 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

const TONE: Record<string, string> = {
  done: "bg-done/15 text-done", succeeded: "bg-done/15 text-done", online: "bg-done/15 text-done",
  running: "bg-tally/15 text-tally", producing: "bg-tally/15 text-tally", queued: "bg-tally/10 text-tally/80",
  failed: "bg-fail/15 text-fail", offline: "bg-fail/15 text-fail", awaiting_approval: "bg-fail/10 text-fail",
};

export function Status({ value }: { value: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium ${TONE[value] ?? "bg-raised text-muted"}`}>
      {(value === "running" || value === "producing") && <span className="size-1.5 animate-pulse rounded-full bg-tally" />}
      {STATUS_LABEL[value] ?? value}
    </span>
  );
}

export function Progress({ value, working = false }: { value: number; working?: boolean }) {
  const pct = Math.round(value * 100);
  return (
    <div className="relative h-2 w-full overflow-hidden rounded bg-ink" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full bg-tally transition-[width] duration-700" style={{ width: `${pct}%` }} />
      {working && <div className="progress-sweep absolute inset-y-0 w-1/4" />}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return <p role="alert" className="rounded-md border border-fail/40 bg-fail/10 px-3 py-2 text-sm text-fail">{(error as Error).message ?? String(error)}</p>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-3 sm:p-8" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`panel w-full ${wide ? "max-w-3xl" : "max-w-lg"} p-5`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button className="btn btn-ghost" onClick={onClose} aria-label="Sluiten">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line p-8 text-center text-muted">{children}</div>;
}

export function CopyBox({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-md border border-line bg-ink p-3 pr-20 text-xs leading-relaxed">{text}</pre>
      <button className="btn absolute right-2 top-2 px-2 py-1 text-xs" onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
        {copied ? "Gekopieerd" : "Kopieer"}
      </button>
    </div>
  );
}

export function JsonInput({ value, onChange, rows = 6 }: { value: unknown; onChange: (v: unknown) => void; rows?: number }) {
  const [text, setText] = useState(() => (value && Object.keys(value as object).length ? JSON.stringify(value, null, 2) : ""));
  const [bad, setBad] = useState(false);
  return (
    <>
      <textarea className={`input font-mono text-xs ${bad ? "border-fail" : ""}`} rows={rows} value={text}
        onChange={(e) => {
          setText(e.target.value);
          try { onChange(e.target.value.trim() ? JSON.parse(e.target.value) : {}); setBad(false); } catch { setBad(true); }
        }} />
      {bad && <span className="text-xs text-fail">Geen geldige JSON</span>}
    </>
  );
}
