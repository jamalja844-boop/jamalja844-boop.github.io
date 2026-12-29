import { useEffect, useState } from "react";
import { Linking, Platform, View } from "react-native";
import Constants from "expo-constants";
import { Bell, Globe, Languages, UserRound } from "lucide-react-native";
import { herinnerAan, mag, pushMogelijk, zetHerinner } from "@/lib/melden";
import { naar } from "@/lib/openen";
import { useZelfWerk } from "@/lib/rol";
import { biometrie, useSessie } from "@/lib/sessie";
import { TALEN, useTaal } from "@/lib/taal";
import { useThema } from "@/lib/thema";
import { Kaart, Keuze, Kop, Regel, Schakelaar, Scherm, Tekst, useMelding } from "@/ui/basis";
import { TaalBlad } from "@/onderdelen/taalkeuze";
export default function Instellingen() {
  const { slot, zetSlot, server } = useSessie(), { t, taal } = useTaal(), { keuze, zet, k } = useThema(), meld = useMelding(), zelf = useZelfWerk(), [bio, sb] = useState(true), [her, sh] = useState(false), [meldt, sm] = useState(false), [tl, stl] = useState(false);
  useEffect(() => { void biometrie().then(sb); void herinnerAan().then(sh); void mag().then(sm); }, []);
  const vraag = async () => { const ja = await mag(true); sm(ja); if (!ja && Platform.OS !== "web") void Linking.openSettings(); return ja; };
  return <Scherm><Kaart style={{ paddingVertical: 4, gap: 0 }}><Regel icoon={Languages} titel={t("Taal")} sub={TALEN.find(([l]) => l === taal)![1]} druk={() => stl(true)} /><Regel icoon={UserRound} titel={t("Mijn account")} sub={t("Wachtwoord en extra beveiliging")} druk={() => naar("/account")} laatste /></Kaart>
    <Kop>{t("Weergave")}</Kop><Keuze waarde={keuze} zet={zet} opties={[["auto", t("Zoals telefoon")], ["licht", t("Licht")], ["donker", t("Donker")]] as const} />
    <Kop>{t("Beveiliging")}</Kop><Kaart style={{ paddingVertical: 4 }}><Schakelaar aan={slot} titel={t("App vergrendelen")} uitleg={bio ? t("Openen met Face ID, vingerafdruk of de code van uw telefoon.") : t("Stel eerst een schermvergrendeling in op uw telefoon.")} zet={(v) => { if (v && !bio) return meld(t("Stel eerst een schermvergrendeling in op uw telefoon."), "fout"); void zetSlot(v, t("Ontgrendel CLEAN CRM PRO")); }} laatste /></Kaart>
    <Kop>{t("Meldingen")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}>{zelf ? <Schakelaar aan={her && meldt} titel={t("Herinnering aan uw dienst")} uitleg={t("Een uur voor het begin, ook zonder internet.")} zet={(v) => void (async () => { if (v && !(await vraag())) return; await zetHerinner(v); sh(v); })()} /> : null}<Regel icoon={Bell} titel={t("Berichten van het CRM")} sub={!pushMogelijk ? t("Nog niet ingesteld door uw bedrijf. U ziet nieuws onder Meldingen in de app.") : meldt ? t("Aan") : t("Uit. Tik om aan te zetten.")} druk={pushMogelijk && !meldt ? () => void vraag() : undefined} laatste /></Kaart>
    <Kop>{t("Over deze app")}</Kop><Kaart style={{ paddingVertical: 4, gap: 0 }}><Regel icoon={Globe} titel={t("Verbonden met")} sub={server.replace(/^https?:\/\//, "")} rechts={<View />} laatste /></Kaart><Tekst s={14} kleur={k.inkt2} midden>{`CLEAN CRM PRO ${Constants.expoConfig?.version ?? ""}`}</Tekst>{tl ? <TaalBlad dicht={() => stl(false)} /> : null}</Scherm>;
}
