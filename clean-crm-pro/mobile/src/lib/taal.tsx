import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { I18nManager, Platform } from "react-native";
import { getLocales } from "expo-localization";
import { reloadAppAsync } from "expo";
import { WOORDEN } from "@/talen/woorden";
import { gewoon } from "./kluis";
import { zetTijdTaal } from "./tijd";
/** De Nederlandse tekst is de sleutel. Zo krijgen ook foutmeldingen van de server een vertaling. */
export const TALEN = [["nl", "Nederlands"], ["en", "English"], ["ar", "العربية"], ["fr", "Français"], ["de", "Deutsch"], ["es", "Español"], ["tr", "Türkçe"], ["pl", "Polski"]] as const; export type Taal = (typeof TALEN)[number][0];
const NR: Record<Taal, number> = { nl: -1, en: 0, ar: 1, fr: 2, de: 3, es: 4, tr: 5, pl: 6 };
export type T = (tekst: string, vul?: Record<string, string | number>) => string;
export const vertaal = (l: Taal): T => (s, v) => { let r = l === "nl" ? s : (WOORDEN[s]?.[NR[l]] ?? s); if (v) for (const [k, x] of Object.entries(v)) r = r.replaceAll(`{${k}}`, String(x)); return r; };
const Ctx = createContext<{ t: T; taal: Taal; zet: (l: Taal) => Promise<void> }>({ t: vertaal("nl"), taal: "nl", zet: async () => {} });
export const useTaal = () => useContext(Ctx); export const useT = () => useContext(Ctx).t;
const toestel = (): Taal => { const c = getLocales()[0]?.languageCode ?? "nl"; return TALEN.some(([k]) => k === c) ? (c as Taal) : "nl"; };
export function TaalProvider({ children }: { children: ReactNode }) {
  const [taal, zt] = useState<Taal | null>(null);
  useEffect(() => { void gewoon.get("taal").then((l) => zt(TALEN.some(([k]) => k === l) ? (l as Taal) : toestel())); }, []);
  const w = useMemo(() => { if (taal) zetTijdTaal(taal); return { t: vertaal(taal ?? "nl"), taal: taal ?? "nl", zet: async (l: Taal) => { await gewoon.set("taal", l); const rtl = l === "ar"; zt(l); if (Platform.OS !== "web" && rtl !== I18nManager.isRTL) { I18nManager.allowRTL(rtl); I18nManager.forceRTL(rtl); setTimeout(() => void reloadAppAsync("taal"), 250); } } }; }, [taal]);
  return taal ? <Ctx.Provider value={w}>{children}</Ctx.Provider> : null;
}
