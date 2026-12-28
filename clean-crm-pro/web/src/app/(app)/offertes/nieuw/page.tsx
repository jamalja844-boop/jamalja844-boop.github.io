"use client";
import { useSearchParams } from "next/navigation";
import { QuoteEditor } from "@/components/quote-editor";
export default function Nieuw() { const s = useSearchParams(); return <QuoteEditor init={{ customerId: s.get("klant") ?? undefined, dealId: s.get("kans") ?? undefined }} />; }
