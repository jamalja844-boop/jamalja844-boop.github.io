"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Check, TriangleAlert, X } from "lucide-react";
import { Btn, ErrorBox, LinkBtn, Loading, Note, Switch } from "@/components/ui";
import { ApiError, post } from "@/lib/api";
import { useApi } from "@/lib/session";
type V = { fout?: string; terug?: string; programma: string; plaats: string; gebruiker: { name: string; email: string }; geld: boolean };
/** Toestemming voor Claude. Inloggen en tweestapsverificatie lopen via het gewone inlogscherm. */
export default function Koppelen() {
  const s = useSearchParams(), r = useRouter(), qc = useQueryClient(), verzoek = s.toString(), q = useApi<V>(`/claude/authorize?${verzoek}`, undefined, { stale: Infinity }), [geld, sg] = useState(false), [busy, sb] = useState(""), [err, se] = useState<ApiError | null>(null); const back = `/login?naar=${encodeURIComponent(`/oauth/authorize?${verzoek}`)}`, un = q.error?.status === 401;
  useEffect(() => { if (un) r.replace(back); }, [un, r, back]); useEffect(() => { if (q.data?.terug) window.location.replace(q.data.terug); }, [q.data?.terug]);
  const go = async (akkoord: boolean) => { sb(akkoord ? "ja" : "nee"); se(null); try { const x = await post<{ url: string }>("/claude/authorize", { verzoek, akkoord, geld }); window.location.assign(x.url); setTimeout(() => sb("klaar"), 1500); } catch (e) { se(e as ApiError); sb(""); } }; const other = async () => { await post("/auth/logout").catch(() => {}); qc.clear(); r.replace(back); };
  if (busy === "klaar") return <div className="space-y-2"><h1 className="text-[30px]">Klaar</h1><p className="text-ink-2">U kunt dit venster sluiten en verdergaan in Claude.</p></div>; if (q.error && !un) return <div className="space-y-4"><h1 className="text-[30px]">Claude koppelen</h1><ErrorBox error={q.error} /><div className="flex flex-wrap gap-2">{q.error.status === 403 && <LinkBtn v="primary" href="/account">Naar Mijn account</LinkBtn>}<Btn onClick={() => void other()}>Ander account gebruiken</Btn></div></div>;
  const d = q.data; if (!d || d.terug) return <Loading rows={4} />; if (d.fout) return <div className="space-y-4"><h1 className="text-[30px]">Koppelen lukt niet</h1><Note tone="red" icon={TriangleAlert}>{d.fout}</Note><LinkBtn href="/">Naar het CRM</LinkBtn></div>; const local = d.plaats !== "CLAUDE";
  return <div className="space-y-5"><div><h1 className="text-[30px]">Claude koppelen</h1><p className="mt-1 text-ink-2">{local ? `${d.programma} op deze computer` : "De Claude-app"} vraagt toegang tot CLEAN CRM PRO.</p></div>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-sunken px-4 py-3"><span className="min-w-0"><span className="block font-medium">{d.gebruiker.name}</span><span className="block truncate text-[14px] text-ink-2">{d.gebruiker.email}</span></span><button type="button" onClick={() => void other()} className="min-h-8 text-[14px] text-action-text underline-offset-2 hover:underline">Ander account</button></div>
    <ul className="space-y-2">{["Gegevens lezen die u zelf ook mag zien", "Voorstellen en concepten voor u klaarzetten"].map((t) => <li key={t} className="flex gap-2.5"><Check size={19} className="mt-0.5 shrink-0 text-good" aria-label="Mag wel" />{t}</li>)}{["Goedkeuren, versturen, publiceren, betalen of verwijderen", "Instellingen, sleutels en back-ups openen"].map((t) => <li key={t} className="flex gap-2.5 text-ink-2"><X size={19} className="mt-0.5 shrink-0" aria-label="Mag niet" />{t}</li>)}</ul>
    {d.geld && <div className="border-y border-line py-2"><Switch on={geld} set={sg} label="Ook lonen en winst per klant laten zien" help="U kunt dit later nog wijzigen." /></div>}
    <p className="text-[14px] text-ink-2">Wat Claude opvraagt, gaat naar Anthropic onder uw eigen Claude-abonnement. {local ? "Hierna gaat u terug naar het programma op deze computer." : "Hierna gaat u terug naar claude.ai."} Heeft u dit niet zelf gestart? Kies dan Weigeren.</p><ErrorBox error={err} />
    <div className="flex gap-2"><Btn v="primary" className="flex-1" busy={busy === "ja"} disabled={!!busy} onClick={() => void go(true)}>Toestaan</Btn><Btn className="flex-1" busy={busy === "nee"} disabled={!!busy} onClick={() => void go(false)}>Weigeren</Btn></div></div>;
}
