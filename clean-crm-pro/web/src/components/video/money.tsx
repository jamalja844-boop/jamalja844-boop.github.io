"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usd } from "@/shared/video";
import { useApi } from "@/lib/session";
import { Note, Skel } from "@/components/ui";

/** Kosten vooraf. Zonder akkoord op precies dit bedrag wordt er niets besteld. */
export function Cost({ path, q, exact, ok, set, who, extra }: { path: string; q: Record<string, any>; exact: boolean; ok: boolean; set: (ok: boolean, cost: number) => void; who: string; extra?: (d: any) => React.ReactNode }) {
  const r = useApi<any>(path, q, { keep: true, stale: 0 }), [last, sl] = useState<number | null>(null); useEffect(() => { if (r.data && r.data.cost !== last) { sl(r.data.cost); set(false, r.data.cost); } }, [r.data]); // eslint-disable-line
  if (r.error) return <Note tone="red">{r.error.message}</Note>; if (!r.data) return <Skel className="h-24" />; const d = r.data; return <div className="rounded-xl bg-sunken p-4"><div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1"><span className="font-medium">{exact ? "Kosten" : "Geschatte kosten, hoogstens"}</span><span className="num font-display text-[24px] font-semibold">{usd(d.cost)}</span></div><p className="mt-1 text-[14px] text-ink-2">{who} rekent dit bedrag exclusief btw af van uw tegoed daar. Deze maand is er {usd(d.used)} van {usd(d.cap)} besteld.{extra && <> {extra(d)}</>}</p>{d.ok ? <label className="mt-3 flex items-start gap-3 border-t border-line pt-3"><input type="checkbox" checked={ok} onChange={(e) => set(e.target.checked, d.cost)} className="mt-0.5 shrink-0" /><span>Ik ga akkoord met deze kosten.</span></label> : <p className="mt-3 border-t border-line pt-3 text-warn">Dit past niet meer binnen het maandplafond. De beheerder kan het verhogen bij <Link href="/instellingen?tab=video" className="underline">Instellingen, Videostudio</Link>.</p>}</div>;
}
