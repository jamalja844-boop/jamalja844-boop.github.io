"use client";
import { ClipboardCheck } from "lucide-react";
import { useApi } from "@/lib/session";
import { day, num } from "@/lib/format";
import { Meter } from "@/components/charts";
import { Card, Empty, Load, PageHead } from "@/components/ui";
export default function P() { const q = useApi<any[]>("/portal/quality"); return <><PageHead title="Kwaliteitscontroles" sub="De resultaten van onze controles bij u op locatie" /><Load q={q}>{(l) => l.length ? <div className="grid gap-4 lg:grid-cols-2">{l.map((x) => <Card key={x.id}><div className="mb-3 flex items-start justify-between gap-4"><div><h2 className="text-[17px]">{x.location?.name ?? "Controle"}</h2><p className="text-ink-2">{day(x.date)}{x.inspector && `, door ${x.inspector}`}</p></div><span className="font-display text-[30px] leading-none font-semibold num">{num(x.score, 1)}</span></div><ul className="space-y-2.5">{x.items.map((i: any, n: number) => <li key={n}><div className="flex justify-between gap-3"><span>{i.ruimte}</span><span className="num">{num(i.score, 1)}</span></div><Meter value={Number(i.score)} max={10} />{i.opmerking && <p className="text-[14px] text-ink-2">{i.opmerking}</p>}</li>)}</ul>{x.note && <p className="mt-3">{x.note}</p>}</Card>)}</div> : <Card><Empty icon={ClipboardCheck} title="Nog geen controles gedeeld" /></Card>}</Load></>; }
