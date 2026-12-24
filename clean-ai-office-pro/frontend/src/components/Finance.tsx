"use client";
import { ReactNode, useEffect, useRef, useState } from "react";
import { Badge, Empty } from "@/components/ui";
import { d, download, eur, iso } from "@/lib/api";

export type Period = { start: string; end: string };

const q = (y: number, k: number): Period => ({ start: iso(new Date(y, k * 3, 1, 12)), end: iso(new Date(y, k * 3 + 3, 0, 12)) });

/** Periodes waar een administratie mee werkt; de eigen periode staat er altijd naast. */
export function presets(now = new Date()): [string, Period][] {
  const y = now.getFullYear(), k = Math.floor(now.getMonth() / 3), m = now.getMonth();
  return [
    ["Dit jaar", { start: `${y}-01-01`, end: `${y}-12-31` }],
    ["Dit kwartaal", q(y, k)],
    ["Vorig kwartaal", k ? q(y, k - 1) : q(y - 1, 3)],
    ["Vorige maand", { start: iso(new Date(y, m - 1, 1, 12)), end: iso(new Date(y, m, 0, 12)) }],
    ["Vorig jaar", { start: `${y - 1}-01-01`, end: `${y - 1}-12-31` }],
  ];
}

export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="period">
      {presets().map(([l, p]) => (
        <button key={l} type="button" className="chip" aria-pressed={p.start === value.start && p.end === value.end} onClick={() => onChange(p)}>{l}</button>
      ))}
      <input type="date" aria-label="Van" value={value.start} onChange={(e) => e.target.value && onChange({ ...value, start: e.target.value })} />
      <span className="muted">t/m</span>
      <input type="date" aria-label="Tot en met" value={value.end} onChange={(e) => e.target.value && onChange({ ...value, end: e.target.value })} />
    </div>
  );
}

export function Exports({ base, name, period, toast }: { base: string; name: string; period: Period; toast: (m: string) => void }) {
  const get = (fmt: "pdf" | "xlsx") =>
    download(`${base}/export/${name}?fmt=${fmt}&start=${period.start}&end=${period.end}`, `${name}-${period.start}-${period.end}.${fmt}`).catch((e) => toast(e.message));
  return (
    <>
      <button className="btn sm" onClick={() => get("pdf")}>PDF</button>
      <button className="btn sm" onClick={() => get("xlsx")}>Excel</button>
    </>
  );
}

const MND = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const maand = (s: string) => `${MND[Number(s.slice(5)) - 1]} ${s.slice(0, 4)}`;
const compact = (v: number) => new Intl.NumberFormat("nl-NL", { notation: Math.abs(v) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);

function nice(max: number) {
  const p = 10 ** Math.floor(Math.log10(max || 1));
  return [1, 2, 2.5, 5, 10].map((f) => f * p).find((s) => max / s <= 4) || 10 * p;
}

/** Omzet en kosten per maand: gegroepeerde kolommen op één as, met tooltip en tabel. */
export function MonthChart({ rows }: { rows: { maand: string; omzet: number; kosten: number; winst: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(760);
  const leeg = !rows.some((r) => r.omzet || r.kosten);
  // Op ware breedte tekenen, zodat de tekst op een telefoon leesbaar blijft
  useEffect(() => {
    if (!plot.current) return;
    const o = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)));
    o.observe(plot.current);
    return () => o.disconnect();
  }, [leeg]);
  if (leeg) return <Empty>Nog geen omzet of kosten in deze periode.</Empty>;
  const step = nice(Math.max(...rows.flatMap((r) => [Math.abs(r.omzet), Math.abs(r.kosten)])));
  const top = Math.ceil(Math.max(0, ...rows.flatMap((r) => [r.omzet, r.kosten])) / step) * step;
  const low = Math.floor(Math.min(0, ...rows.flatMap((r) => [r.omzet, r.kosten])) / step) * step;
  const H = 230, L = 46, B = 24, T = 8, band = (W - L) / rows.length, bar = Math.min(18, band * 0.32);
  const y = (v: number) => T + ((top - v) / (top - low)) * (H - T - B);
  const ticks = Array.from({ length: Math.round((top - low) / step) + 1 }, (_, i) => low + i * step);
  // Alleen het uiteinde van de kolom is afgerond, de basislijn blijft recht
  const col = (x: number, v: number, cls: string) => {
    const a = y(0), b = y(v), r = Math.min(4, Math.abs(a - b)), s = v >= 0 ? 1 : -1;
    return v ? <path className={cls} d={`M${x},${a} V${b + s * r} Q${x},${b} ${x + r},${b} H${x + bar - r} Q${x + bar},${b} ${x + bar},${b + s * r} V${a} Z`} /> : null;
  };
  const h = hover == null ? null : rows[hover];
  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <div className="legend"><span><i className="s1" />Omzet</span><span><i className="s2" />Kosten</span></div>
      <div className="plot" ref={plot}>
        <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Omzet en kosten per maand">
          {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={y(t)} y2={y(t)} className={t === 0 ? "axis" : "gridl"} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{compact(t)}</text></g>)}
          {rows.map((r, i) => {
            const c = L + band * i + band / 2;
            return (
              <g key={r.maand} className={hover === i ? "on" : ""}>
                {col(c - bar - 1, r.omzet, "f1")}{col(c + 1, r.kosten, "f2")}
                {i % Math.ceil(30 / band) === 0 && <text x={c} y={H - 6} textAnchor="middle">{MND[Number(r.maand.slice(5)) - 1]}</text>}
                <rect x={L + band * i} y={T} width={band} height={H - T - B} fill="transparent" tabIndex={0} role="img" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                  onClick={() => setHover(i)} aria-label={`${maand(r.maand)}: omzet ${eur(r.omzet)}, kosten ${eur(r.kosten)}, resultaat ${eur(r.winst)}`} />
              </g>
            );
          })}
        </svg>
        {h && hover != null && (
          <div className="tip" style={{ left: `${Math.min(82, Math.max(18, ((L + band * (hover + 0.5)) / W) * 100))}%` }}>
            <div className="muted small">{maand(h.maand)}</div>
            <div><i className="s1" /><b>{eur(h.omzet)}</b> omzet</div><div><i className="s2" /><b>{eur(h.kosten)}</b> kosten</div><div><i /><b>{eur(h.winst)}</b> resultaat</div>
          </div>
        )}
      </div>
      <details><summary>Toon als tabel</summary>
        <div className="table-wrap"><table><thead><tr><th>Maand</th><th className="r">Omzet</th><th className="r">Kosten</th><th className="r">Resultaat</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.maand}><td>{maand(r.maand)}</td><td className="r">{eur(r.omzet)}</td><td className="r">{eur(r.kosten)}</td><td className="r">{eur(r.winst)}</td></tr>)}</tbody></table></div>
      </details>
    </div>
  );
}

export function ProfitLoss({ p, actions }: { p: any; actions?: ReactNode }) {
  return (
    <>
      <div className="card" style={{ marginBottom: 14 }}><h3>Omzet en kosten per maand</h3><MonthChart rows={p.maanden} /></div>
      {p.onverwerkte_banktransacties > 0 && <div className="alert warn small">Nog te verwerken banktransacties in deze periode: {p.onverwerkte_banktransacties}. Kosten die daarin zitten, tellen nog niet mee.</div>}
      <div className="card table-wrap">
        <div className="row head"><h3>Winst en verlies {d(p.van)} t/m {d(p.tot)}</h3>{actions}</div>
        <table><tbody>
          <tr><td>Omzet uit verkoopfacturen</td><td className="r">{eur(p.omzet)}</td></tr>
          {p.overige_opbrengsten.map((r: any) => <tr key={r.code}><td>{r.naam}</td><td className="r">{eur(r.bedrag)}</td></tr>)}
          <tr className="tot"><td>Totaal opbrengsten</td><td className="r">{eur(p.totaal_opbrengsten)}</td></tr>
          {p.kosten.map((r: any) => <tr key={r.code}><td>{r.naam}</td><td className="r">{eur(r.bedrag)}</td></tr>)}
          <tr className="tot"><td>Totaal kosten</td><td className="r">{eur(p.totaal_kosten)}</td></tr>
          <tr className="tot big"><td>Resultaat</td><td className="r">{eur(p.winst)}</td></tr>
        </tbody></table>
        <p className="small muted">{p.toelichting}</p>
      </div>
    </>
  );
}

export function VatReport({ v, actions }: { v: any; actions?: ReactNode }) {
  return (
    <div className="card table-wrap">
      <div className="row head"><h3>Btw {d(v.van)} t/m {d(v.tot)}</h3>{actions}</div>
      {v.aandacht.map((a: string) => <div key={a} className="alert warn small">{a}</div>)}
      <table>
        <thead><tr><th>Rubriek</th><th>Omschrijving</th><th className="r">Grondslag</th><th className="r">Btw</th></tr></thead>
        <tbody>
          {v.rubrieken.map((r: any) => <tr key={r.rubriek}><td><b>{r.rubriek}</b></td><td>{r.naam}</td><td className="r">{eur(r.grondslag)}</td><td className="r">{eur(r.btw)}</td></tr>)}
          <tr className="tot"><td>5a</td><td>Verschuldigde btw</td><td /><td className="r">{eur(v.verschuldigd)}</td></tr>
          <tr><td><b>5b</b></td><td>Voorbelasting</td><td /><td className="r">{eur(v.voorbelasting)}</td></tr>
          <tr className="tot big"><td /><td>{v.totaal >= 0 ? "Te betalen" : "Terug te vragen"}</td><td /><td className="r">{eur(Math.abs(v.totaal))}</td></tr>
        </tbody>
      </table>
      <p className="small muted">{v.toelichting}</p>
    </div>
  );
}

export function OpenItems({ o, actions }: { o: any; actions?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="card table-wrap">
      <div className="row head"><h3>{eur(o.totaal)} open, waarvan {eur(o.vervallen)} te laat</h3>{actions}</div>
      {o.relaties.length === 0 ? <Empty>Er staat niets open.</Empty> : (
        <table>
          <thead><tr><th>Relatie</th><th className="r">Niet vervallen</th><th className="r">1–30 dagen</th><th className="r">31–60 dagen</th><th className="r">Ouder</th><th className="r">Totaal</th></tr></thead>
          <tbody>{o.relaties.map((r: any) => [
            <tr key={r.id}><td><button className="link" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? "▾" : "▸"} {r.naam}</button></td>
              <td className="r">{eur(r.niet_vervallen)}</td><td className="r">{eur(r.d30)}</td><td className="r">{eur(r.d60)}</td><td className="r">{eur(r.d60plus)}</td><td className="r"><b>{eur(r.totaal)}</b></td></tr>,
            open === r.id && <tr key={`${r.id}d`}><td colSpan={6} className="sub">{r.facturen.map((f: any) => (
              <div key={f.id} className="row small"><b>{f.nummer}</b><span className="muted">vervalt {d(f.vervaldatum)}</span>{f.dagen_te_laat > 0 && <Badge s="vervallen">{f.dagen_te_laat} dagen te laat</Badge>}<span style={{ marginLeft: "auto" }}>{eur(f.open)}</span></div>))}</td></tr>])}</tbody>
        </table>
      )}
    </div>
  );
}
