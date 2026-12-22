// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "./api";
import { t } from "./i18n";

// ------------------------------------------------------------------ mini-router
const listeners = new Set<() => void>();
export function navigate(to: string, replace = false) {
  if (replace) history.replaceState(null, "", to);
  else history.pushState(null, "", to);
  listeners.forEach((f) => f());
  window.scrollTo(0, 0);
}
window.addEventListener("popstate", () => listeners.forEach((f) => f()));
export function usePath(): string {
  const [p, setP] = useState(location.pathname + location.search);
  useEffect(() => {
    const f = () => setP(location.pathname + location.search);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  return p;
}
export function Link({ to, children, className, onClick }: { to: string; children: React.ReactNode; className?: string; onClick?: () => void }) {
  return (
    <a href={to} className={className} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); onClick?.(); navigate(to); }}>
      {children}
    </a>
  );
}
export function query(): URLSearchParams {
  return new URLSearchParams(location.search);
}

// ------------------------------------------------------------------ toast
type ToastT = { msg: string; kind: "ok" | "error" | "info" } | null;
const ToastCtx = createContext<(msg: string, kind?: "ok" | "error" | "info") => void>(() => {});
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastT>(null);
  const timer = useRef<any>(null);
  const show = (msg: string, kind: "ok" | "error" | "info" = "info") => {
    setToast({ msg, kind });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), kind === "error" ? 7000 : 3500);
  };
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && <div role="status" className={`toast ${toast.kind}`} onClick={() => setToast(null)}>{toast.msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
export function errMsg(e: unknown) {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e);
}

// ------------------------------------------------------------------ data laden
export function useApi<T>(fn: () => Promise<T>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    fn().then((d) => { if (live) { setData(d); setError(""); } })
      .catch((e) => { if (live) setError(errMsg(e)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, error, loading, reload: () => setN((x) => x + 1), setData };
}

/** Als useApi, maar toont zonder verbinding het laatst bekende antwoord (alleen bij 'geen verbinding', niet bij een weigering). */
export function useCachedApi<T = any>(key: string, fn: () => Promise<T>) {
  return useApi<T>(() => fn().then((d) => { localStorage.setItem(key, JSON.stringify(d)); return d; }).catch((e) => {
    const old = e?.status === 0 ? localStorage.getItem(key) : null;
    if (old) return JSON.parse(old) as T;
    throw e;
  }));
}

export function Loading() {
  return <div className="row muted"><div className="spinner" /> {t("loading")}</div>;
}
export function ErrorBox({ error }: { error: string }) {
  return error ? <div className="alert red">{error}</div> : null;
}

// ------------------------------------------------------------------ bouwstenen
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="ghost" onClick={onClose} aria-label={t("close")}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ text, onYes, onNo, danger }: { text: string; onYes: () => void; onNo: () => void; danger?: boolean }) {
  return (
    <Modal title={t("confirm")} onClose={onNo}>
      <p>{text}</p>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button onClick={onNo}>{t("cancel")}</button>
        <button className={danger ? "danger" : "primary"} onClick={onYes}>{t("confirm")}</button>
      </div>
    </Modal>
  );
}

export function Stat({ label, value, sub, icon }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: string }) {
  return (
    <div className="stat">
      <div className="label">{icon && <span aria-hidden>{icon}</span>}{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function Badge({ children, color }: { children: React.ReactNode; color?: "green" | "blue" | "red" | "amber" }) {
  return <span className={`badge ${color || ""}`}>{children}</span>;
}

const STATUS_COLORS: Record<string, "green" | "blue" | "red" | "amber"> = {
  goedgekeurd: "green", afgerond: "blue", actief: "blue", ingediend: "amber", afgekeurd: "red", verzonden: "green",
  mislukt: "red", concept: "amber", gepubliceerd: "green", ondertekend: "blue", open: "amber", aan_het_werk: "green",
  pauze: "amber", te_laat: "red", uitgeklokt: "blue", nog_niet_ingeklokt: "amber", aangevraagd: "amber", afgewezen: "red",
  gemeld: "red", hersteld: "green", vastgesteld: "green", lopend: "blue", beschikbaar: "green", in_gebruik: "blue",
  in_wachtrij: "amber", geaccepteerd: "green", bounce: "red", wachtrij: "amber", bezig: "blue", geverifieerd: "green",
};
export function StatusBadge({ s }: { s: string }) {
  return <Badge color={STATUS_COLORS[s]}>{(s || "").replace(/_/g, " ")}</Badge>;
}

export function Field({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return <label className={`field ${full ? "full" : ""}`}>{label}{children}</label>;
}

export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}

// ------------------------------------------------------------------ tabel met zoeken, sorteren en totalen
export type Column<R> = { key: string; label: string; num?: boolean; render?: (r: R) => React.ReactNode; sortValue?: (r: R) => any; total?: (rows: R[]) => React.ReactNode };
export function DataTable<R extends Record<string, any>>({ rows, cols, search = true, onRow, empty, rowKey, filters }: {
  rows: R[]; cols: Column<R>[]; search?: boolean; onRow?: (r: R) => void; empty?: string; rowKey?: (r: R) => any; filters?: React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: string; d: 1 | -1 } | null>(null);
  const shown = useMemo(() => {
    let out = rows;
    if (q) {
      const ql = q.toLowerCase();
      out = out.filter((r) => Object.values(r).some((v) => v != null && typeof v !== "object" && String(v).toLowerCase().includes(ql)));
    }
    if (sort) {
      const c = cols.find((c) => c.key === sort.k);
      const val = (r: R) => (c?.sortValue ? c.sortValue(r) : r[sort.k]);
      out = [...out].sort((a, b) => {
        const x = val(a), y = val(b);
        return (x > y ? 1 : x < y ? -1 : 0) * sort.d;
      });
    }
    return out;
  }, [rows, q, sort, cols]);
  const hasTotals = cols.some((c) => c.total);
  return (
    <div className="stack">
      {(search || filters) && (
        <div className="row no-print">
          {search && <input style={{ maxWidth: 280 }} placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} />}
          {filters}
          <span className="muted small">{shown.length} / {rows.length}</span>
        </div>
      )}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.key} className={c.num ? "num" : ""} onClick={() => setSort((s) => (s?.k === c.key ? { k: c.key, d: s.d === 1 ? -1 : 1 } : { k: c.key, d: 1 }))}
                  aria-sort={sort?.k === c.key ? (sort.d === 1 ? "ascending" : "descending") : "none"}>
                  {c.label}{sort?.k === c.key ? (sort.d === 1 ? " ▲" : " ▼") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={cols.length} className="muted">{empty || t("none")}</td></tr>}
            {shown.map((r, i) => (
              <tr key={rowKey ? rowKey(r) : r.id ?? i} onClick={onRow ? () => onRow(r) : undefined} style={onRow ? { cursor: "pointer" } : undefined}>
                {cols.map((c) => <td key={c.key} className={c.num ? "num" : ""}>{c.render ? c.render(r) : r[c.key]}</td>)}
              </tr>
            ))}
          </tbody>
          {hasTotals && shown.length > 0 && (
            <tfoot><tr>{cols.map((c, i) => <td key={c.key} className={c.num ? "num" : ""}>{c.total ? c.total(shown) : i === 0 ? t("total") : ""}</td>)}</tr></tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
export const sum = <R,>(rows: R[], f: (r: R) => number) => Math.round(rows.reduce((a, r) => a + (Number(f(r)) || 0), 0) * 100) / 100;

// ------------------------------------------------------------------ staafdiagram (SVG) met hover en tabelweergave
export type Series = { name: string; values: number[]; color?: string };
export function BarChart({ labels, series, height = 240, format = (v: number) => String(v), title }: {
  labels: string[]; series: Series[]; height?: number; format?: (v: number) => string; title?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const colors = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); return Math.ceil(max / p) * p; })();
  const pad = { l: 44, r: 8, t: 10, b: 44 };
  const iw = Math.max(50, w - pad.l - pad.r), ih = height - pad.t - pad.b;
  const band = iw / Math.max(labels.length, 1);
  const gap = 2;
  const bw = Math.max(2, Math.min(36, (band * 0.7) / series.length - gap));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * nice);
  const every = Math.ceil(labels.length / Math.max(1, Math.floor(iw / 60)));
  return (
    <div className="chart" ref={wrap}>
      <div className="row between" style={{ marginBottom: 6 }}>
        {title ? <h3 style={{ margin: 0 }}>{title}</h3> : <span />}
        <div className="row">
          {series.length > 1 && <div className="legend">{series.map((s, i) => <span key={s.name}><i style={{ background: s.color || colors[i] }} />{s.name}</span>)}</div>}
          <button className="small ghost no-print" onClick={() => setTable(!table)}>{table ? t("chart_view") : t("table_view")}</button>
        </div>
      </div>
      {table ? (
        <div className="table-wrap"><table className="data">
          <thead><tr><th></th>{series.map((s) => <th key={s.name} className="num">{s.name}</th>)}</tr></thead>
          <tbody>{labels.map((l, i) => <tr key={l + i}><td>{l}</td>{series.map((s) => <td key={s.name} className="num">{format(s.values[i] || 0)}</td>)}</tr>)}</tbody>
        </table></div>
      ) : labels.length === 0 ? <div className="muted">{t("none")}</div> : (
        <svg height={height} role="img" aria-label={title || "grafiek"} onMouseLeave={() => setHover(null)}>
          {ticks.map((v) => {
            const y = pad.t + ih - (v / nice) * ih;
            return <g key={v}><line x1={pad.l} x2={pad.l + iw} y1={y} y2={y} stroke="var(--grid)" />
              <text x={pad.l - 6} y={y + 4} textAnchor="end" fontSize="11" fill="var(--text-2)">{format(v)}</text></g>;
          })}
          {labels.map((l, i) => {
            const x0 = pad.l + i * band + (band - series.length * (bw + gap)) / 2;
            return (
              <g key={l + i} onMouseEnter={() => setHover(i)}>
                <rect x={pad.l + i * band} y={pad.t} width={band} height={ih} fill={hover === i ? "var(--surface-2)" : "transparent"} />
                {series.map((s, si) => {
                  const v = s.values[i] || 0;
                  const h = (v / nice) * ih;
                  const r = Math.min(4, bw / 2, h);
                  const x = x0 + si * (bw + gap), y = pad.t + ih - h;
                  return h > 0 ? <path key={s.name} fill={s.color || colors[si]}
                    d={`M${x},${pad.t + ih} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${pad.t + ih} Z`} /> : null;
                })}
                {i % every === 0 && <text x={pad.l + i * band + band / 2} y={pad.t + ih + 16} textAnchor="middle" fontSize="11" fill="var(--text-2)">{l.length > 12 ? l.slice(0, 11) + "…" : l}</text>}
              </g>
            );
          })}
          <line x1={pad.l} x2={pad.l + iw} y1={pad.t + ih} y2={pad.t + ih} stroke="var(--border)" />
        </svg>
      )}
      {!table && hover !== null && (
        <div className="tip" style={{ left: Math.min(pad.l + hover * band + band / 2, w - 160), top: 20 }}>
          <b>{labels[hover]}</b>
          {series.map((s, i) => <div key={s.name}><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: s.color || colors[i], marginInlineEnd: 6 }} />{s.name}: {format(s.values[hover] || 0)}</div>)}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ periodekiezer
export type PeriodValue = { kind: string; ref: string; start?: string; end?: string };
export function PeriodPicker({ value, onChange, kinds = ["dag", "week", "maand", "4weken", "kwartaal", "jaar", "aangepast"] }: {
  value: PeriodValue; onChange: (v: PeriodValue) => void; kinds?: string[];
}) {
  const labels: Record<string, string> = { dag: t("day"), week: t("week"), maand: t("month"), "4weken": t("fourweeks"), kwartaal: t("quarter"), jaar: t("year"), aangepast: t("custom") };
  const step = (dir: number) => {
    const d = new Date(value.ref + "T12:00:00");
    const k = value.kind;
    if (k === "dag") d.setDate(d.getDate() + dir);
    else if (k === "week") d.setDate(d.getDate() + 7 * dir);
    else if (k === "4weken") d.setDate(d.getDate() + 28 * dir);
    else if (k === "maand") d.setMonth(d.getMonth() + dir);
    else if (k === "kwartaal") d.setMonth(d.getMonth() + 3 * dir);
    else if (k === "jaar") d.setFullYear(d.getFullYear() + dir);
    onChange({ ...value, ref: d.toISOString().slice(0, 10) });
  };
  return (
    <div className="row">
      <select value={value.kind} onChange={(e) => onChange({ ...value, kind: e.target.value })} style={{ width: "auto" }} aria-label={t("period")}>
        {kinds.map((k) => <option key={k} value={k}>{labels[k] || k}</option>)}
      </select>
      {value.kind === "aangepast" ? (
        <>
          <input type="date" value={value.start || ""} onChange={(e) => onChange({ ...value, start: e.target.value })} style={{ width: "auto" }} aria-label={t("from")} />
          <input type="date" value={value.end || ""} onChange={(e) => onChange({ ...value, end: e.target.value })} style={{ width: "auto" }} aria-label={t("to")} />
        </>
      ) : (
        <>
          <button onClick={() => step(-1)} aria-label="vorige">‹</button>
          <input type="date" value={value.ref} onChange={(e) => onChange({ ...value, ref: e.target.value })} style={{ width: "auto" }} />
          <button onClick={() => step(1)} aria-label="volgende">›</button>
        </>
      )}
    </div>
  );
}
export function periodQuery(p: PeriodValue) {
  return p.kind === "aangepast" ? `kind=aangepast&start=${p.start}&end=${p.end}` : `kind=${p.kind}&ref=${p.ref}`;
}
/** Begin/eind van een periode in de browser (zelfde regels als de server, voor dashboards). */
export function periodBounds(p: PeriodValue): [string, string] {
  const d = new Date(p.ref + "T12:00:00");
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const mon = (x: Date) => { const y = new Date(x); y.setDate(y.getDate() - ((y.getDay() + 6) % 7)); return y; };
  if (p.kind === "aangepast") return [p.start || iso(d), p.end || iso(d)];
  if (p.kind === "dag") return [iso(d), iso(d)];
  if (p.kind === "week") { const m = mon(d); const e = new Date(m); e.setDate(e.getDate() + 6); return [iso(m), iso(e)]; }
  if (p.kind === "maand") return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  if (p.kind === "kwartaal") { const q = Math.floor(d.getMonth() / 3); return [iso(new Date(d.getFullYear(), q * 3, 1)), iso(new Date(d.getFullYear(), q * 3 + 3, 0))]; }
  if (p.kind === "jaar") return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`];
  // 4 weken: vanaf maandag van ISO-week 1
  const jan4 = new Date(d.getFullYear(), 0, 4);
  let start1 = mon(jan4);
  if (d < start1) start1 = mon(new Date(d.getFullYear() - 1, 0, 4));
  const nextStart = mon(new Date(start1.getFullYear() + 1, 0, 4));
  const weeks = Math.floor((d.getTime() - start1.getTime()) / (7 * 86400000));
  const n = Math.min(Math.floor(weeks / 4), 12);
  const s = new Date(start1); s.setDate(s.getDate() + n * 28);
  const e = n === 12 ? new Date(nextStart.getTime() - 86400000) : new Date(s.getTime() + 27 * 86400000);
  return [iso(s), iso(e)];
}

// ------------------------------------------------------------------ handtekening
export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    c.width = r.width * 2;
    c.height = r.height * 2;
    const ctx = c.getContext("2d")!;
    ctx.scale(2, 2);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0b2545";
  }, []);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  return (
    <div className="stack">
      <canvas ref={ref} className="sig" aria-label="Handtekeningveld"
        onPointerDown={(e) => { drawing.current = true; (e.target as Element).setPointerCapture(e.pointerId); const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.beginPath(); ctx.moveTo(x, y); }}
        onPointerMove={(e) => { if (!drawing.current) return; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.lineTo(x, y); ctx.stroke(); dirty.current = true; }}
        onPointerUp={() => { drawing.current = false; if (dirty.current) onChange(ref.current!.toDataURL("image/png")); }} />
      <div><button className="small" onClick={() => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); dirty.current = false; onChange(null); }}>Wissen</button></div>
    </div>
  );
}

// ------------------------------------------------------------------ thema
export function useTheme(): [string, () => void] {
  const [theme, setTheme] = useState(localStorage.getItem("clean_theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("clean_theme", theme); }, [theme]);
  return [theme, () => setTheme(theme === "dark" ? "light" : "dark")];
}
