"use client";
import { useParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/lib/session";
import { Offer } from "@/components/offer";
import { Empty, Load } from "@/components/ui";
import { FileQuestion } from "lucide-react";
export default function P() { const { token } = useParams<{ token: string }>(), base = `/public/quotes/${token}`, qc = useQueryClient(), q = useApi<any>(base); if (q.error) return <Empty icon={FileQuestion} title={q.error.status === 404 ? "Deze offerte is niet gevonden" : "De offerte kan nu niet worden geopend"}>{q.error.status === 404 ? "De link klopt niet of is vervangen door een nieuwe versie. Bel of mail ons gerust." : q.error.message}</Empty>; return <Load q={q}>{(d) => <><h1 className="sr-only">Offerte {d.number}</h1><Offer q={d} base={base} set={(x) => qc.setQueryData([base, {}], x)} /></>}</Load>; }
