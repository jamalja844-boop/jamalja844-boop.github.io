"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plug, Plus, Sparkles } from "lucide-react";
import { post } from "@/lib/api";
import { useAct, useApi, useCan } from "@/lib/session";
import { Btn, Load, Note, PageHead, Tabs, useParam } from "@/components/ui";
import { Calendar } from "@/components/social/calendar";
import { Best, Channels, Comments, PostList, Results, Writer } from "@/components/social/panels";

export default function Social() {
  const can = useCan(), w = can("ads.write"), r = useRouter(), q = useApi<any>("/social/overview"), [t, st] = useParam("tab", "kalender"), [gen, sg] = useState(false), [note, sn] = useState<string | null>(null); const add = useAct((at: string | null) => post<any>("/social/posts", { scheduledAt: at }), { done: (p) => r.push(`/marketing/social/${p.id}`) });
  return <><PageHead back={{ href: "/marketing", label: "CLEAN ADS" }} title="Social media" sub={q.data?.auto.on ? "Schrijf, plan en beantwoord vanuit één plek. Automatisch plaatsen staat aan voor berichten van uw AI-app." : "Schrijf, plan en beantwoord vanuit één plek. Er gaat niets online zonder uw goedkeuring."}>{w && <><Btn icon={Plus} busy={add.isPending} onClick={() => add.mutate(null)}>Nieuw bericht</Btn><Btn v="primary" icon={Sparkles} onClick={() => sg(true)}>Berichten laten schrijven</Btn></>}</PageHead>
    <Load q={q}>{(d) => <><Tabs value={t} set={st} items={[{ value: "kalender", label: "Kalender" }, { value: "berichten", label: "Berichten", count: d.counts.CONCEPT }, { value: "reacties", label: "Reacties", count: d.comments }, { value: "resultaten", label: "Resultaten" }, { value: "kanalen", label: "Kanalen" }]} />
      {note && <div className="mb-4"><Note action={<Btn sm onClick={() => sn(null)}>Sluiten</Btn>}>{note}</Note></div>}{!d.accounts.some((a: any) => a.enabled) && t !== "kanalen" && <div className="mb-4"><Note tone="amber" icon={Plug} action={<Btn sm onClick={() => st("kanalen")}>Kanalen koppelen</Btn>}>Er is nog geen kanaal gekoppeld. U kunt al wel berichten schrijven en inplannen in de kalender.</Note></div>}
      {t === "kalender" ? <Calendar w={w} times={d.times} create={(at) => add.mutate(at)} side={<Best t={d.times} />} /> : t === "berichten" ? <PostList /> : t === "reacties" ? <Comments w={w} /> : t === "resultaten" ? <Results w={w} /> : <Channels d={d} w={w} />}</>}</Load><Writer open={gen} close={() => sg(false)} done={(x) => { sn(`${x.ids.length} concepten staan klaar in de kalender. ${x.note ?? ""}`); st("kalender"); }} /></>;
}
