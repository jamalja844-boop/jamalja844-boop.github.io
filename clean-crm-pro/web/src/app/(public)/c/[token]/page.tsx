"use client";
import { useParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { FileQuestion } from "lucide-react";
import { useApi } from "@/lib/session";
import { Deal } from "@/components/offer";
import { Empty, Load } from "@/components/ui";
export default function P() { const { token } = useParams<{ token: string }>(), base = `/public/contracts/${token}`, qc = useQueryClient(), q = useApi<any>(base); if (q.error) return <Empty icon={FileQuestion} title={q.error.status === 404 ? "Deze overeenkomst is niet gevonden" : "De overeenkomst kan nu niet worden geopend"}>{q.error.status === 404 ? "De link klopt niet of is vervangen. Bel of mail ons gerust." : q.error.message}</Empty>; return <Load q={q}>{(d) => <><h1 className="sr-only">Overeenkomst {d.number}</h1><Deal k={d} base={base} set={(x) => qc.setQueryData([base, {}], x)} /></>}</Load>; }
