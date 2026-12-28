"use client";
import { useEffect, useState } from "react";
import { Globe, ScanSearch } from "lucide-react";
import { type ApiError, post } from "@/lib/api";
import { useAct, useApi } from "@/lib/session";
import { Btn, clsx, ErrorBox } from "@/components/ui";

/** Webadres invullen en de voortgang van de analyse volgen. */
export function Scan({ brand, big }: { brand: any; big?: boolean }) {
  const co = useApi<any>("/settings/public", undefined, { stale: 6e5 }).data?.company?.website ?? ""; const [url, su] = useState(""), [err, se] = useState<ApiError | null>(null); useEffect(() => { if (!url) su(brand?.url ?? co); }, [brand?.url, co]); // eslint-disable-line
  const go = useAct(() => post("/ads/brand/scan", { url }), { done: () => se(null), fail: (e) => { se(e); return true; } }); const busy = brand?.status === "BEZIG", p = brand?.pages ?? {}, pct = p.total ? Math.round((p.done / p.total) * 100) : 4; let now = String(p.now ?? ""); try { now = now.startsWith("http") ? decodeURIComponent(new URL(now).pathname) : now; } catch { /* gewone tekst */ }
  if (busy) return <div className={clsx("rounded-2xl bg-sunken p-4", big && "sm:p-6")} role="status"><div className="flex items-center gap-3"><ScanSearch className="shrink-0 animate-pulse text-action-text" size={22} aria-hidden /><div className="min-w-0 flex-1"><div className="font-medium">{p.total ? `${p.done} van ${p.total} pagina's gelezen` : "De website wordt geopend"}</div><div className="truncate text-[14px] text-ink-2">{now}</div></div></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-grey-soft"><div className="h-full rounded-full bg-action transition-[width] duration-500" style={{ width: `${pct}%` }} /></div></div>;
  return <form onSubmit={(e) => { e.preventDefault(); go.mutate(); }}><ErrorBox error={err && !err.fields.url ? err : brand?.status === "FOUT" ? { message: `${brand.error}` } : null} /><div className={clsx("flex flex-col gap-2 sm:flex-row", (err || brand?.status === "FOUT") && "mt-3")}><label className="relative min-w-0 flex-1"><span className="sr-only">Adres van uw website</span><Globe size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" aria-hidden /><input className={clsx("ctl pl-10", big && "h-13 text-[17px]")} style={{ paddingLeft: 42 }} inputMode="url" autoComplete="url" value={url} onChange={(e) => su(e.target.value)} placeholder="www.uwbedrijf.nl" /></label><Btn v="primary" type="submit" busy={go.isPending} className={clsx(big && "h-13 px-6 text-[16px]")}>{brand?.scannedAt ? "Opnieuw onderzoeken" : "Website onderzoeken"}</Btn></div>{err?.fields.url && <p className="mt-1.5 text-[14px] text-bad">{err.fields.url}</p>}</form>;
}
