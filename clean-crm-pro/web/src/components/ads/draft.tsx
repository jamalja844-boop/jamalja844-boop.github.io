"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowUp, CircleDashed, Sparkles } from "lucide-react";
import { Badge, Card, LinkBtn } from "@/components/ui";
import { PostImage } from "@/components/social/preview";
import { Thumb } from "./assets";
import { AdImage } from "./preview";

/** Een concept uit de chat: wat is er gemaakt, wat moet er nog, en waar keurt u het goed. */
export function DraftCard({ d, sub, state, extra }: { d: any; sub?: React.ReactNode; state?: [string, "amber" | "green" | "grey" | "red"]; extra?: React.ReactNode }) {
  return <Card><div className="mb-3 flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-[18px] break-words">{d.kind === "bericht" ? "Bericht" : d.title}</h3>{sub && <p className="text-[13.5px] text-ink-2">{sub}</p>}</div><Badge tone={state?.[1] ?? "amber"}>{state?.[0] ?? "Concept"}</Badge></div>
    {d.ads?.length > 0 && <ul className="-mx-1 mb-4 flex snap-x gap-3 overflow-x-auto px-1 pb-2 scroll-thin">{d.ads.map((a: any) => <li key={a.id} className="w-[150px] shrink-0 snap-start"><AdImage ad={a} format="1:1" w={320} className="overflow-hidden rounded-xl" /><p className="mt-1.5 line-clamp-2 text-[13.5px] leading-snug">{a.headline}</p></li>)}</ul>}
    {d.kind === "video" && d.first && <img src={`/api/v1/ads/videos/${d.id}/scenes/${d.first}/image?w=360`} alt="Eerste scène van de video" className="mb-4 max-h-72 rounded-xl" />}{d.text && <div className="mb-4 flex gap-4">{d.post && <PostImage p={{ ...d.post, text: "", hashtags: [], format: "BERICHT", assetIds: [] }} w={320} className="w-28 shrink-0 self-start rounded-xl sm:w-36" />}<p className="line-clamp-6 min-w-0 whitespace-pre-line">{d.text}</p></div>}
    {d.assets?.length > 0 && <ul className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-4">{d.assets.map((a: any) => <li key={a.id}><Link href={`/marketing/beeldbank?beeld=${a.id}`} className="block overflow-hidden rounded-xl"><Thumb a={{ ...a, kind: "IMAGE", name: a.alt }} className="aspect-[4/3]" /></Link></li>)}</ul>}
    <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2">{d.details.map((x: any) => <div key={x.label}><dt className="text-[14px] text-ink-2">{x.label}</dt><dd className="font-medium">{x.value}</dd></div>)}</dl>
    {d.todo.length > 0 && <div className="mt-4 border-t border-line pt-3"><h4 className="mb-1.5 text-[15px]">{["beeld", "factuur"].includes(d.kind) ? "Nog te doen" : "Nog te doen voordat dit online kan"}</h4><ul className="space-y-1.5 text-[14.5px]">{d.todo.map((t: string) => <li key={t} className="flex gap-2"><CircleDashed size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden />{t}</li>)}</ul></div>}
    <div className="mt-4 flex flex-wrap gap-2">{d.links.map((l: any, i: number) => <LinkBtn key={l.href} v={i ? undefined : "primary"} href={l.href}>{l.label}</LinkBtn>)}{extra}</div></Card>;
}
/** Een opdracht in gewone taal, die in CLEAN AI wordt uitgevoerd. */
export function Prompt() {
  const r = useRouter(), [t, set] = useState(""); return <form onSubmit={(e) => { e.preventDefault(); if (t.trim().length > 2) r.push(`/ai?vraag=${encodeURIComponent(t.trim())}`); }} className="mb-4 flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 pl-4 shadow-card focus-within:border-action"><Sparkles size={20} className="shrink-0 text-action-text" aria-hidden /><input value={t} onChange={(e) => set(e.target.value)} aria-label="Opdracht voor CLEAN AI" placeholder="Maak een campagne voor kantoorschoonmaak in Utrecht, €10 per dag" className="min-w-0 flex-1 bg-transparent py-2 outline-none" /><button type="submit" disabled={t.trim().length < 3} aria-label="Opdracht geven" className="grid size-10 shrink-0 place-items-center rounded-xl bg-action text-action-ink disabled:opacity-40"><ArrowUp size={20} /></button></form>;
}
