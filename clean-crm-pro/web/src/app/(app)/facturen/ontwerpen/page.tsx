"use client";
import { useState } from "react";
import { Check, SlidersHorizontal, UserRound } from "lucide-react";
import { put } from "@/lib/api";
import { useAct } from "@/lib/session";
import { designLabel } from "@/shared/invoice";
import { Pick } from "@/components/form";
import { Btn, Field, LinkBtn, Load, Modal, Note, PageHead } from "@/components/ui";
import { Customize, type Designs, DesignView, Gallery, useDesigns } from "@/components/invoice/design";
export default function Ontwerpen() {
  const q = useDesigns(), [open, so] = useState(""), [adjust, sa] = useState(false), [klant, sk] = useState(""); const std = useAct((k: string) => put("/invoice-designs", { standard: k }), { ok: (_, k) => `${designLabel(k)} is nu uw standaardontwerp`, done: () => so("") });
  return <><PageHead back={{ href: "/facturen", label: "Facturen" }} title="Factuurontwerpen" sub={q.data ? `Standaard: ${designLabel(q.data.standard)}` : undefined}>{q.data?.canEdit && <Btn icon={SlidersHorizontal} onClick={() => sa(true)}>Aanpassen</Btn>}</PageHead>
    <Load q={q}>{(d) => <>{!d.iban && <div className="mb-5"><Note tone="amber" action={d.canEdit ? <LinkBtn sm href="/instellingen?tab=bedrijf">IBAN invullen</LinkBtn> : undefined}>Er is nog geen IBAN ingevuld. Daarom staat er geen rekeningnummer en geen betaal-QR op uw facturen.</Note></div>}<Gallery d={d} value={d.standard} pick={so} badge={(k) => (k === d.standard ? "Standaard" : null)} />
      {open && <DesignView k={open} d={d} close={() => so("")}>{d.canChoose && <Btn icon={UserRound} onClick={() => sk(open)}>Voor een klant</Btn>}{d.canEdit && <Btn v="primary" icon={Check} disabled={open === d.standard} busy={std.isPending} onClick={() => std.mutate(open)}>{open === d.standard ? "Is uw standaard" : "Als standaard gebruiken"}</Btn>}</DesignView>}{klant && <ForCustomer k={klant} close={() => sk("")} />}{adjust && <Customize d={d as Designs} close={() => sa(false)} />}</>}</Load></>;
}
function ForCustomer({ k, close }: { k: string; close: () => void }) { const [id, si] = useState<string | null>(null), go = useAct(() => put(`/invoice-designs/customers/${id}`, { design: k }), { ok: "Het ontwerp is bij de klant bewaard", done: close }); return <Modal open close={close} title="Ontwerp voor een klant" sub={`Nieuwe facturen van deze klant krijgen ${designLabel(k)}.`} foot={<><Btn v="ghost" onClick={close}>Annuleren</Btn><Btn v="primary" disabled={!id} busy={go.isPending} onClick={() => go.mutate()}>Bewaren</Btn></>}><Field label="Klant"><Pick entity="customers" value={id} set={(x) => si(x)} /></Field></Modal>; }
