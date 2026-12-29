import { View } from "react-native";
import { router } from "expo-router";
import { AlertTriangle, CalendarDays, CalendarPlus, FileSignature, FileText, MessageSquare, Phone, Receipt } from "lucide-react-native";
import { useT } from "@/lib/taal";
import { dagKort, euro, uur } from "@/lib/tijd";
import { useIk } from "@/lib/sessie";
import { useApi } from "@/lib/data";
import { bel, naar } from "@/lib/openen";
import { Inhoud, Kaart, Knop, Kop, Leeg, Merk, Regel, Scherm } from "@/ui/basis";
import { STATUS } from "./dienst";
import { groet, Voorkant } from "./kop";
import { Aandacht } from "./kantoor";
/** Het beginscherm voor een klant: wat er gepland staat en wat er nog open staat. */
export function Klant() {
  const ik = useIk(), t = useT(), q = useApi<any>("/portal/home", {}, { elke: 120000 });
  return <Scherm ververs={q.ververs} sinds={q.sinds} boven={<Voorkant titel={t(groet())} sub={q.data?.name ?? ik.user.name}><View style={{ flexDirection: "row", gap: 10 }}><Knop soort="licht" icoon={CalendarPlus} style={{ flex: 1 }} druk={() => router.navigate({ pathname: "/rooster", params: { nieuw: "1" } })}>{t("Extra beurt")}</Knop><Knop soort="licht" icoon={MessageSquare} style={{ flex: 1 }} druk={() => router.navigate("/berichten")}>{t("Bericht")}</Knop></View></Voorkant>}><Aandacht />
    <Inhoud q={q}>{(d) => { const doen = [d.quotesOpen && [FileText, t("Offertes wachten op uw akkoord"), "/portaal/offertes", d.quotesOpen], d.contractsOpen && [FileSignature, t("Contracten om te tekenen"), "/portaal/contracten", d.contractsOpen], d.invoicesOpen?.count && [Receipt, t("Openstaande facturen"), "/portaal/facturen", euro(d.invoicesOpen.amount)], d.unread && [MessageSquare, t("Nieuwe berichten"), "/portaal/berichten", d.unread], d.complaintsOpen && [AlertTriangle, t("Klachten in behandeling"), "/portaal/klachten", d.complaintsOpen]].filter(Boolean) as [typeof FileText, string, string, string | number][];
      return <>{doen.length ? <><Kop>{t("Voor u")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}>{doen.map(([I, n, l, a], i) => <Regel key={l} icoon={I} titel={n} rechts={<Merk t="oranje">{a}</Merk>} druk={() => naar(l)} laatste={i === doen.length - 1} />)}</Kaart></> : null}
        <Kop>{t("Volgende schoonmaakbeurten")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}>{d.next?.length ? d.next.map((e: any, i: number) => <Regel key={e.id + e.occ} icoon={CalendarDays} titel={dagKort(e.startAt)} sub={`${t("{van} tot {tot}", { van: uur(e.startAt), tot: uur(e.endAt) })}${e.location ? `, ${e.location}` : ""}${e.team?.length ? `, ${e.team.join(", ")}` : ""}`} rechts={e.status === "GEPLAND" ? undefined : <Merk t={STATUS[e.status]?.[1] ?? "grijs"}>{t(STATUS[e.status]?.[0] ?? e.status)}</Merk>} laatste={i === d.next.length - 1} />) : <Leeg icoon={CalendarDays} titel={t("Er staat nog niets gepland")} />}</Kaart>
        <Kop>{t("Uw contactpersoon")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}><Regel icoon={Phone} titel={d.contact?.name ?? ik.company.name} sub={d.contact?.phone ?? ik.company.phone} druk={() => bel(d.contact?.phone ?? ik.company.phone)} laatste /></Kaart></>; }}</Inhoud></Scherm>;
}
