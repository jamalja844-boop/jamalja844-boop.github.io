"use client";
import { Building2, Plus } from "lucide-react";
import { useApi, useCan } from "@/lib/session";
import { EntityList } from "@/components/table";
import { Btn, PageHead, useParam } from "@/components/ui";
import { NewLead } from "@/components/new-lead";
import { useRouter } from "next/navigation";
export default function Klanten() { const can = useCan(), r = useRouter(), [n, sn] = useParam("nieuw"); const a = useApi<any>("/customers", { size: 1, "f.status": "ACTIEF" }); return <><PageHead title="Klanten" sub={a.data ? `${a.data.total} actieve klanten` : undefined}>{can("deals.write") && <Btn icon={Plus} onClick={() => sn("1")}>Nieuwe lead</Btn>}</PageHead><EntityList name="customers" filters={["status", "type", "region"]} href={(c) => `/klanten/${c.id}`} icon={Building2} empty="Voeg uw eerste klant toe of laat aanvragen via de website binnenkomen." />{n && <NewLead close={() => sn("")} done={(id) => r.push(`/pipeline?kans=${id}`)} />}</>; }
