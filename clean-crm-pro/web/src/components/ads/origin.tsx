"use client";
import Link from "next/link";
import { Megaphone } from "lucide-react";
import { euro } from "@/lib/format";
import { useCan } from "@/lib/session";

const NAME: Record<string, string> = { meta: "Facebook of Instagram", facebook: "Facebook", instagram: "Instagram", google: "Google", tiktok: "TikTok", linkedin: "LinkedIn", youtube: "YouTube", microsoft: "Microsoft", bing: "Microsoft" };
export type Origin = { dealId: string; title: string; campaign: { id: string; name: string } | null; ad: { id: string; number: number; headline: string } | null; source: string | null; page: string | null; leads?: number; spend?: number | null; perLead?: number | null };
/** Advertentie, campagne en gemeten kosten achter een aanvraag. */
export function AdOrigin({ o, title }: { o: Origin; title?: boolean }) {
  const can = useCan(); let page = ""; try { page = o.page ? new URL(o.page).pathname : ""; } catch { page = ""; } if (!o.campaign) return null;
  return <div className="flex gap-3 rounded-xl bg-sunken p-3.5"><Megaphone size={19} className="mt-0.5 shrink-0 text-action-text" aria-hidden /><div className="min-w-0 text-[14.5px]">{title && <div className="font-medium">{o.title}</div>}<div>{can("ads.read") ? <Link href={`/marketing/campagnes/${o.campaign.id}`} className="font-medium text-action-text hover:underline">{o.campaign.name}</Link> : <span className="font-medium">{o.campaign.name}</span>}{o.source && ` via ${NAME[o.source.toLowerCase()] ?? o.source}`}</div>{o.ad && <div className="text-ink-2">Advertentie {o.ad.number}: {o.ad.headline}</div>}{page && <div className="truncate text-ink-2">Pagina {page}</div>}{o.leads != null && <div className="mt-1 text-ink-2">{o.perLead != null && o.spend ? <>Gemiddeld <span className="font-medium text-ink num">{euro(o.perLead)}</span> per aanvraag ({o.leads} {o.leads === 1 ? "aanvraag" : "aanvragen"} voor {euro(o.spend)})</> : "Kosten nog niet gemeten"}</div>}</div></div>;
}
