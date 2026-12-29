import { useSyncExternalStore } from "react";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { ApiFout, roep, verbinding } from "./api";
import { bewaar, lees } from "./kluis";
/**
 * Werken zonder internet. Wat niet verstuurd kan worden blijft versleuteld op de telefoon staan en gaat vanzelf mee zodra er weer bereik is.
 * Elk verzoek heeft een eigen kenmerk: komt het toch dubbel aan, dan verwerkt de server het maar één keer.
 */
export type Soort = "in" | "uit" | "checklist" | "rit" | "verlof" | "foto";
export type Klus = { id: string; user: string; soort: Soort; pad: string; body: any; naam: string; at: string; fout?: string; foto?: { uri: string; naam: string; type: string } };
let rij: Klus[] = [], gebruiker = "", bezig = false, geladen: Promise<void> | null = null; const hoor = new Set<() => void>(); let mijn: Klus[] = [];
const klok = (k: Klus) => k.soort === "in" || k.soort === "uit";
const zet = async (r: Klus[]) => { rij = r; mijn = rij.filter((k) => k.user === gebruiker); hoor.forEach((f) => f()); await bewaar("wachtrij", rij); };
export const start = (user: string) => { gebruiker = user; return (geladen ??= lees<Klus[]>("wachtrij").then((r) => { rij = r ?? []; })).then(() => { mijn = rij.filter((k) => k.user === gebruiker); hoor.forEach((f) => f()); }); };
export const useWachtrij = () => useSyncExternalStore((f) => { hoor.add(f); return () => hoor.delete(f); }, () => mijn, () => mijn);
const lading = (k: Klus) => { if (!k.foto) return k.body; const f = new FormData(); f.append("files", new File(k.foto.uri) as unknown as Blob, k.foto.naam); for (const [a, b] of Object.entries(k.body)) f.append(a, String(b)); return f; };
/** Verstuurt meteen. Zonder bereik komt het in de wachtrij; dan is het antwoord `null`. */
export async function stuur<T = any>(soort: Soort, pad: string, body: any, naam: string, o: { at?: string; foto?: Klus["foto"] } = {}): Promise<T | null> {
  await start(gebruiker); const k: Klus = { id: randomUUID(), user: gebruiker, soort, pad, body, naam, at: o.at ?? new Date().toISOString(), foto: o.foto }; const achter = () => zet([...rij, { ...k, body: klok(k) ? { ...body, at: k.at } : body }]);
  if (klok(k) && mijn.some((x) => klok(x) && !x.fout)) { await achter(); void verwerk(); return null; }
  try { return await roep<T>("POST", pad, { body: lading(k), ref: k.id, wacht: soort === "foto" ? 60000 : 12000 }); } catch (e) { if (!(e instanceof ApiFout) || !e.weg) throw e; await achter(); return null; }
}
/** Verstuurt wat nog klaarstaat, in de volgorde waarin het is gedaan. Geeft het aantal verstuurde zaken terug. */
export async function verwerk(): Promise<number> {
  if (bezig || !gebruiker || !verbinding.token) return 0; bezig = true; let n = 0;
  try { await start(gebruiker); for (const k of mijn.filter((x) => !x.fout)) { try { await roep("POST", k.pad, { body: lading(k), ref: k.id }); await zet(rij.filter((x) => x.id !== k.id)); n++; if (k.foto) try { new File(k.foto.uri).delete(); } catch { /* al weg */ } } catch (e) { if (!(e instanceof ApiFout) || e.weg || e.status === 401 || e.status === 429 || e.data?.bezig) break; await zet(rij.map((x) => (x.id === k.id ? { ...x, fout: (e as Error).message } : x))); } } } finally { bezig = false; }
  return n;
}
export const opnieuw = async () => { await zet(rij.map((k) => (k.user === gebruiker ? { ...k, fout: undefined } : k))); return verwerk(); };
export const weg = async (id: string) => { await zet(rij.filter((k) => k.id !== id)); };
/** Of iemand volgens de wachtrij is ingeklokt: gaat voor op wat de server nog niet weet. */
export function klokStand(r: Klus[]): { open: boolean; at: string; naam: string } | null { const k = [...r].reverse().find((x) => klok(x) && !x.fout); return k ? { open: k.soort === "in", at: k.at, naam: k.naam } : null; }
