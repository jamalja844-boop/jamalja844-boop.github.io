"use client";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CircleCheck, Clock, ImageUp, Link2Off, UploadCloud } from "lucide-react";
import { upload } from "@/components/docs";
import { Btn, Card, clsx, Empty, ErrorBox, Load } from "@/components/ui";
import { bytes } from "@/lib/format";
import { useAct, useApi } from "@/lib/session";

/** Eenmalige uploadpagina. Werkt zonder in te loggen, maar alleen met de link en alleen tien minuten. */
export default function Page() {
  const { token } = useParams<{ token: string }>(), q = useApi<any>(`/public/upload/${token}`, {}, { stale: Infinity }), [done, sd] = useState<any>(null);
  if (done) return <Card className="mx-auto max-w-xl"><Empty icon={CircleCheck} title={done.bestanden.length === 1 ? "Het bestand staat in de beeldbank" : `${done.bestanden.length} bestanden staan in de beeldbank`}>{done.bestanden[0].rechten === "AI-beeld" ? "Het is vastgelegd als AI-beeld." : "Bevestig in het CRM nog dat u dit mag gebruiken. Daarna kan het in een bericht, video of advertentie."} U kunt deze pagina sluiten.</Empty></Card>;
  if (q.error) return <Card className="mx-auto max-w-xl"><Empty icon={Link2Off} title={q.error.status === 404 ? "Deze link klopt niet" : "Deze link werkt niet meer"}>{q.error.message}</Empty></Card>; return <Load q={q}>{(d) => <Form d={d} token={token} done={sd} />}</Load>;
}
function Form({ d, token, done }: { d: any; token: string; done: (r: any) => void }) {
  const [files, sf] = useState<File[]>([]), [over, so] = useState(false), [left, sl] = useState(() => +new Date(d.expiresAt) - Date.now()), inp = useRef<HTMLInputElement>(null); useEffect(() => { const t = setInterval(() => sl(+new Date(d.expiresAt) - Date.now()), 1000); return () => clearInterval(t); }, [d.expiresAt]);
  const go = useAct(() => upload(files, {}, `/public/upload/${token}`), { done, fail: () => true }), change = (l: File[]) => { go.reset(); sf(l.slice(0, 10)); }, add = (l: FileList | null) => { if (l?.length) change([...files, ...l]); }, big = files.reduce((a, f) => a + f.size, 0) > d.max * 1e6, m = Math.max(0, Math.floor(left / 60e3)), s = Math.max(0, Math.floor((left % 60e3) / 1000));
  return <Card className="mx-auto max-w-xl"><h1 className="text-[24px]">Beeld toevoegen</h1><p className="mt-1.5 text-ink-2">Voor de beeldbank van {d.name}{d.app ? `, gevraagd via ${d.app}` : ""}.{d.alt ? ` Het gaat om: ${d.alt}.` : ""}</p>
    <button type="button" onClick={() => inp.current?.click()} onDragOver={(e) => { e.preventDefault(); so(true); }} onDragLeave={() => so(false)} onDrop={(e) => { e.preventDefault(); so(false); add(e.dataTransfer.files); }} className={clsx("mt-5 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors", over ? "border-action bg-action-soft" : "border-line-strong hover:bg-sunken")}><UploadCloud size={30} className="text-action-text" aria-hidden /><span className="font-medium">Kies een foto, video of muziek</span><span className="text-[14px] text-ink-2">Samen hoogstens {d.max} MB</span></button><input ref={inp} type="file" multiple hidden accept="image/*,video/mp4,video/webm,video/quicktime,audio/*" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
    {files.length > 0 && <ul className="mt-4 divide-y divide-line">{files.map((f, i) => <li key={i} className="flex items-center gap-3 py-2.5"><ImageUp size={18} className="shrink-0 text-ink-3" aria-hidden /><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="num text-[14px] text-ink-2">{bytes(f.size)}</span><Btn sm v="ghost" onClick={() => change(files.filter((_, j) => j !== i))}>Weghalen</Btn></li>)}</ul>}
    <div className="mt-4 space-y-3"><ErrorBox error={go.error as any} />{big && <p className="text-warn">Dit is samen meer dan {d.max} MB. Kies minder of kleinere bestanden.</p>}<div className="flex flex-wrap items-center justify-between gap-3"><span className="num flex items-center gap-2 text-[14.5px] text-ink-2"><Clock size={16} aria-hidden />{left > 0 ? `Nog ${m}:${String(s).padStart(2, "0")} geldig` : "De link is verlopen"}</span><Btn v="primary" icon={UploadCloud} disabled={!files.length || big || left <= 0} busy={go.isPending} onClick={() => go.mutate()}>{files.length > 1 ? `${files.length} bestanden versturen` : "Versturen"}</Btn></div></div></Card>;
}
