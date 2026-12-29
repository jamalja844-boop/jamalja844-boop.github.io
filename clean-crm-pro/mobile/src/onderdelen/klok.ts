import { useMemo } from "react";
import { useApi } from "@/lib/data";
import { klokStand, stuur, useWachtrij } from "@/lib/wachtrij";
import { plek } from "@/lib/plek";
export type Dienst = { id: string; occ: string | null; title: string; status: string; startAt: string; endAt: string; clock: boolean; address: string | null; description: string | null; customer: { id: string; name: string } | null; location: { id: string; name: string; accessInfo: string | null; instructions: string | null } | null; instructions: string | null; programs: { id: string; name: string; items: { ruimte?: string; werk?: string; frequentie?: string }[] }[]; colleagues: string[] };
export type Vandaag = { name: string; shifts: Dienst[]; open: { id: string; startAt: string; customer: { name: string } | null } | null };
/** Diensten van vandaag, met wat nog in de wachtrij staat er al in verwerkt. */
export function useVandaag() { const q = useApi<Vandaag>("/self/today", {}, { elke: 60000 }), r = useWachtrij(); const open = useMemo(() => { const s = klokStand(r); return s ? (s.open ? { startAt: s.at, naam: s.naam, wacht: true } : null) : q.data?.open ? { startAt: q.data.open.startAt, naam: q.data.open.customer?.name ?? "", wacht: false } : null; }, [r, q.data]); return { ...q, open }; }
/** Het moment van tikken telt, niet het moment waarop de plek is gevonden. */
export const klokIn = async (b: { eventId?: string; qr?: string; nfc?: string }, naam: string) => { const at = new Date().toISOString(); return stuur("in", "/self/clock-in", { ...b, ...(await plek()) }, naam, { at }); };
export const klokUit = async (b: { breakMinutes: number; note: string | null }, naam: string) => { const at = new Date().toISOString(); return stuur<{ minutes: number }>("uit", "/self/clock-out", { ...b, ...(await plek()) }, naam, { at }); };
