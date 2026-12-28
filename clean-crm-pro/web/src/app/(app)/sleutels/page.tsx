"use client";
import { useState } from "react";
import { Eye, KeyRound } from "lucide-react";
import { get } from "@/lib/api";
import { useCan } from "@/lib/session";
import { EntityList } from "@/components/table";
import { Btn, Modal, PageHead, toast } from "@/components/ui";
export default function Sleutels() { const can = useCan(), [code, sc] = useState<{ label: string; code: string } | null>(null); return <><PageHead title="Sleutelbeheer" sub="Codes zijn versleuteld opgeslagen. Elke keer dat iemand een code bekijkt, komt dat in het logboek." /><EntityList name="keys" filters={["status", "kind"]} icon={KeyRound} empty="Registreer sleutels, passen en alarmcodes van klanten." extraActions={(k) => can("keys.codes") && k.hasCode !== false ? [{ label: "Code bekijken", icon: Eye, onClick: async () => { try { const r = await get(`/keys/${k.id}/reveal`); sc({ label: k.label, code: r.code }); } catch (e) { toast((e as Error).message, "bad"); } } }] : []} />{code && <Modal open close={() => sc(null)} title={code.label} foot={<Btn v="primary" onClick={() => sc(null)}>Sluiten</Btn>}><p className="py-4 text-center font-display text-[34px] font-semibold tracking-wide num">{code.code}</p></Modal>}</>; }
