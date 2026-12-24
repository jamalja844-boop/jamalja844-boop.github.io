"use client";
import { createContext, ReactNode, useCallback, useContext, useState } from "react";

const STATUS_CLASS: Record<string, string> = {
  beschikbaar: "ok", gereed: "ok", goedgekeurd: "ok", uitgevoerd: "ok", betaald: "ok", definitief: "ok", opgelost: "ok",
  verzonden: "info", gekoppeld: "ok", actief: "ok", geaccepteerd: "ok", gepubliceerd: "ok", beantwoord: "ok", gewonnen: "ok",
  bezig: "info", open: "info", concept: "warn", concept_klaar: "info", in_behandeling: "info", nieuw: "info",
  geboekt: "info", ok: "ok", info: "info",
  wachtend: "warn", in_afwachting: "warn", wacht_op_goedkeuring: "warn", deels_betaald: "warn", gevraagd: "warn",
  vervallen: "bad", mislukt: "bad", afgewezen: "bad", fout: "bad", spoed: "bad", klacht: "warn", afgemeld: "bad",
  in_wachtrij: "warn", onderbroken: "bad", online: "ok", offline: "bad",
  verloren: "bad", geannuleerd: "bad", kritiek: "bad", waarschuwing: "warn", hoog: "bad", gegeven: "ok",
};

export function Badge({ s, children }: { s?: string | null; children?: ReactNode }) {
  const cls = STATUS_CLASS[s || ""] || "";
  return <span className={`badge ${cls}`}>{children ?? (s || "–").replace(/_/g, " ")}</span>;
}

export function Kpi({ v, l, href }: { v: ReactNode; l: string; href?: string }) {
  const inner = (
    <div className="kpi">
      <div className="v">{v}</div>
      <div className="l">{l}</div>
    </div>
  );
  return href ? <a href={href}>{inner}</a> : inner;
}

export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="tabs">
      {tabs.map(([k, l]) => (
        // Op een telefoon het gekozen tabblad in beeld schuiven, zonder de pagina te verplaatsen
        <button key={k} ref={value === k ? (el) => { if (el?.parentElement) el.parentElement.scrollLeft = el.offsetLeft - el.parentElement.offsetLeft - 40; } : undefined} className={value === k ? "on" : ""} onClick={() => onChange(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="btn ghost sm" style={{ marginLeft: "auto" }} onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Progress({ v }: { v: number }) {
  return (
    <div className="progress">
      <div style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <div className="muted">{sub}</div>}
      </div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

const ToastCtx = createContext<(msg: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(null), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className="toast">{msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  );
}

export function Loading({ error }: { error?: string | null }) {
  return error ? <div className="alert bad">{error}</div> : <div className="empty">Laden…</div>;
}
