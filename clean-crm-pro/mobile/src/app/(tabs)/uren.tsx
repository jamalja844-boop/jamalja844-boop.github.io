import { useState } from "react";
import { I18nManager, View } from "react-native";
import { ChevronLeft, ChevronRight, Clock } from "lucide-react-native";
import { useApi } from "@/lib/data";
import { useT } from "@/lib/taal";
import { useKleur } from "@/lib/thema";
import { dag, dagKort, getal, isoWeek, maandag, plus, uur, ymd } from "@/lib/tijd";
import { Inhoud, Kaart, Knop, Leeg, Merk, Regel, Scherm, Tekst } from "@/ui/basis";
import { Bladtitel } from "@/onderdelen/bladtitel";
import { STATUS } from "@/onderdelen/dienst";
import { Wachtbalk } from "@/onderdelen/wachtbalk";
const L = I18nManager.isRTL ? ChevronRight : ChevronLeft, R = I18nManager.isRTL ? ChevronLeft : ChevronRight;
type U = { hours: number; contractHours: number | null; rows: { id: string; startAt: string; endAt: string | null; minutes: number; status: string; customer: { name: string } | null }[] };
export default function Uren() {
  const t = useT(), k = useKleur(), nu = maandag(ymd()), [m, sm] = useState(nu), w = isoWeek(m), q = useApi<U>("/self/hours", w, { houd: true });
  return <Scherm ververs={q.ververs} sinds={q.sinds} boven={<Bladtitel sub={t("Week {n}, vanaf {dag}", { n: w.week, dag: dag(m) })}>{t("Uren")}</Bladtitel>}><Wachtbalk /><View style={{ flexDirection: "row", gap: 8 }}><Knop icoon={L} label={t("Vorige week")} druk={() => sm(plus(m, -7))} /><Knop uit={m === nu} druk={() => sm(nu)}>{t("Deze week")}</Knop><Knop icoon={R} label={t("Volgende week")} uit={m >= nu} druk={() => sm(plus(m, 7))} /></View>
    <Inhoud q={q}>{(d) => <><Kaart style={{ gap: 4 }}><Tekst s={36} w="titel">{t("{n} uur", { n: getal(d.hours) })}</Tekst>{d.contractHours ? <><Tekst kleur={k.inkt2}>{t("Van {n} uur in uw contract", { n: getal(d.contractHours) })}</Tekst><View style={{ height: 8, borderRadius: 4, backgroundColor: k.lijn, marginTop: 8, overflow: "hidden" }}><View style={{ height: 8, borderRadius: 4, backgroundColor: k.actie, width: `${Math.min(100, (d.hours / d.contractHours) * 100)}%` }} /></View></> : null}</Kaart><Kaart style={{ paddingVertical: 4, gap: 0 }}>{d.rows.length ? d.rows.map((r, i) => <Regel key={r.id} titel={r.customer?.name ?? t("Zonder klant")} sub={`${dagKort(r.startAt)}, ${uur(r.startAt)} – ${r.endAt ? uur(r.endAt) : t("nu")}`} rechts={<View style={{ alignItems: "flex-end", gap: 3 }}><Tekst w="vet">{t("{n} uur", { n: getal(r.minutes / 60) })}</Tekst><Merk t={STATUS[r.status]?.[1] ?? "grijs"}>{t(STATUS[r.status]?.[0] ?? r.status)}</Merk></View>} laatste={i === d.rows.length - 1} />) : <Leeg icoon={Clock} titel={t("Geen uren in deze week")} />}</Kaart></>}</Inhoud></Scherm>;
}
