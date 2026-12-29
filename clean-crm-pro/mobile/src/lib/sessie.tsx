import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import { useQueryClient } from "@tanstack/react-query";
import { ApiFout, roep, verbinding } from "./api";
import { serverAdres } from "./adres";
import { geheim } from "./geheim";
import { bewaar, gewoon, lees, vergeet, wisCache } from "./kluis";
import { pushAan, pushUit } from "./melden";
import { start } from "./wachtrij";
export type Ik = { user: { id: string; name: string; email: string; role: string; customerId: string | null; employeeId: string | null; totpEnabled: boolean; mustChangePw: boolean }; permissions: string[]; require2fa: boolean; company: { name: string; phone: string; email: string; [k: string]: string }; env: string };
export type Fase = "laden" | "verbinden" | "inloggen" | "klaar"; const MIN = 60e3;
type S = { fase: Fase; ik: Ik | null; server: string; bericht: string | null; dicht: boolean; slot: boolean; verbind: (adres: string) => Promise<void>; ander: () => Promise<void>; login: (email: string, ww: string) => Promise<"klaar" | "code">; code: (c: string) => Promise<void>; uit: () => Promise<void>; open: (vraag: string) => Promise<boolean>; zetSlot: (aan: boolean, vraag: string) => Promise<boolean>; mag: (recht: string) => boolean };
const Ctx = createContext<S | null>(null); export const useSessie = () => useContext(Ctx)!; export const useIk = () => useContext(Ctx)!.ik!;
export const heeftRecht = (lijst: string[], p: string) => lijst.some((x) => x === "*" || x === p || (x.endsWith(".*") && p.startsWith(x.slice(0, -1))));
export const testversie = __DEV__ || process.env.EXPO_PUBLIC_TEST === "1";
export async function biometrie() { if (Platform.OS === "web") return false; return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE; }
export function SessieProvider({ children }: { children: ReactNode }) {
  const [fase, zf] = useState<Fase>("laden"), [ik, zi] = useState<Ik | null>(null), [server, zs] = useState(""), [bericht, zb] = useState<string | null>(null), [dicht, zd] = useState(false), [slot, zsl] = useState(false), qc = useQueryClient(), tussen = useRef<string | null>(null), weg = useRef(0), slotNu = useRef(false), vraagt = useRef(false);
  slotNu.current = slot && fase === "klaar";
  const binnen = useCallback(async (s: string, token: string) => { verbinding.zet(s, token); const m = await roep<Ik>("GET", "/auth/me"); await geheim.set("token", token); await bewaar("ik", m); await start(m.user.id); zi(m); zb(null); zf("klaar"); void pushAan(); return m; }, []);
  const dichtdoen = useCallback(async (reden: string | null) => { verbinding.zet(verbinding.server, null); await geheim.del("token"); await vergeet("ik"); await wisCache(); await start(""); qc.clear(); zi(null); zd(false); zb(reden); zf("inloggen"); }, [qc]);
  useEffect(() => { void (async () => {
    const [s, t, sl] = await Promise.all([gewoon.get("server"), geheim.get("token").catch(() => null), gewoon.get("slot")]); zs(s ?? ""); zsl(sl === "1"); if (!s) return zf("verbinden"); verbinding.zet(s, t); if (!t) return zf("inloggen");
    const m = await lees<Ik>("ik"); if (sl === "1") zd(true); if (m) { await start(m.user.id); zi(m); zf("klaar"); }
    try { await binnen(s, t); } catch (e) { if (e instanceof ApiFout && e.status === 401) await dichtdoen("U bent uitgelogd. Log opnieuw in."); else if (!m) { zb("Geen verbinding met de server"); zf("inloggen"); } }
  })(); }, [binnen, dichtdoen]);
  useEffect(() => { verbinding.bijUitloggen(() => void dichtdoen("U bent uitgelogd. Log opnieuw in.")); return () => verbinding.bijUitloggen(null); }, [dichtdoen]);
  useEffect(() => { const a = AppState.addEventListener("change", (x) => { if (x === "background") weg.current = Date.now(); if (x === "active" && weg.current) { if (slotNu.current && !vraagt.current && Date.now() - weg.current > MIN) zd(true); weg.current = 0; } }); return () => a.remove(); }, []);
  const w = useMemo<S>(() => {
    const vraagSlot = async (promptMessage: string) => { if (Platform.OS === "web") return true; vraagt.current = true; try { return (await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: undefined })).success; } finally { vraagt.current = false; } };
    return { fase, ik, server, bericht, dicht, slot, mag: (p) => heeftRecht(ik?.permissions ?? [], p),
      verbind: async (a) => { const s = serverAdres(a, testversie); let h: { ok?: boolean; database?: boolean }; try { h = await roep("GET", "/health", { server: s, token: null, wacht: 12000 }); } catch (e) { throw new Error(e instanceof ApiFout && e.status === 503 ? "Uw CRM heeft een storing. Probeer het over een paar minuten opnieuw." : e instanceof ApiFout && e.status === 0 ? "Geen verbinding met dit adres. Controleer het adres en uw internet." : "Op dit adres is geen CLEAN CRM PRO gevonden"); } if (typeof h.database !== "boolean") throw new Error("Op dit adres is geen CLEAN CRM PRO gevonden"); await gewoon.set("server", s); verbinding.zet(s, null); zs(s); zb(null); zf("inloggen"); },
      ander: async () => { await gewoon.del("server"); zs(""); zb(null); zf("verbinden"); },
      login: async (email, password) => { const r = await roep<{ need2fa: boolean; token: string }>("POST", "/auth/login", { body: { email, password, kind: "mobile" }, token: null }); if (r.need2fa) { tussen.current = r.token; return "code"; } await binnen(server, r.token); return "klaar"; },
      code: async (c) => { const r = await roep<{ token: string }>("POST", "/auth/2fa", { body: { code: c }, token: tussen.current }); tussen.current = null; await binnen(server, r.token); },
      uit: async () => { await pushUit(); await roep("POST", "/auth/logout", { wacht: 5000 }).catch(() => {}); await gewoon.del("slot"); zsl(false); await dichtdoen(null); },
      open: async (v) => { const ok = await vraagSlot(v); if (ok) zd(false); return ok; },
      zetSlot: async (aan, v) => { if (aan && !(await vraagSlot(v))) return false; await gewoon.set("slot", aan ? "1" : "0"); zsl(aan); return true; } };
  }, [fase, ik, server, bericht, dicht, slot, binnen, dichtdoen]);
  return <Ctx.Provider value={w}>{children}</Ctx.Provider>;
}
