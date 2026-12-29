import { useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { CalendarCheck, LogIn, LogOut, ScanLine } from "lucide-react-native";
import { useT } from "@/lib/taal";
import { dagLang, duur, getal, uur } from "@/lib/tijd";
import { useKleur } from "@/lib/thema";
import { useApi, useDoe } from "@/lib/data";
import { planHerinneringen } from "@/lib/melden";
import { Blad, Inhoud, Kaart, Keuze, Knop, Kop, Leeg, Merk, Scherm, Tekst, useMelding, Veld } from "@/ui/basis";
import { Dagband } from "./band";
import { DienstKaart } from "./dienst";
import { klokIn, klokUit, useVandaag, type Vandaag } from "./klok";
import { groet, Voorkant } from "./kop";
import { Wachtbalk } from "./wachtbalk";
export function useNu(ms = 15000) { const [n, s] = useState(Date.now()); useEffect(() => { const x = setInterval(() => s(Date.now()), ms); return () => clearInterval(x); }, [ms]); return n; }
/** Het beginscherm van een medewerker: hoe laat, waar, en één grote knop om te klokken. */
export function Ploeg({ kaal }: { kaal?: boolean }) {
  const q = useVandaag(), t = useT(), k = useKleur(), nu = useNu(), meld = useMelding(), [uit, su] = useState(false), rooster = useApi<Vandaag>("/self/today", { days: 14 });
  useEffect(() => { if (rooster.data) void planHerinneringen(rooster.data.shifts.map((s) => ({ startAt: s.startAt, naam: s.customer?.name ?? s.title, adres: s.address })), (d) => t("Om {tijd} begint uw dienst bij {klant}", { tijd: uur(d.startAt), klant: d.naam })).catch(() => {}); }, [rooster.data, t]);
  const erin = useDoe(async (d: { id: string; naam: string }) => klokIn({ eventId: d.id }, d.naam), { klaar: (r) => meld(t(r ? "U bent ingeklokt. Werk ze." : "U bent ingeklokt. We sturen het door zodra er internet is.")), mis: (e) => meld(t(e.message), "fout") });
  const o = q.open, min = o ? Math.max(0, Math.floor((nu - +new Date(o.startAt)) / 60000)) : 0, s = q.data?.shifts ?? [];
  return <Scherm ververs={q.ververs} sinds={q.sinds} boven={kaal ? <View style={{ padding: 16, paddingBottom: 0 }}><Kaart style={{ backgroundColor: k.navy, borderColor: k.navy }}>{blok()}</Kaart></View> : <Voorkant titel={`${t(groet())}${q.data?.name ? `, ${q.data.name}` : ""}`} sub={dagLang(nu)}>{s.length ? <Dagband nu={nu} blokken={s.map((d) => ({ van: d.startAt, tot: d.endAt, klaar: d.status === "UITGEVOERD" }))} /> : null}{blok()}</Voorkant>}>
    <Wachtbalk /><Inhoud q={q} hoog={150}>{(d) => d.shifts.length ? <><Kop>{t(d.shifts.length === 1 ? "Uw dienst vandaag" : "Uw diensten vandaag")}</Kop>{d.shifts.map((x) => <DienstKaart key={x.id + x.occ} d={x} doen knop={o || x.status !== "GEPLAND" ? null : x.clock ? <Knop soort="hoofd" groot icoon={LogIn} bezig={erin.isPending && erin.variables?.id === x.id} uit={erin.isPending} druk={() => erin.mutate({ id: x.id, naam: x.customer?.name ?? x.title })}>{t("Inklokken")}</Knop> : <Tekst s={15} kleur={k.inkt2}>{+new Date(x.endAt) < nu ? t("Inkloktijd voorbij") : t("Inklokken kan vanaf {tijd}", { tijd: uur(+new Date(x.startAt) - 6 * 36e5) })}</Tekst>} />)}</> : <Kaart><Leeg icoon={CalendarCheck} titel={t("Vandaag geen diensten")} knop={<Knop druk={() => router.navigate("/rooster")}>{t("Bekijk uw rooster")}</Knop>} /></Kaart>}</Inhoud>
    {uit ? <Uitklokken naam={o?.naam ?? ""} dicht={() => su(false)} /> : null}</Scherm>;
  function blok() { return o ? <View style={{ gap: 12 }}><View><Tekst kleur={k.navyInkt}>{o.naam ? t("Ingeklokt sinds {tijd} bij {klant}", { tijd: uur(o.startAt), klant: o.naam }) : t("Ingeklokt sinds {tijd}", { tijd: uur(o.startAt) })}</Tekst><Tekst s={46} w="titel" kleur="#fff" accessibilityLabel={t("{u} uur en {m} minuten", { u: Math.floor(min / 60), m: min % 60 })} style={{ fontVariant: ["tabular-nums"] }}>{duur(min)}</Tekst>{o.wacht ? <Merk t="oranje">{t("Wordt verstuurd zodra er internet is")}</Merk> : null}</View><Knop soort="licht" groot icoon={LogOut} druk={() => su(true)}>{t("Uitklokken")}</Knop></View> : <Knop soort="licht" groot icoon={ScanLine} druk={() => router.navigate("/inklokken")}>{t("Scan de code op locatie")}</Knop>; }
}
export function Uitklokken({ dicht, naam }: { dicht: () => void; naam: string }) {
  const t = useT(), meld = useMelding(), [p, sp] = useState("0"), [n, sn] = useState("");
  const go = useDoe(() => klokUit({ breakMinutes: Number(p), note: n || null }, naam), { klaar: (r) => { meld(r ? t("Uitgeklokt. {uren} uur is ingediend.", { uren: getal(r.minutes / 60) }) : t("U bent uitgeklokt. We sturen het door zodra er internet is.")); dicht(); }, mis: (e) => { meld(t(e.message), "fout"); } });
  return <Blad open dicht={dicht} titel={t("Uitklokken")} voet={<Knop soort="hoofd" groot icoon={LogOut} bezig={go.isPending} druk={() => go.mutate()}>{t("Nu uitklokken")}</Knop>}><Keuze label={t("Pauze")} waarde={p} zet={sp} opties={[["0", t("Geen")], ["15", "15 min"], ["30", "30 min"], ["45", "45 min"], ["60", "60 min"]] as const} /><Veld label={t("Opmerking voor de planning")} multiline value={n} onChangeText={sn} /></Blad>;
}
