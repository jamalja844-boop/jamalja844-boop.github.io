"use client";
import Link from "next/link";
import { euro, today } from "@/lib/format";
import { useApi, useCan } from "@/lib/session";
import { AD_OPTIONS, perDay } from "@/shared/ads";
import { Meter } from "@/components/charts";
import { Section } from "@/components/settings/base";
import { Table } from "@/components/ads/results";
import { Badge, Card, CardHead, Load, PageHead } from "@/components/ui";

export default function Budgetten() {
  const can = useCan(), t = today(), o = useApi<any>("/ads/overview"), d = useApi<any>("/ads/dashboard", { from: t.slice(0, 8) + "01", to: t }), c = useApi<any>("/ads/campaigns");
  return <><PageHead back={{ href: "/marketing", label: "CLEAN ADS" }} title="Budgetten" sub="Uw grenzen voor alle campagnes samen" /><div className="grid items-start gap-4 lg:grid-cols-2"><Card><CardHead title="Deze maand" /><Load q={d} rows={3}>{(x) => { const s = x.metrics.spend.value ?? 0, m = o.data?.limits?.maxPerMonth, dm = o.data?.limits?.maxPerDay; return <div className="space-y-5"><div><div className="flex items-baseline justify-between gap-3"><span className="font-display text-[31px] font-semibold num">{euro(s)}</span><span className="text-ink-2">{m != null ? `van ${euro(m)}` : "geen maandmaximum"}</span></div>{m != null && <div className="mt-2"><Meter value={s} max={m} tone={s / m >= 0.8 ? "var(--c2)" : undefined} /></div>}</div><div><div className="mb-1 flex justify-between gap-3"><span>Gepland per dag</span><span className="num">{euro(o.data?.daily ?? 0)}{dm != null ? ` van ${euro(dm)}` : ""}</span></div>{dm != null && <Meter value={o.data?.daily ?? 0} max={dm} />}</div></div>; }}</Load></Card>
    {can("settings.read") && <Section k="ads" title="Grenzen" sub="CLEAN publiceert niets boven deze bedragen en pauzeert campagnes bij het maandmaximum." fields={[{ k: "maxPerDay", l: "Maximum per dag, alle campagnes", t: "number", unit: "€", help: "Leeg is geen maximum" }, { k: "maxPerMonth", l: "Maximum per maand", t: "number", unit: "€", help: "Leeg is geen maximum" }, { k: "warnAt", l: "Waarschuwen vanaf", t: "number", unit: "%", help: "Percentage van het campagnebudget" }, { k: "autoSync", l: "Cijfers elk uur ophalen", t: "bool" }]} />}</div>
    <Card pad={false} className="mt-4"><div className="p-4 sm:p-5"><CardHead title="Per campagne" className="!mb-0" /></div><Load q={c} rows={3}>{(x) => <Table head={["Campagne", "Per dag", "Uitgegeven", "Maximum", "Per aanvraag, maximaal"]} rows={x.rows.filter((r: any) => Number(r.budget) > 0).map((r: any) => ({ k: r.id, c: [<Link key="n" href={`/marketing/campagnes/${r.id}?stap=budget`} className="flex min-w-[200px] items-center gap-2.5 font-medium hover:underline">{r.name}<Badge tone={(AD_OPTIONS.campaignStatus.find((s) => s.value === r.status) as any)?.tone}>{AD_OPTIONS.campaignStatus.find((s) => s.value === r.status)?.label}</Badge></Link>, euro(perDay(Number(r.budget), r.budgetPeriod)), euro(r.spent), r.maxTotal == null ? "Geen" : euro(r.maxTotal), r.maxCpl == null ? "Geen" : euro(r.maxCpl)] }))} />}</Load></Card></>;
}
