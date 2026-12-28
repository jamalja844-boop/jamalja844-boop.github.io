"use client";
import Link from "next/link";
import { BadgeCheck, ChevronRight, CircleDashed, Lightbulb, Plus } from "lucide-react";
import { euro } from "@/lib/format";
import { useApi, useCan } from "@/lib/session";
import { usePeriod } from "@/components/filters";
import { Results } from "@/components/ads/results";
import { Prompt } from "@/components/ads/draft";
import { Scan } from "@/components/ads/scan";
import { Swipe } from "@/components/swipe";
import { Card, LinkBtn, Load, PageHead } from "@/components/ui";

export default function Marketing() {
  const can = useCan(), q = useApi<any>("/ads/overview", undefined, { every: 15000 }), p = usePeriod("maand"), b = useApi<any>(q.data && !q.data.brand?.confirmedAt ? "/ads/brand" : null, undefined, { every: 3000 });
  return <Load q={q}>{(o) => { const first = !o.brand?.name || o.brand.status === "BEZIG" && !o.brand.confirmedAt; if (first) return <Start brand={b.data?.id ? b.data : null} can={can("ads.write")} />;
    const todo = [!o.brand.confirmedAt && { t: "Bevestig uw bedrijfsprofiel", s: "Daarna mogen de gegevens in advertenties", h: "/marketing/profiel" }, o.meta && { t: "Koppel Facebook en Instagram", s: o.meta, h: "/marketing/koppelingen" }, o.rights > 0 && { t: `Bevestig de rechten van ${o.rights} ${o.rights === 1 ? "beeld" : "beelden"}`, s: "Alleen bevestigd beeld komt in advertenties", h: "/marketing/beeldbank" }, o.judge > 0 && { t: `${o.judge} advertenties wachten op uw oordeel`, s: "Keur goed wat u online wilt zien", h: "/marketing/campagnes?status=CONCEPT" }, o.waiting > 0 && { t: `${o.waiting} ${o.waiting === 1 ? "campagne is" : "campagnes zijn"} goedgekeurd`, s: "Nog niet gepubliceerd", h: "/marketing/campagnes?status=GOEDGEKEURD" }].filter(Boolean) as { t: string; s: string; h: string }[];
    return <><PageHead title="CLEAN ADS" sub={o.active ? `${o.active} ${o.active === 1 ? "campagne loopt" : "campagnes lopen"}, samen ${euro(o.daily)} per dag` : "Er loopt nu geen campagne"}>{p.el}{can("ads.write") && <LinkBtn v="primary" icon={Plus} href="/marketing/campagnes?nieuw=1">Nieuwe campagne</LinkBtn>}</PageHead>
      {(todo.length > 0 || o.advice > 0) && <Card pad={false} className="mb-4 overflow-hidden"><ul className="divide-y divide-line">{o.advice > 0 && <Todo icon={Lightbulb} t={`${o.advice} ${o.advice === 1 ? "advies" : "adviezen"} om uw campagnes te verbeteren`} s="Op basis van gemeten resultaten" h="/marketing/advies" />}{todo.map((x) => <Todo key={x.h} icon={CircleDashed} {...x} />)}</ul></Card>}{can("ads.write") && can("ai.use") && <Prompt />}<Results from={p.from} to={p.to} />
      <div className="mt-6 flex flex-wrap gap-2"><LinkBtn href="/marketing/profiel" icon={BadgeCheck}>Bedrijfsprofiel</LinkBtn><LinkBtn href="/marketing/advies">Advies</LinkBtn><LinkBtn href="/marketing/budget">Budgetten</LinkBtn><LinkBtn href="/marketing/koppelingen">Koppelingen</LinkBtn></div></>; }}</Load>;
}
const Todo = ({ icon: I, t, s, h }: { icon: any; t: string; s: string; h: string }) => <li><Link href={h} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken sm:px-5"><I size={20} className="shrink-0 text-action-text" aria-hidden /><span className="min-w-0 flex-1"><span className="block font-medium">{t}</span><span className="block text-[14px] text-ink-2">{s}</span></span><ChevronRight size={18} className="shrink-0 text-ink-3" aria-hidden /></Link></li>;
/** Eerste keer: alles begint met het adres van de website. */
function Start({ brand, can }: { brand: any; can: boolean }) {
  const steps = [["Uw website", "CLEAN leest uw openbare pagina's: diensten, werkgebied, kleuren en foto's."], ["Uw controle", "U ziet per gegeven waar het vandaan komt en past aan wat niet klopt."], ["Tien advertenties", "In uw huisstijl, voor de dienst en plaats die u kiest."], ["Uw akkoord", "Pas na uw goedkeuring en binnen uw budget gaat er iets online."]];
  return <div className="mx-auto max-w-5xl"><div className="relative overflow-hidden rounded-3xl bg-navy px-5 py-10 text-white sm:px-10 sm:py-14"><Swipe className="absolute -right-16 -bottom-32 h-[110%] w-[90%]" /><div className="relative max-w-2xl"><h1 className="text-[34px] leading-[1.08] !text-white sm:text-[46px]">Adverteren begint bij uw eigen website</h1><p className="mt-3 text-[17px] text-navy-ink">Vul het adres in. Binnen een minuut heeft u een bedrijfsprofiel waar elke advertentie op gebaseerd is.</p><div className="mt-7 rounded-2xl bg-surface p-3 text-ink">{can ? <Scan big brand={brand} /> : <p className="p-2">Vraag uw beheerder om de website te laten onderzoeken.</p>}</div></div></div>
    <ol className="mt-6 grid gap-x-6 gap-y-5 px-1 sm:grid-cols-2 lg:grid-cols-4">{steps.map(([t, s], i) => <li key={t} className="flex gap-3 lg:block"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-action-soft font-semibold text-action-text num">{i + 1}</span><div className="lg:mt-2.5"><h2 className="text-[17px]">{t}</h2><p className="text-[14.5px] text-ink-2">{s}</p></div></li>)}</ol></div>;
}
