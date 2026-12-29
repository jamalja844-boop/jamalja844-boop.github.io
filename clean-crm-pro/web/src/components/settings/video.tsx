"use client";
import { ExternalLink } from "lucide-react";
import { useApi } from "@/lib/session";
import { PROVIDER_INFO, usd, type VideoProviderKey } from "@/shared/video";
import { Badge, Load, Note } from "@/components/ui";
import { Section, type F } from "./base";
import { Test } from "./tabs";

const FIELDS: Partial<Record<VideoProviderKey, F[]>> = { ELEVENLABS: [{ k: "region", l: "Opslag van gegevens", t: "select", o: [{ value: "WERELD", label: "Standaard" }, { value: "EU", label: "Alleen in de EU (Enterprise-account)" }] }, { k: "model", l: "Stemmodel", t: "select", o: [{ value: "eleven_multilingual_v2", label: "Multilingual v2, rustig en natuurlijk" }, { value: "eleven_v3", label: "Eleven v3, meer expressie" }, { value: "eleven_flash_v2_5", label: "Flash v2.5, half zoveel tegoed" }] }] };
/** Videodiensten, met wat elke dienst doet, wat u nodig heeft en een echte controle van de sleutel. */
export function VideoTab() {
  const s = useApi<any>("/ads/video-studio"); return <><Section k="video" title="Maandplafond" sub="Hoogste bedrag dat per maand bij AI-videodiensten mag worden besteld, in dollars. Elke bestelling vraagt daarnaast om een akkoord." fields={[{ k: "monthlyCap", l: "Plafond per maand ($)", t: "number" }]}><Load q={s} rows={1}>{(d) => <p className="mb-4 text-ink-2">Deze maand besteld: {usd(d.used)}. De stem van ElevenLabs loopt via uw abonnement daar en telt hier niet mee.</p>}</Load></Section>
    <Note>Zonder koppeling werkt de videostudio ook: met uw eigen foto&apos;s en video&apos;s, uw eigen stem of een zelf gefilmde presentator. De diensten hieronder zijn een aanvulling.</Note>
    {(Object.keys(PROVIDER_INFO) as VideoProviderKey[]).map((k) => { const i = PROVIDER_INFO[k]; return <Section key={k} k={i.setting} title={i.label} sub={i.what} fields={[{ k: "enabled", l: "Koppeling gebruiken", t: "bool" }, ...(FIELDS[k] ?? [])]} secret={{ label: "API-sleutel", help: <>Te vinden bij {i.where}. <a href={i.host} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-action-text underline">Openen<ExternalLink size={12} aria-hidden /></a></> }} after={() => <Test path={`/ads/video-studio/check/${k}`} label="Sleutel controleren" />}><p className="mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-ink-2">{s.data && (s.data.providers[k] ? <Badge tone="green">Gekoppeld</Badge> : <Badge tone="amber">Nog niet gekoppeld</Badge>)}Nodig: {i.need}</p></Section>; })}
    <Note>OpenAI is hier niet te kiezen. OpenAI is op 24 september 2026 gestopt met Sora-video. Google Veo gebruikt u via Runway.</Note></>;
}
