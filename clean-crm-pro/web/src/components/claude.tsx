"use client";
import { useState } from "react";
import { Laptop, Link2, TriangleAlert } from "lucide-react";
import { del, patch } from "@/lib/api";
import { ago, day } from "@/lib/format";
import { useAct, useApi, useCan } from "@/lib/session";
import { Btn, Card, CardHead, Field, Load, Note, Seg, Switch, useAsk } from "./ui";
import { Copyable, Section } from "./settings/base";
type L = { id: string; name: string; place: string; money: boolean; user: string; own: boolean; since: string; lastUsedAt: string | null };
const where = (l: L) => (l.place === "CLAUDE" ? "Claude-app" : "Programma op een computer");
const Steps = ({ children }: { children: React.ReactNode[] }) => <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-ink-2">{children.map((c, i) => <li key={i} className="pl-1">{c}</li>)}</ol>;
function Links({ d, own }: { d: { geld: boolean; links: L[] }; own?: boolean }) {
  const ask = useAsk(), rm = useAct((id: string) => del(`/claude/links/${id}`), { ok: "De koppeling is ingetrokken" }), money = useAct((x: { id: string; money: boolean }) => patch(`/claude/links/${x.id}`, { money: x.money }), { ok: (_, x) => (x.money ? "Claude mag lonen en winst zien" : "Claude ziet geen lonen en winst meer") });
  if (!d.links.length) return <p className="text-ink-2">Er is nog geen koppeling met Claude.</p>;
  return <ul className="divide-y divide-line">{d.links.map((l) => <li key={l.id} className="py-3 first:pt-0 last:pb-0"><div className="flex flex-wrap items-center gap-3">{l.place === "CLAUDE" ? <Link2 size={19} className="text-ink-2" /> : <Laptop size={19} className="text-ink-2" />}<span className="min-w-0 flex-1 basis-52"><span className="block font-medium">{l.name}</span><span className="block text-[14px] text-ink-2">{[!own && l.user, where(l), `gekoppeld op ${day(l.since)}`].filter(Boolean).join(", ")}</span></span><span className="text-[14px] text-ink-2">{l.lastUsedAt ? `Gebruikt ${ago(l.lastUsedAt)}` : "Nog niet gebruikt"}</span><Btn sm onClick={async () => { if (await ask({ title: "Koppeling intrekken?", text: "Claude verliest direct toegang tot het CRM. Voorstellen die al klaarstaan, blijven staan.", ok: "Intrekken", danger: true })) rm.mutate(l.id); }}>Intrekken</Btn></div>
    {l.own && d.geld ? <div className="mt-1 sm:pl-8"><Switch on={l.money} set={(v) => money.mutate({ id: l.id, money: v })} disabled={money.isPending} label="Lonen en winst per klant laten zien" /></div> : l.money && <p className="mt-1 text-[14px] text-ink-2 sm:pl-8">Mag lonen en winst per klant zien.</p>}</li>)}</ul>;
}
/** Uitleg, adres en koppelingen. `own`: alleen de eigen koppelingen, voor Mijn account. */
export function ClaudeConnect({ own }: { own?: boolean }) {
  const q = useApi<{ url: string; aan: boolean; geld: boolean; links: L[] }>("/claude/links", own ? { eigen: "1" } : undefined), can = useCan(), [how, sh] = useState<"app" | "code">("app");
  return <Load q={q} rows={3}>{(d) => <><Card><div id="claude" className="scroll-mt-20" /><CardHead title="Claude koppelen" sub="Vraag Claude om iets op te zoeken of klaar te zetten in het CRM. Dit werkt met uw eigen Claude-abonnement, zonder API-sleutel." />
    {!d.aan ? <Note tone="amber" icon={TriangleAlert}>De koppeling met Claude staat uit. {own || !can("settings.write") ? "De beheerder kan dit aanzetten." : "Zet hem hieronder aan."}</Note> : <div className="space-y-4">{!d.url.startsWith("https://") && <Note tone="amber" icon={TriangleAlert}>De Claude-app kan dit adres niet bereiken. Daarvoor moet het CRM via https op internet staan.</Note>}
      <Field label="Adres voor Claude"><Copyable v={d.url} /></Field><Seg value={how} set={sh} label="Waarmee wilt u koppelen?" items={[{ value: "app", label: "Claude-app" }, { value: "code", label: "Claude Code" }]} />
      {how === "app" ? <><Steps>{[<>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer" className="text-action-text underline underline-offset-2">claude.ai/customize/connectors</a> op een computer.</>, <>Kies “Add”, dan “Add custom connector”, en plak het adres van hierboven. Bij “Sign-in method” kiest u “OAuth”.</>, <>Kies “Connect”. Log in met uw CRM-account en kies Toestaan.</>, <>Zet de koppeling in een gesprek aan met de plusknop, bij “Connectors”.</>]}</Steps><p className="text-[14px] text-ink-2">De koppeling hoort bij uw Claude-account. U ziet hem daarna ook op uw telefoon. Bij een Team- of Enterprise-abonnement voegt de eigenaar het adres eerst toe voor de organisatie.</p></> : <><Steps>{[<div key="a" className="space-y-1.5"><p>Voer dit uit op uw computer:</p><Copyable v={`claude mcp add --transport http --scope user clean-crm ${d.url}`} /></div>, <>Start Claude Code, typ <b className="font-semibold">/mcp</b>, kies clean-crm en log in.</>, <>Kies Toestaan in het scherm van het CRM.</>]}</Steps></>}
      <Note>Claude ziet alleen wat u zelf ook mag zien. Alles wat iets verandert, komt eerst bij “Wacht op goedkeuring”.</Note></div>}</Card>
    <Card><CardHead title="Koppelingen" sub={own ? undefined : "Wie met Claude in het CRM werkt"} /><Links d={d} own={own} /></Card></>}</Load>;
}
export function ClaudeTab() {
  return <><ClaudeConnect /><Section k="claude" title="Toegang en privacy" fields={[{ k: "enabled", l: "Koppelen met Claude toestaan", t: "bool", help: "Zet u dit uit, dan stopt de toegang direct voor iedereen. Bestaande koppelingen werken weer als u het aanzet." }]}><div className="mb-3 space-y-2 text-ink-2"><p>Wat Claude opvraagt, gaat naar Anthropic en valt onder het Claude-abonnement van de gebruiker. Dat kunnen persoonsgegevens van klanten zijn. Een persoonlijk abonnement heeft geen verwerkersovereenkomst, een zakelijk abonnement wel. Neem dit op in uw verwerkingsregister.</p><p>Elke opdracht van Claude staat in het logboek.</p></div></Section></>;
}
