import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import * as SystemUI from "expo-system-ui";
import { gewoon } from "./kluis";
/** Dezelfde kleuren als het CRM op de computer. */
const licht = { bg: "#edf2f6", vlak: "#ffffff", diep: "#f5f8fa", lijn: "#dbe4eb", lijn2: "#b9c8d4", inkt: "#10283a", inkt2: "#4a6173", inkt3: "#647a8b", actie: "#1668b8", actieInkt: "#ffffff", actieZacht: "#e4effa", actieTekst: "#0f5da8", navy: "#0b3352", navy2: "#1b4a6e", navyInkt: "#c4d6e4", goed: "#0b7a4b", goedZacht: "#e0f4ea", let: "#8f5a00", letZacht: "#fdf0d5", fout: "#b3261e", foutZacht: "#fce8e6", grijs: "#4a6173", grijsZacht: "#e6edf2" };
const donker: typeof licht = { bg: "#091724", vlak: "#0f2233", diep: "#0c1c2b", lijn: "#1f3a50", lijn2: "#35566f", inkt: "#e8f0f6", inkt2: "#a9bfcf", inkt3: "#8aa3b5", actie: "#2f84d6", actieInkt: "#ffffff", actieZacht: "#14385a", actieTekst: "#82bdf4", navy: "#0d2a42", navy2: "#1f4766", navyInkt: "#a9c0d1", goed: "#5ed3a0", goedZacht: "#0f3a2b", let: "#f0bd61", letZacht: "#3b2c0d", fout: "#ff9b93", foutZacht: "#45201e", grijs: "#a9bfcf", grijsZacht: "#1a3348" };
export type Kleur = typeof licht; export type ThemaKeuze = "auto" | "licht" | "donker";
export const letter = { gewoon: "InstrumentSans_400Regular", half: "InstrumentSans_500Medium", vet: "InstrumentSans_600SemiBold", titel: "BricolageGrotesque_600SemiBold" };
const Ctx = createContext<{ k: Kleur; nacht: boolean; keuze: ThemaKeuze; zet: (t: ThemaKeuze) => void }>({ k: licht, nacht: false, keuze: "auto", zet: () => {} });
export const useThema = () => useContext(Ctx); export const useKleur = () => useContext(Ctx).k;
export function ThemaProvider({ children }: { children: ReactNode }) {
  const s = useColorScheme(), [keuze, zk] = useState<ThemaKeuze>("auto"); useEffect(() => { void gewoon.get("thema").then((x) => { if (x === "licht" || x === "donker") zk(x); }); }, []);
  const nacht = keuze === "auto" ? s === "dark" : keuze === "donker", k = nacht ? donker : licht; useEffect(() => { void SystemUI.setBackgroundColorAsync(k.bg); }, [k]);
  return <Ctx.Provider value={{ k, nacht, keuze, zet: (t) => { zk(t); void gewoon.set("thema", t); } }}>{children}</Ctx.Provider>;
}
