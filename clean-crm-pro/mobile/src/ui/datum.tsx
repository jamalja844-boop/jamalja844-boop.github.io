import { useState } from "react";
import { Platform, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Calendar } from "lucide-react-native";
import { dagLang, ymd } from "@/lib/tijd";
import { useTaal } from "@/lib/taal";
import { useThema } from "@/lib/thema";
import { Knop, Tekst } from "./basis";
/** Een datum kiezen met de kalender van de telefoon. */
export function Datum({ label, waarde, zet, vanaf, leeg, uitleg }: { label: string; waarde: string; zet: (s: string) => void; vanaf?: string; leeg?: string; uitleg?: string }) {
  const [open, so] = useState(false), { k, nacht } = useThema(), { taal, t } = useTaal(), d = new Date(`${waarde || vanaf || ymd()}T12:00:00`);
  return <View style={{ gap: 6 }}><Tekst w="half">{label}</Tekst><Knop icoon={Calendar} druk={() => so(!open)} style={{ justifyContent: "flex-start", backgroundColor: k.vlak }}>{waarde ? dagLang(waarde) : (leeg ?? t("Kies een datum"))}</Knop>{uitleg ? <Tekst s={14.5} kleur={k.inkt2}>{uitleg}</Tekst> : null}
    {open ? <DateTimePicker value={d} mode="date" display={Platform.OS === "ios" ? "inline" : "default"} minimumDate={vanaf ? new Date(`${vanaf}T00:00:00`) : undefined} themeVariant={nacht ? "dark" : "light"} accentColor={k.actie} locale={taal} onChange={(e, x) => { if (Platform.OS !== "ios") so(false); if (e.type === "set" && x) zet(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`); }} /> : null}</View>;
}
