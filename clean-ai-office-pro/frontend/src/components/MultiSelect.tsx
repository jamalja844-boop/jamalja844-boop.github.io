"use client";
import { useEffect, useRef, useState } from "react";

export type Keuze = { id: number | string; naam: string; extra?: string; regels?: number; vast?: boolean };

/** Uitklapmenu met zoekveld en vinkjes. Niets aangevinkt = geen filter (alles). */
export function MultiSelect({ label, leeg, opties, value, onChange, alleTekst = "Alles aanvinken" }: {
  label: string; leeg: string; opties: Keuze[]; value: (number | string)[]; onChange: (v: any[]) => void; alleTekst?: string;
}) {
  const [open, setOpen] = useState(false);
  const [zoek, setZoek] = useState("");
  const vak = useRef<HTMLDivElement>(null);
  const knop = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const weg = (e: PointerEvent) => !vak.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); knop.current?.focus(); } };
    document.addEventListener("pointerdown", weg);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", weg); document.removeEventListener("keydown", esc); };
  }, [open]);
  const plat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const zicht = opties.filter((o) => plat(`${o.naam} ${o.extra || ""}`).includes(plat(zoek.trim())));
  const aan = new Set(value);
  const tekst = !value.length ? leeg : value.length === 1 ? opties.find((o) => o.id === value[0])?.naam ?? "1 gekozen" : `${value.length} gekozen`;
  return (
    <div className="ms" ref={vak}>
      <span className="ms-label">{label}</span>
      <button ref={knop} type="button" className={`ms-knop ${value.length ? "aan" : ""}`} aria-expanded={open} aria-label={`${label}: ${tekst}`} onClick={() => { setOpen(!open); setZoek(""); }}>
        <span>{tekst}</span><i aria-hidden>▾</i>
      </button>
      {open && <div className="ms-menu" role="dialog" aria-label={`${label} kiezen`}>
        <div className="ms-kop"><b>{label}</b><button type="button" className="btn sm primary" onClick={() => { setOpen(false); knop.current?.focus(); }}>Klaar</button></div>
        {opties.length > 6 && <input type="search" aria-label={`${label} zoeken`} placeholder="Zoeken op naam" autoFocus value={zoek} onChange={(e) => setZoek(e.target.value)} />}
        <div className="ms-acties">
          <button type="button" className="link" onClick={() => onChange([...new Set([...value, ...zicht.map((o) => o.id)])])}>{zoek.trim() ? "Gevonden aanvinken" : alleTekst}</button>
          <button type="button" className="link" disabled={!value.length} onClick={() => onChange(opties.filter((o) => o.vast).map((o) => o.id))}>Alles wissen</button>
        </div>
        <div className="ms-lijst">
          {zicht.map((o) => <label key={o.id} className={o.regels === 0 && !aan.has(o.id) ? "stil" : ""}>
            <input type="checkbox" checked={aan.has(o.id)} disabled={o.vast} onChange={() => onChange(aan.has(o.id) ? value.filter((x) => x !== o.id) : [...value, o.id])} />
            <span>{o.naam}{o.extra && <small>{o.extra}</small>}</span>{o.regels != null && <em title="Aantal urenregels in deze periode">{o.regels}</em>}
          </label>)}
          {!zicht.length && <p className="small muted">Niets gevonden</p>}
        </div>
        <div className="small muted" aria-live="polite">{value.length ? `${value.length} van ${opties.length} gekozen` : leeg}</div>
      </div>}
    </div>
  );
}
