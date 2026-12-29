"use client";
import { useState } from "react";
import { ArrowLeft, Check, ClipboardCheck } from "lucide-react";
import { DraftCard } from "@/components/ads/draft";
import { Compose } from "@/components/mailer";
import { ProposalCard } from "@/components/proposal";
import { Btn, Empty, LinkBtn, Load, PageHead, Tabs, useParam } from "@/components/ui";
import { post } from "@/lib/api";
import { ago } from "@/lib/format";
import { useAct, useApi } from "@/lib/session";
const STATE: Record<string, [string, "amber" | "green" | "grey" | "red"]> = { BEZIG: ["Wordt uitgevoerd", "amber"], UITGEVOERD: ["Goedgekeurd", "green"], AFGEWEZEN: ["Afgewezen", "grey"], GEZIEN: ["Bekeken", "grey"], VERLOPEN: ["Verlopen", "grey"], ONZEKER: ["Controleer of dit is uitgevoerd", "red"] };
export default function Goedkeuren() {
  const [one, so] = useParam("voorstel"), [tab, st] = useParam("tab", "open"), [mail, sm] = useState<any>(null), q = useApi<{ rows: any[]; open: number; asked: any }>("/claude/proposals", { status: tab === "afgehandeld" ? "afgehandeld" : "open", ...(one && { voorstel: one }) }, { keep: true });
  const act = useAct((x: { id: string; action: string }) => post(`/claude/proposals/${x.id}`, { action: x.action }), { ok: (_, x) => (x.action === "uitvoeren" ? "Goedgekeurd en uitgevoerd" : x.action === "afwijzen" ? "Afgewezen" : undefined) });
  const busy = (id: string) => act.isPending && act.variables?.id === id; const item = (x: any) => { const sub = `${x.from}, ${ago(x.createdAt)}`, open = x.status === "OPEN"; return x.kind === "CONCEPT" ? <DraftCard key={x.id} d={x.draft} sub={sub} state={open ? undefined : STATE[x.status]} extra={open && x.draft.kind !== "bericht" ? <Btn icon={Check} busy={busy(x.id)} onClick={() => act.mutate({ id: x.id, action: "gezien" })}>Van de lijst halen</Btn> : undefined} /> : <ProposalCard key={x.id} p={x.proposal} sub={sub} ok="Goedkeuren" busy={busy(x.id)} state={open ? undefined : STATE[x.status]} run={() => act.mutate({ id: x.id, action: "uitvoeren" })} reject={() => act.mutate({ id: x.id, action: "afwijzen" })} open={() => sm({ ...x.proposal.compose, id: x.id })} />; };
  return <div className="max-w-3xl"><PageHead title="Wacht op goedkeuring" sub="Dit is voor u klaargezet door Claude of ChatGPT. U beslist wat ermee gebeurt." />
    <Load q={q} rows={4}>{(d) => one ? <div className="space-y-4">{d.asked ? item(d.asked) : <Empty icon={ClipboardCheck} title="Dit voorstel is niet gevonden">Het is van een andere gebruiker of al opgeruimd.</Empty>}<Btn v="ghost" icon={ArrowLeft} onClick={() => so("")}>{d.open ? `Alle voorstellen (${d.open})` : "Alle voorstellen"}</Btn></div>
      : <><Tabs value={tab} set={st} items={[{ value: "open", label: "Te beoordelen", count: d.open }, { value: "afgehandeld", label: "Afgehandeld" }]} />{d.rows.length ? <div className="space-y-4">{d.rows.map(item)}</div> : tab === "open" ? <Empty icon={ClipboardCheck} title="Er wacht niets op uw akkoord" action={<LinkBtn href="/account#koppelen">AI koppelen</LinkBtn>}>Vraag Claude of ChatGPT bijvoorbeeld om een offerte of taak klaar te zetten. Het voorstel komt dan hier te staan.</Empty> : <Empty icon={ClipboardCheck} title="Nog niets afgehandeld">Goedgekeurde en afgewezen voorstellen blijven hier 90 dagen staan.</Empty>}</>}</Load>
    {mail && <Compose init={mail} sent={() => act.mutate({ id: mail.id, action: "gebruikt" })} close={() => sm(null)} />}</div>;
}
