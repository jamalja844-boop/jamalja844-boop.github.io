import { Alert, Platform, View } from "react-native";
import { router } from "expo-router";
import { AlertTriangle, BarChart3, Bot, BriefcaseBusiness, CalendarOff, CarFront, CheckSquare, ClipboardCheck, CloudUpload, FileSignature, FileText, KanbanSquare, KeyRound, LogOut, Mail, Megaphone, MessageSquare, Phone, Receipt, Settings, SlidersHorizontal, User, Users, Wallet, type LucideIcon } from "lucide-react-native";
import { bel, naar } from "@/lib/openen";
import { useRol, useZelfWerk } from "@/lib/rol";
import { useSessie } from "@/lib/sessie";
import { useT } from "@/lib/taal";
import { useKleur } from "@/lib/thema";
import { useWachtrij } from "@/lib/wachtrij";
import { Kaart, Kop, Merk, Regel, Scherm, Tekst } from "@/ui/basis";
import { Bladtitel } from "@/onderdelen/bladtitel";
type I = [LucideIcon, string, string, string?];
export default function Meer() {
  const { ik, mag, uit } = useSessie(), t = useT(), k = useKleur(), rol = useRol(), zelf = useZelfWerk(), r = useWachtrij(); const ga = (l: string) => (l.startsWith("app:") ? router.navigate(l.slice(4) as "/verlof") : naar(l)); if (!ik) return null;
  const groepen: [string, I[]][] = rol === "klant" ? [["Mijn schoonmaak", [[MessageSquare, "Berichten", "app:/berichten"], [AlertTriangle, "Klacht melden", "/portaal/klachten"], [ClipboardCheck, "Kwaliteit", "/portaal/kwaliteit"], [User, "Mijn gegevens", "/portaal/gegevens"]]]] : [
    ...(zelf ? [["Mijn werk", [...(rol === "kantoor" ? ([[BriefcaseBusiness, "Mijn diensten en klokken", "app:/mijnwerk"]] as I[]) : []), [CalendarOff, "Verlof", "app:/verlof"], [CarFront, "Kilometers", "app:/kilometers"], [KeyRound, "Sleutels", "app:/sleutels"]]] as [string, I[]]] : []),
    ["Verkoop", [[KanbanSquare, "Pipeline", "/pipeline", "deals.read"], [FileText, "Offertes", "/offertes", "quotes.read"], [Mail, "E-mail", "/mail", "mail.read"], [Megaphone, "Marketing", "/marketing", "ads.read"], [Bot, "CLEAN AI", "/ai", "ai.use"]]], ["Uitvoering", [[CheckSquare, "Taken", "app:/taken", "tasks.read"], [Users, "Personeel en uren", "/personeel", "time.read"], [ClipboardCheck, "Kwaliteit en klachten", "/kwaliteit", "quality.read"], [KeyRound, "Sleutelbeheer", "/sleutels", "keys.read"]]], ["Financiën", [[Receipt, "Facturen", "/facturen", "invoices.read"], [FileSignature, "Contracten", "/contracten", "contracts.read"], [Wallet, "Kosten", "/kosten", "expenses.read"], [BarChart3, "Rapportages", "/rapportages", "reports.finance"]]], ["Beheer", [[SlidersHorizontal, "Instellingen van het CRM", "/instellingen", "settings.read"]]]];
  const stop = () => { const m = r.length ? t("Op deze telefoon staat nog werk dat niet is verstuurd ({n}). Het wordt pas verstuurd als u hier weer inlogt.", { n: r.length }) : t("U heeft daarna uw wachtwoord weer nodig."); if (Platform.OS === "web") return void uit(); Alert.alert(t("Uitloggen?"), m, [{ text: t("Annuleren"), style: "cancel" }, { text: t("Uitloggen"), style: "destructive", onPress: () => void uit() }]); };
  return <Scherm boven={<Bladtitel>{t("Meer")}</Bladtitel>}><Kaart style={{ flexDirection: "row", alignItems: "center", gap: 14 }}><View style={{ width: 52, height: 52, borderRadius: 17, backgroundColor: k.navy, alignItems: "center", justifyContent: "center" }}><Tekst s={19} w="titel" kleur="#fff">{ik.user.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase()}</Tekst></View><View style={{ flex: 1 }}><Tekst s={18} w="titel">{ik.user.name}</Tekst><Tekst s={15} kleur={k.inkt2}>{ik.user.email}</Tekst></View></Kaart>
    {r.length ? <Kaart style={{ paddingVertical: 4 }}><Regel icoon={CloudUpload} titel={t("Nog te versturen")} rechts={<Merk t={r.some((x) => x.fout) ? "rood" : "oranje"}>{r.length}</Merk>} druk={() => router.navigate("/wachtrij")} laatste /></Kaart> : null}
    {groepen.map(([n, l]) => { const v = l.filter(([, , , p]) => !p || mag(p)); return v.length ? <View key={n} style={{ gap: 8 }}><Kop>{t(n)}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}>{v.map(([Ic, a, b], i) => <Regel key={b} icoon={Ic} titel={t(a)} druk={() => ga(b)} laatste={i === v.length - 1} />)}</Kaart></View> : null; })}
    <Kop>{t("App")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}><Regel icoon={Settings} titel={t("Instellingen")} sub={t("Taal, vergrendeling en meldingen")} druk={() => router.navigate("/instellingen")} /><Regel icoon={Phone} titel={t("Bel kantoor")} sub={ik.company.phone} druk={() => bel(ik.company.phone)} /><Regel icoon={LogOut} titel={t("Uitloggen")} gevaar druk={stop} rechts={<View />} laatste /></Kaart></Scherm>;
}
