import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { AlertTriangle, BriefcaseBusiness, CalendarDays, CheckSquare, FileText, Phone, Receipt, Search, ShieldAlert, TrendingUp, UserPlus } from "lucide-react-native";
import { useT } from "@/lib/taal";
import { dagLang, euro, getal, uur } from "@/lib/tijd";
import { useKleur } from "@/lib/thema";
import { useIk, useSessie } from "@/lib/sessie";
import { useApi } from "@/lib/data";
import { bel, naar } from "@/lib/openen";
import { useZelfWerk } from "@/lib/rol";
import { Bericht, Inhoud, Kaart, Knop, Kop, Leeg, Merk, Regel, Scherm, Tekst } from "@/ui/basis";
import { groet, Voorkant } from "./kop";
import { Ploeg } from "./ploeg";
import { Wachtbalk } from "./wachtbalk";
/** Het beginscherm voor kantoor: wat vandaag aandacht nodig heeft. */
export function Kantoor() {
  const { mag } = useSessie(), ik = useIk(), t = useT(), k = useKleur(), zelf = useZelfWerk(), q = useApi<any>(mag("dashboard.read") ? "/dashboard" : null, {}, { elke: 120000 }), d = q.data;
  if (!mag("dashboard.read")) return zelf ? <Ploeg /> : <Scherm boven={<Voorkant titel={`${t(groet())}, ${ik.user.name.split(" ")[0]}`} sub={dagLang(Date.now())} />}><Aandacht /><Kaart><Regel icoon={BriefcaseBusiness} titel={t("CRM openen")} druk={() => naar("/")} laatste /></Kaart></Scherm>;
  const cijfers = d ? ([d.quotes && [t("Openstaande offertes"), euro(d.quotes.openValue, 0), t("Offertes: {n}", { n: d.quotes.open }), "/offertes"], d.revenue && [t("Omzet deze maand"), euro(d.revenue.month ?? 0, 0), t("{bedrag} per maand vast", { bedrag: euro(d.mrr ?? 0, 0) }), "/rapportages"], d.pipeline && [t("Verwachte verkoop"), euro(d.pipeline.expected, 0), t("Kansen: {n}", { n: d.pipeline.count }), "/pipeline"], d.hours && [t("Uren goed te keuren"), getal(d.hours.pending), t("Nu aan het werk: {n}", { n: d.hours.working }), "/personeel?tab=uren"]].filter(Boolean) as string[][]) : [];
  const let_op = d ? ([d.invoicesOverdue?.count && [Receipt, t("Facturen te laat betaald"), euro(d.invoicesOverdue.amount), "/facturen", d.invoicesOverdue.count], d.tasks?.overdue && [CheckSquare, t("Taken te laat"), null, "/taken", d.tasks.overdue], d.complaints && [AlertTriangle, t("Open klachten"), null, "/kwaliteit", d.complaints], d.leadsNew?.count && [UserPlus, t("Nieuwe aanvragen deze maand"), null, "/pipeline", d.leadsNew.count]].filter(Boolean) as [typeof Receipt, string, string | null, string, number][]) : [];
  return <Scherm ververs={q.ververs} sinds={q.sinds} boven={<Voorkant titel={`${t(groet())}, ${ik.user.name.split(" ")[0]}`} sub={dagLang(Date.now())}><Pressable accessibilityRole="search" accessibilityLabel={t("Zoek klant, offerte of factuur")} onPress={() => router.navigate("/klanten")} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, borderRadius: 13, backgroundColor: "rgba(255,255,255,.12)", paddingHorizontal: 15 }}><Search size={19} color="#c4d6e4" /><Tekst kleur="#c4d6e4">{t("Zoek klant, offerte of factuur")}</Tekst></Pressable></Voorkant>}>
    <Wachtbalk /><Aandacht />{zelf ? <Knop icoon={BriefcaseBusiness} druk={() => router.navigate("/mijnwerk")}>{t("Mijn diensten en klokken")}</Knop> : null}
    <Inhoud q={q} hoog={90} n={4}>{() => <><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{cijfers.map(([n, w, s, l]) => <Kaart key={n} druk={() => naar(l)} label={`${n}: ${w}. ${s}`} style={{ flexGrow: 1, flexBasis: "44%", gap: 2, padding: 14 }}><Tekst s={14.5} kleur={k.inkt2}>{n}</Tekst><Tekst s={25} w="titel" numberOfLines={1} adjustsFontSizeToFit>{w}</Tekst><Tekst s={14} kleur={k.inkt2}>{s}</Tekst></Kaart>)}</View>
      {let_op.length ? <><Kop>{t("Vraagt aandacht")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}>{let_op.map(([I, n, s, l, a], i) => <Regel key={n} icoon={I} titel={n} sub={s ?? undefined} rechts={<Merk t={l === "/pipeline" ? "blauw" : "rood"}>{a}</Merk>} druk={() => naar(l)} laatste={i === let_op.length - 1} />)}</Kaart></> : null}
      <Kop rechts={<Knop soort="stil" druk={() => router.navigate("/rooster")}>{t("Agenda")}</Knop>}>{t("Vandaag")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}>{d.agenda?.today?.length ? d.agenda.today.slice(0, 6).map((e: any, i: number, a: any[]) => <Regel key={e.id + e.startAt} icoon={CalendarDays} titel={e.title} sub={`${t("{van} tot {tot}", { van: uur(e.startAt), tot: uur(e.endAt) })}${e.sub ? `, ${e.sub}` : ""}`} druk={() => naar("/agenda")} laatste={i === a.length - 1} />) : <Leeg icoon={CalendarDays} titel={t("Niets in de agenda")} />}</Kaart>
      {d.followUp?.length ? <><Kop>{t("Nu opvolgen")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}>{d.followUp.slice(0, 5).map((f: any, i: number, a: any[]) => <Regel key={f.dealId} icoon={TrendingUp} titel={f.name} sub={f.owner ?? undefined} druk={() => naar(`/klanten/${f.customerId}`)} rechts={f.phone ? <Knop soort="stil" icoon={Phone} label={t("Bel {naam}", { naam: f.name })} druk={() => bel(f.phone)} /> : undefined} laatste={i === Math.min(5, a.length) - 1} />)}</Kaart></> : null}
      {d.recentWins?.length ? <><Kop>{t("Onlangs akkoord")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}>{d.recentWins.slice(0, 3).map((w: any, i: number, a: any[]) => <Regel key={w.id} icoon={FileText} titel={w.customer} sub={`${w.number}, ${w.oneOff ? t("eenmalig") : t("{bedrag} per maand", { bedrag: euro(w.monthly) })}`} druk={() => naar(`/offertes/${w.id}`)} laatste={i === Math.min(3, a.length) - 1} />)}</Kaart></> : null}</>}</Inhoud></Scherm>;
}
/** Zaken die eerst geregeld moeten worden voor een veilig account. */
export function Aandacht() { const ik = useIk(), t = useT(); if (!ik.user.mustChangePw && !ik.require2fa) return null; return <Bericht t="oranje" icoon={ShieldAlert} knop={<Knop druk={() => naar("/account")}>{t("Nu instellen")}</Knop>}>{ik.user.mustChangePw ? t("Kies eerst een eigen wachtwoord.") : t("Stel tweestapsverificatie in. Dat is verplicht voor uw account.")}</Bericht>; }
