"use client";
import { useEffect, useState } from "react";
import { Download, Monitor, RefreshCw, Smartphone } from "lucide-react";
import { desktop, useApi, useCan, type DesktopSet } from "@/lib/session";
import { bytes } from "@/lib/format";
import { Btn, Card, CardHead, LinkBtn, Load, Switch } from "./ui";
type App = { version: string; size: number; url: string } | null;
/** Apps downloaden, en in de Windows-app zelf de instellingen van die computer. */
export function Apps() { const [d, sd] = useState<DesktopSet | null>(null); useEffect(() => { void desktop()?.instellingen().then(sd); }, []); return <>{d && <DezeComputer d={d} set={sd} />}<Downloads windows={!d} /></>; }
function DezeComputer({ d, set }: { d: DesktopSet; set: (d: DesktopSet) => void }) {
  const [busy, sb] = useState(false), z = (k: "achtergrond" | "vraagMap" | "opstarten") => (v: boolean) => void desktop()!.instellen(k, v).then(set);
  return <Card><CardHead title="Deze computer" sub={`Windows-app versie ${d.versie}`}><Btn sm icon={RefreshCw} busy={busy} onClick={async () => { sb(true); try { await desktop()!.updates(); } finally { sb(false); } }}>Naar updates zoeken</Btn></CardHead>
    <Switch on={d.achtergrond} set={z("achtergrond")} label="Meldingen ontvangen als het venster dicht is" help="De app blijft dan actief naast de klok" />{d.opstarten !== null && <Switch on={d.opstarten} set={z("opstarten")} label="Starten met Windows" />}<Switch on={d.vraagMap} set={z("vraagMap")} label="Bij elke download vragen waar het bestand moet komen" help="Anders komt alles in de map Downloads" />
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-[14.5px] text-ink-2"><span className="min-w-0 break-all">Verbonden met {d.server}</span><Btn sm v="ghost" onClick={() => desktop()!.ander()}>Ander adres</Btn></div></Card>;
}
function Downloads({ windows }: { windows: boolean }) {
  const q = useApi<{ windows: App; android: App }>("/apps"), can = useCan();
  return <Card><CardHead title="Apps" sub="Hetzelfde CRM op uw computer en telefoon" /><Load q={q} rows={2}>{(a) => <ul className="divide-y divide-line">
    {windows && <Rij icon={Monitor} t="Windows" sub={a.windows ? `Versie ${a.windows.version}, ${bytes(a.windows.size)}` : can("settings.write") ? "Nog niet op de server gezet. Zie de handleiding, hoofdstuk Apps." : "Nog niet beschikbaar"} url={a.windows?.url} />}
    <Rij icon={Smartphone} t="Android" sub={a.android ? `Versie ${a.android.version}, ${bytes(a.android.size)}` : can("settings.write") ? "Nog niet op de server gezet. Zie de handleiding, hoofdstuk Apps." : "Nog niet beschikbaar"} url={a.android?.url} />
    <Rij icon={Smartphone} t="iPhone en iPad" sub="Open dit webadres in Safari, tik op Deel en kies Zet op beginscherm. Het CRM opent daarna als app." /></ul>}</Load></Card>;
}
const Rij = ({ icon: I, t, sub, url }: { icon: typeof Monitor; t: string; sub: string; url?: string }) => <li className="flex items-center gap-3 py-3"><I size={20} className="shrink-0 text-ink-3" aria-hidden /><div className="min-w-0 flex-1"><div>{t}</div><div className="text-[13.5px] text-ink-3">{sub}</div></div>{url && <LinkBtn sm icon={Download} href={url}>Downloaden</LinkBtn>}</li>;
