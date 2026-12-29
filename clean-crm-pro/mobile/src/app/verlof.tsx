import { useState } from "react";
import { View } from "react-native";
import { CalendarOff, Plus, Thermometer, Trash2 } from "lucide-react-native";
import { useApi, useDoe } from "@/lib/data";
import { roep } from "@/lib/api";
import { useT } from "@/lib/taal";
import { dag, ymd } from "@/lib/tijd";
import { stuur } from "@/lib/wachtrij";
import { Blad, Inhoud, Kaart, Keuze, Knop, Leeg, Merk, Regel, Scherm, useMelding, Veld } from "@/ui/basis";
import { Datum } from "@/ui/datum";
import { STATUS } from "@/onderdelen/dienst";
import { Wachtbalk } from "@/onderdelen/wachtbalk";
const SOORT: Record<string, string> = { VAKANTIE: "Vakantie", ZIEK: "Ziek", BIJZONDER: "Bijzonder verlof", ONBETAALD: "Onbetaald verlof" };
export default function Verlof() {
  const t = useT(), meld = useMelding(), q = useApi<any[]>("/self/leaves"), [n, sn] = useState<"VAKANTIE" | "ZIEK" | null>(null), rm = useDoe((id: string) => roep("DELETE", `/self/leaves/${id}`), { klaar: () => meld(t("De aanvraag is ingetrokken")), mis: (e) => meld(t(e.message), "fout") });
  return <Scherm ververs={q.ververs} sinds={q.sinds}><Wachtbalk /><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}><Knop soort="hoofd" icoon={Plus} druk={() => sn("VAKANTIE")}>{t("Verlof aanvragen")}</Knop><Knop icoon={Thermometer} druk={() => sn("ZIEK")}>{t("Ziek melden")}</Knop></View><Inhoud q={q} hoog={64}>{(r) => <Kaart style={{ paddingVertical: 4, gap: 0 }}>{r.length ? r.map((x, i) => <Regel key={x.id} titel={t(SOORT[x.type] ?? x.type)} sub={[x.endDate ? t("{van} tot en met {tot}", { van: dag(x.startDate), tot: dag(x.endDate) }) : t("Vanaf {dag}", { dag: dag(x.startDate) }), x.replacement && t("vervanger: {naam}", { naam: x.replacement.firstName })].filter(Boolean).join(", ")} rechts={<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Merk t={STATUS[x.status]?.[1] ?? "grijs"}>{t(STATUS[x.status]?.[0] ?? x.status)}</Merk>{x.status === "AANGEVRAAGD" ? <Knop soort="stil" icoon={Trash2} label={t("Intrekken")} druk={() => rm.mutate(x.id)} /> : null}</View>} laatste={i === r.length - 1} />) : <Leeg icoon={CalendarOff} titel={t("Nog geen verlof aangevraagd")} />}</Kaart>}</Inhoud>{n ? <Nieuw soort={n} dicht={() => sn(null)} /> : null}</Scherm>;
}
function Nieuw({ soort, dicht }: { soort: "VAKANTIE" | "ZIEK"; dicht: () => void }) {
  const t = useT(), meld = useMelding(), ziek = soort === "ZIEK", [s, ss] = useState<string>(soort), [a, sa] = useState(ymd()), [b, sb] = useState(""), [n, sn] = useState("");
  const go = useDoe(async () => { if (!ziek && !b) throw new Error("Vul een einddatum in"); if (b && b < a) throw new Error("De einddatum ligt voor de begindatum"); return stuur("verlof", "/self/leaves", { type: s, startDate: a, endDate: b, note: n || null }, t(SOORT[s])); }, { klaar: (r) => { meld(r ? t(ziek ? "Uw ziekmelding is doorgegeven. Beterschap." : "Uw aanvraag is verstuurd") : t(ziek ? "Uw ziekmelding wordt verstuurd zodra er internet is. Bel ook even met kantoor." : "Uw aanvraag wordt verstuurd zodra er internet is")); dicht(); }, mis: (e) => meld(t(e.message), "fout") });
  return <Blad open dicht={dicht} titel={t(ziek ? "Ziek melden" : "Verlof aanvragen")} voet={<Knop soort="hoofd" groot bezig={go.isPending} druk={() => go.mutate()}>{t(ziek ? "Ziek melden" : "Aanvragen")}</Knop>}>{ziek ? null : <Keuze label={t("Soort")} waarde={s} zet={ss} opties={["VAKANTIE", "BIJZONDER", "ONBETAALD"].map((x) => [x, t(SOORT[x])] as const)} />}<Datum label={t("Van")} waarde={a} zet={sa} /><Datum label={t("Tot en met")} waarde={b} zet={sb} vanaf={a} leeg={ziek ? t("Weet ik nog niet") : undefined} /><Veld label={t("Toelichting")} multiline value={n} onChangeText={sn} uitleg={ziek ? t("U hoeft niet te vertellen wat u heeft.") : undefined} /></Blad>;
}
