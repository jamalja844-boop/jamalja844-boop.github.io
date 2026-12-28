"use client";
import { useParams } from "next/navigation";
import { useApi } from "@/lib/session";
import { QuoteEditor } from "@/components/quote-editor";
import { Load, Note } from "@/components/ui";
export default function Bewerken() { const { id } = useParams<{ id: string }>(), q = useApi<any>(`/quotes/${id}`, undefined, { stale: Infinity }); return <Load q={q}>{(d) => d.status === "GEACCEPTEERD" ? <Note tone="amber">Deze offerte is geaccepteerd en kan niet meer worden gewijzigd. Maak een kopie voor een nieuwe offerte.</Note> : <QuoteEditor q={d} />}</Load>; }
