"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ApiError, newId } from "@/lib/api";
import { today } from "@/lib/format";
import { d10, EMPTY, type Line, lineBody, lineReady, toLine } from "./parts";

/** Wat er op dit toestel van een snelle factuur wordt bewaard. `send` is een verstuuropdracht waarop nog geen antwoord kwam. */
export type Quick = { requestId: string; id?: string; maybe?: boolean; fixed?: boolean; customerId: string; customerName: string; lines: Line[]; date: string; dueDate: string; serviceFrom: string; serviceTo: string; reference: string; notes: string; reverseCharge: boolean; design: string; quoteId: string; quoteLabel?: string; hours?: string[]; hoursLabel?: string; viaApp?: string | null; send?: any };
export const fresh = (x: Partial<Quick> = {}): Quick => ({ requestId: newId(), customerId: "", customerName: "", lines: [EMPTY], date: today(), dueDate: "", serviceFrom: "", serviceTo: "", reference: "", notes: "", reverseCharge: false, design: "", quoteId: "", ...x });
export const fromInvoice = (d: any): Quick => fresh({ id: d.id, fixed: !!(d.contractId || d.creditOfId), customerId: d.customerId, customerName: d.customer.name, lines: d.lines.length ? d.lines.map(toLine) : [EMPTY], date: d10(d.date), dueDate: d10(d.dueDate), serviceFrom: d10(d.serviceFrom), serviceTo: d10(d.serviceTo), reference: d.reference ?? "", notes: d.notes ?? "", reverseCharge: d.reverseCharge, design: d.design ?? "", quoteId: d.quoteId ?? "", viaApp: d.viaApp, ...(d.hours?.length && { hours: d.hours, hoursLabel: "eerder gekozen maanden" }) });
export const bodyOf = (v: Quick) => ({ customerId: v.customerId, date: v.date, dueDate: v.dueDate || null, serviceFrom: v.serviceFrom || null, serviceTo: v.serviceTo || v.serviceFrom || null, reference: v.reference || null, notes: v.notes || null, reverseCharge: v.reverseCharge, design: v.design || null, quoteId: v.quoteId || null, ...(v.hours && { timeEntryIds: v.hours }), lines: v.lines.map(lineBody) });
export const ready = (v: Quick) => !!v.customerId && !!v.date && v.lines.length > 0 && v.lines.every(lineReady);
export const isBlank = (l: Line) => !l.description.trim() && !l.unitPrice.trim();

const PRE = "cleancrm:factuur:", MAX = 14 * 864e5;
export const stash = {
  read(user: string): Quick | null { try { const x = JSON.parse(localStorage.getItem(PRE + user) ?? "null"); return x && Date.now() - x.at < MAX && x.v?.requestId ? x.v : null; } catch { return null; } },
  write(user: string, v: Quick) { try { localStorage.setItem(PRE + user, JSON.stringify({ at: Date.now(), v })); } catch { /* geen ruimte of privémodus: het concept op de server blijft */ } },
  clear(user: string) { try { localStorage.removeItem(PRE + user); } catch { /* niets te wissen */ } },
};
/** Bij uitloggen blijft er niets van een klant op het toestel achter. */
export function clearStashes() { try { for (const k of Object.keys(localStorage)) if (k.startsWith(PRE)) localStorage.removeItem(k); } catch { /* geen opslag */ } }

export type Saving = { state: "leeg" | "bezig" | "klaar" | "wacht" | "fout"; text?: string; fields?: Record<string, string> };
const wait = (ms: number) => AbortSignal.timeout(ms);
/** Bewaart het concept op de server: één verzoek tegelijk, met nieuwe pogingen als de verbinding wegvalt. */
export function useSync(v: Quick | null, patchV: (x: Partial<Quick>) => void) {
  const cur = useRef(v), s = useRef<{ saved: string; busy: Promise<unknown> | null }>({ saved: "", busy: null }), [st, set] = useState<Saving>({ state: "leeg" }); cur.current = v;
  const known = useCallback((x: Quick) => { s.current.saved = JSON.stringify(bodyOf(x)); }, []);
  const flush = useCallback(async (): Promise<string> => {
    const m = s.current; while (m.busy) await m.busy.catch(() => {}); const go = async (): Promise<string> => {
      const x = cur.current!, b = bodyOf(x), j = JSON.stringify(b); if (x.id && m.saved === j) return x.id;
      if (x.id) { try { await api("PATCH", `/invoices/${x.id}`, b, wait(2e4)); } catch (e) { if ((e as ApiError).status !== 404) throw e; const n = { id: undefined, requestId: newId(), maybe: false }; cur.current = { ...cur.current!, ...n }; patchV(n); return go(); } m.saved = j; }
      else { let r: any; try { r = await api("POST", "/invoices", { ...b, requestId: x.requestId }, wait(2e4)); } catch (e) { const c = (e as ApiError).status; if (!c || c >= 500) { cur.current = { ...cur.current!, maybe: true }; patchV({ maybe: true }); } throw e; }
        // Kwam een eerdere poging toch aan, dan geeft de server die factuur terug. Daarna zetten we de laatste inhoud erin.
        if (!x.maybe) m.saved = j; const n = { id: r.id as string, maybe: false }; cur.current = { ...cur.current!, ...n }; patchV(n); }
      return ready(cur.current!) && JSON.stringify(bodyOf(cur.current!)) !== m.saved ? go() : cur.current!.id!;
    };
    set({ state: "bezig" }); const p = go(); m.busy = p; try { const id = await p; set({ state: "klaar" }); return id; } catch (e) { const x = e as ApiError; set(!x.status || x.status >= 500 ? { state: "wacht" } : { state: "fout", text: x.message, fields: x.fields }); throw e; } finally { m.busy = null; }
  }, [patchV]);
  const j = v && ready(v) && !v.send ? JSON.stringify(bodyOf(v)) : "";
  useEffect(() => { if (!j || j === s.current.saved) return; const t = setTimeout(() => void flush().catch(() => {}), 700); return () => clearTimeout(t); }, [j, flush]);
  useEffect(() => { if (st.state !== "wacht" || !j) return; const again = () => void flush().catch(() => {}); const t = setInterval(again, 6000); addEventListener("online", again); return () => { clearInterval(t); removeEventListener("online", again); }; }, [st.state, j, flush]);
  return { st, flush, known };
}
