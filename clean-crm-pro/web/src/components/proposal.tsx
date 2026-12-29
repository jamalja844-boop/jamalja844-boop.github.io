"use client";
import { Check, Mail, TriangleAlert, X } from "lucide-react";
import { Badge, Btn, Card, LinkBtn, Note } from "./ui";
const S: Record<string, [string, "amber" | "green" | "grey"]> = { open: ["Wacht op uw akkoord", "amber"], uitgevoerd: ["Uitgevoerd", "green"], afgewezen: ["Afgewezen", "grey"] };
/** Kaart met een voorstel van CLEAN AI, Claude of ChatGPT. Er gebeurt pas iets na een klik op de eerste knop. */
export function ProposalCard({ p, run, reject, open, busy, state, sub, ok = "Uitvoeren", className }: { p: any; run: () => void; reject: () => void; open: () => void; busy?: boolean; state?: [string, "amber" | "green" | "grey" | "red"]; sub?: React.ReactNode; ok?: string; className?: string }) {
  const [label, tone] = state ?? S[p.status] ?? S.open, wait = p.status === "open" && !state;
  return <Card className={className ?? (wait ? "border-action!" : undefined)}><div className="mb-2 flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-[16px] break-words">{p.title}</h3>{sub && <p className="text-[13.5px] text-ink-2">{sub}</p>}</div><Badge tone={tone}>{label}</Badge></div>
    <dl className="space-y-1.5">{p.details.filter((d: any) => d.value).map((d: any, i: number) => <div key={i} className="sm:grid sm:grid-cols-[150px_1fr] sm:gap-3"><dt className="text-ink-2">{d.label}</dt><dd className="min-w-0 break-words whitespace-pre-line">{d.value}{d.claim && <span className="mt-1 flex w-fit items-start gap-1.5 rounded-md bg-warn-soft px-2 py-0.5 text-[13px] font-medium text-warn"><TriangleAlert size={14} className="mt-0.5 shrink-0" />Opgegeven via {p.via ?? "Claude"}, controleer dit</span>}</dd></div>)}</dl>
    {p.warnings?.length > 0 && <div className="mt-3"><Note tone="amber" icon={TriangleAlert}>{p.warnings.join(" ")}</Note></div>}
    <div className="mt-4 flex flex-wrap gap-2 empty:hidden">{wait ? <>{p.compose ? <Btn v="primary" icon={Mail} onClick={open}>Openen en controleren</Btn> : <Btn v="primary" icon={Check} busy={busy} onClick={run}>{ok}</Btn>}<Btn icon={X} disabled={busy} onClick={reject}>Niet doen</Btn></> : p.link && !p.link.endsWith("#") && p.status === "uitgevoerd" ? <LinkBtn href={p.link}>Bekijken</LinkBtn> : null}</div></Card>;
}
