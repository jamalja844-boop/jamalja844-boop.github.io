import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Directory, File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { Camera, Check, ClipboardCheck, KeyRound, MapPin, Navigation, Users } from "lucide-react-native";
import { useKleur } from "@/lib/thema";
import { useT } from "@/lib/taal";
import { uur } from "@/lib/tijd";
import { stuur } from "@/lib/wachtrij";
import { useDoe } from "@/lib/data";
import { route } from "@/lib/openen";
import { Bericht, Blad, Kaart, Knop, Merk, Tekst, useMelding, Veld } from "@/ui/basis";
import type { Dienst } from "./klok";
export const STATUS: Record<string, [string, "blauw" | "groen" | "oranje" | "rood" | "grijs"]> = { AANGEVRAAGD: ["Aangevraagd", "oranje"], GEPLAND: ["Gepland", "blauw"], UITGEVOERD: ["Uitgevoerd", "groen"], GEANNULEERD: ["Geannuleerd", "rood"], OPEN: ["Loopt", "blauw"], INGEDIEND: ["Ingediend", "oranje"], GOEDGEKEURD: ["Goedgekeurd", "groen"], AFGEKEURD: ["Afgekeurd", "rood"], HERSTELD: ["Hersteld", "grijs"] };
export function DienstKaart({ d, knop, doen }: { d: Dienst; knop?: React.ReactNode; doen?: boolean }) {
  const k = useKleur(), t = useT(), meld = useMelding(), [toon, st] = useState(false), [lijst, sl] = useState<Dienst["programs"][number] | null>(null), s = STATUS[d.status];
  const foto = useDoe(async () => { const p = await ImagePicker.requestCameraPermissionsAsync(); if (!p.granted) throw new Error("Geef de app toegang tot de camera in de instellingen van uw telefoon"); const r = await ImagePicker.launchCameraAsync({ quality: 0.7, exif: false }); if (r.canceled) return "niets"; const map = new Directory(Paths.document, "fotos"); map.create({ idempotent: true, intermediates: true }); const naam = `foto-${randomUUID().slice(0, 8)}.jpg`, f = new File(map, naam); await new File(r.assets[0].uri).copy(f); const uit = await stuur("foto", "/self/photos", { customerId: d.customer!.id }, d.customer!.name, { foto: { uri: f.uri, naam, type: "image/jpeg" } }); if (uit) try { f.delete(); } catch { /* al weg */ } return uit ? "klaar" : "later"; }, { klaar: (r) => { if (r !== "niets") meld(t(r === "klaar" ? "De foto is toegevoegd" : "De foto wordt verstuurd zodra er internet is")); }, mis: (e) => meld(t(e.message), "fout") });
  const info = ([["Instructies", d.location?.instructions], ["Klant", d.instructions], ["Toelichting", d.description]] as const).filter(([, v]) => v);
  return <Kaart><View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}><View style={{ flex: 1 }}><Tekst s={20} w="titel">{t("{van} tot {tot}", { van: uur(d.startAt), tot: uur(d.endAt) })}</Tekst><Tekst s={17} w="half">{d.customer?.name ?? d.title}</Tekst></View>{s && !(doen && d.status === "GEPLAND") ? <Merk t={s[1]}>{t(s[0])}</Merk> : null}</View>
    {d.address ? <View style={{ flexDirection: "row", gap: 8 }}><MapPin size={18} color={k.inkt2} style={{ marginTop: 3 }} /><Tekst kleur={k.inkt2} style={{ flex: 1 }}>{d.address}</Tekst></View> : null}
    {d.colleagues.length > 1 ? <View style={{ flexDirection: "row", gap: 8 }}><Users size={18} color={k.inkt2} style={{ marginTop: 3 }} /><Tekst kleur={k.inkt2} style={{ flex: 1 }}>{d.colleagues.join(", ")}</Tekst></View> : null}
    {info.map(([n, v]) => <Tekst key={n}><Tekst w="vet">{t(n)}: </Tekst>{v}</Tekst>)}
    {d.location?.accessInfo ? toon ? <Bericht icoon={KeyRound}>{d.location.accessInfo}</Bericht> : <Knop soort="stil" icoon={KeyRound} druk={() => st(true)} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}>{t("Toegang tonen")}</Knop> : null}
    {knop}<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{d.address ? <Knop icoon={Navigation} druk={() => route(d.address!)}>{t("Route")}</Knop> : null}{doen ? d.programs.map((p) => <Knop key={p.id} icoon={ClipboardCheck} druk={() => sl(p)}>{d.programs.length > 1 ? p.name : t("Checklist")}</Knop>) : null}{doen && d.customer && Platform.OS !== "web" ? <Knop icoon={Camera} bezig={foto.isPending} druk={() => foto.mutate()}>{t("Foto")}</Knop> : null}</View>
    {lijst ? <Checklist p={lijst} naam={d.customer?.name ?? ""} dicht={() => sl(null)} /> : null}</Kaart>;
}
function Checklist({ p, naam, dicht }: { p: Dienst["programs"][number]; naam: string; dicht: () => void }) {
  const k = useKleur(), t = useT(), meld = useMelding(), [aan, sa] = useState<Set<number>>(new Set()), [n, sn] = useState("");
  const go = useDoe(() => stuur("checklist", "/self/checklists", { workProgramId: p.id, items: p.items.map((x, i) => ({ ruimte: x.ruimte, werk: x.werk, klaar: aan.has(i) })), note: n || null }, `${naam}, ${p.name}`), { klaar: (r) => { meld(t(r ? "De checklist is ingeleverd" : "De checklist wordt verstuurd zodra er internet is")); dicht(); }, mis: (e) => meld(t(e.message), "fout") });
  return <Blad open dicht={dicht} titel={p.name} voet={<Knop soort="hoofd" groot bezig={go.isPending} druk={() => go.mutate()}>{t("Inleveren")}</Knop>}><Tekst kleur={k.inkt2}>{t("{n} van {totaal} gedaan", { n: aan.size, totaal: p.items.length })}</Tekst><View style={{ gap: 8 }}>{p.items.map((x, i) => { const v = aan.has(i); return <Pressable key={i} accessibilityRole="checkbox" accessibilityState={{ checked: v }} aria-checked={v} onPress={() => { const s = new Set(aan); if (v) s.delete(i); else s.add(i); sa(s); }} style={{ flexDirection: "row", gap: 13, borderRadius: 14, borderWidth: 1, padding: 13, borderColor: v ? k.goed : k.lijn, backgroundColor: v ? k.goedZacht : k.vlak }}><View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: v ? 0 : 2, borderColor: k.lijn2, backgroundColor: v ? k.goed : "transparent", alignItems: "center", justifyContent: "center" }}>{v ? <Check size={18} color={k.vlak} strokeWidth={3} /> : null}</View><View style={{ flex: 1 }}><Tekst w="vet">{x.ruimte}</Tekst><Tekst s={15} kleur={k.inkt2}>{[x.werk, x.frequentie].filter(Boolean).join(", ")}</Tekst></View></Pressable>; })}</View><Veld label={t("Opmerking")} multiline value={n} onChangeText={sn} /></Blad>;
}
