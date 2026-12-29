import { useState } from "react";
import { Alert, Platform, View } from "react-native";
import { CarFront, Plus, Trash2 } from "lucide-react-native";
import { useApi, useDoe } from "@/lib/data";
import { roep } from "@/lib/api";
import { useT } from "@/lib/taal";
import { dag, getal, ymd } from "@/lib/tijd";
import { stuur } from "@/lib/wachtrij";
import { Blad, Inhoud, Kaart, Knop, Leeg, Regel, Scherm, Tekst, useMelding, Veld } from "@/ui/basis";
import { Datum } from "@/ui/datum";
import { Wachtbalk } from "@/onderdelen/wachtbalk";
export default function Kilometers() {
  const t = useT(), meld = useMelding(), q = useApi<any[]>("/self/mileages"), [n, sn] = useState(false), rm = useDoe((id: string) => roep("DELETE", `/self/mileages/${id}`), { klaar: () => meld(t("De rit is verwijderd")), mis: (e) => meld(t(e.message), "fout") }), vraag = (id: string) => (Platform.OS === "web" ? rm.mutate(id) : Alert.alert(t("Rit verwijderen?"), undefined, [{ text: t("Annuleren"), style: "cancel" }, { text: t("Verwijderen"), style: "destructive", onPress: () => rm.mutate(id) }]));
  return <Scherm ververs={q.ververs} sinds={q.sinds}><Wachtbalk /><Knop soort="hoofd" icoon={Plus} druk={() => sn(true)} style={{ alignSelf: "flex-start" }}>{t("Rit toevoegen")}</Knop><Inhoud q={q} hoog={64}>{(r) => <Kaart style={{ paddingVertical: 4, gap: 0 }}>{r.length ? r.map((x, i) => <Regel key={x.id} titel={t("{van} naar {tot}", { van: x.fromPlace, tot: x.toPlace })} sub={[dag(x.date), x.purpose].filter(Boolean).join(", ")} rechts={<View style={{ flexDirection: "row", alignItems: "center" }}><Tekst w="vet">{`${getal(x.km, 1)} km`}</Tekst>{Date.now() - +new Date(x.createdAt) < 7 * 864e5 ? <Knop soort="stil" icoon={Trash2} label={t("Verwijderen")} druk={() => vraag(x.id)} /> : null}</View>} laatste={i === r.length - 1} />) : <Leeg icoon={CarFront} titel={t("Nog geen ritten")} />}</Kaart>}</Inhoud>{n ? <Nieuw dicht={() => sn(false)} /> : null}</Scherm>;
}
function Nieuw({ dicht }: { dicht: () => void }) {
  const t = useT(), meld = useMelding(), [d, sd] = useState(ymd()), [a, sa] = useState(""), [b, sb] = useState(""), [km, sk] = useState(""), [p, sp] = useState("");
  const go = useDoe(async () => { const n = Number(km.replace(",", ".")); if (!a.trim()) throw new Error("Vul in waar u vertrok"); if (!b.trim()) throw new Error("Vul de bestemming in"); if (!(n > 0)) throw new Error("Vul het aantal kilometers in"); return stuur("rit", "/self/mileages", { date: d, fromPlace: a.trim(), toPlace: b.trim(), km: n, purpose: p.trim() || null }, `${a.trim()} – ${b.trim()}`); }, { klaar: (r) => { meld(t(r ? "De rit is opgeslagen" : "De rit wordt verstuurd zodra er internet is")); dicht(); }, mis: (e) => meld(t(e.message), "fout") });
  return <Blad open dicht={dicht} titel={t("Rit toevoegen")} voet={<Knop soort="hoofd" groot bezig={go.isPending} druk={() => go.mutate()}>{t("Opslaan")}</Knop>}><Datum label={t("Datum")} waarde={d} zet={sd} /><Veld label={t("Van")} value={a} onChangeText={sa} returnKeyType="next" /><Veld label={t("Naar")} value={b} onChangeText={sb} returnKeyType="next" /><Veld label={t("Kilometers")} value={km} onChangeText={sk} keyboardType="decimal-pad" inputMode="decimal" /><Veld label={t("Doel van de rit")} value={p} onChangeText={sp} /></Blad>;
}
