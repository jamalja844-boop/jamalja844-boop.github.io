import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { CheckCircle2, LogIn, Nfc, ScanLine } from "lucide-react-native";
import { ApiFout, roep, verbinding } from "@/lib/api";
import { qrCode } from "@/lib/adres";
import { useDoe } from "@/lib/data";
import { nfc } from "@/lib/nfc";
import { useT } from "@/lib/taal";
import { useKleur } from "@/lib/thema";
import { uur } from "@/lib/tijd";
import { Bericht, Kaart, Knop, Leeg, Scherm, Tekst, tik, useMelding } from "@/ui/basis";
import { klokIn, useVandaag } from "@/onderdelen/klok";
type Plek = { code: { qr?: string; nfc?: string }; klant: string; naam: string };
/** Inklokken met de QR-sticker of NFC-tag die op de locatie hangt. */
export default function Inklokken() {
  const p = useLocalSearchParams<{ l?: string }>(), t = useT(), k = useKleur(), meld = useMelding(), v = useVandaag(), [plek, sp] = useState<Plek | null>(null), [mis, sm] = useState<string | null>(null), [recht, vraag] = useCameraPermissions(), [kanNfc, sk] = useState(false), [leest, sl] = useState(false), bezig = useRef(false);
  const klok = useDoe((x: Plek) => klokIn(x.code, x.klant || x.naam), { klaar: (r) => { tik("goed"); meld(t(r ? "U bent ingeklokt. Werk ze." : "U bent ingeklokt. We sturen het door zodra er internet is.")); router.dismissAll(); router.navigate("/"); }, mis: (e) => { sp(null); sm(e.message); bezig.current = false; } });
  const zoek = useCallback(async (qr: string) => { if (bezig.current) return; bezig.current = true; tik(); sm(null); try { const l = await roep<{ name: string; customer: string }>("GET", `/self/location/${encodeURIComponent(qr)}`, { wacht: 8000 }); sp({ code: { qr }, klant: l.customer, naam: l.name }); } catch (e) { if (e instanceof ApiFout && e.weg) sp({ code: { qr }, klant: "", naam: t("Gescande locatie") }); else { sm((e as Error).message); setTimeout(() => { bezig.current = false; }, 2500); } } }, [t]);
  useEffect(() => { if (p.l) void zoek(String(p.l)); }, [p.l, zoek]); useEffect(() => { void nfc.kan().then(sk); return () => void nfc.stop(); }, []);
  useEffect(() => { if (recht && !recht.granted && recht.canAskAgain && !p.l && Platform.OS !== "web") void vraag(); }, [recht?.granted]); // eslint-disable-line react-hooks/exhaustive-deps
  const tag = async () => { if (!(await nfc.aan())) return meld(t("Zet NFC aan in de instellingen van uw telefoon"), "fout"); sl(true); const id = await nfc.lees(t("Houd uw telefoon tegen de tag")); sl(false); if (id) klok.mutate({ code: { nfc: id }, klant: "", naam: t("Gescande locatie") }); };
  if (v.open) return <Scherm><Kaart><Leeg icoon={CheckCircle2} titel={v.open.naam ? t("U bent al ingeklokt bij {klant}", { klant: v.open.naam }) : t("U bent al ingeklokt")} knop={<Knop soort="hoofd" druk={() => { router.dismissAll(); router.navigate("/"); }}>{t("Naar uitklokken")}</Knop>}>{t("Klok eerst uit voordat u op een andere locatie begint. U bent begonnen om {tijd}.", { tijd: uur(v.open.startAt) })}</Leeg></Kaart></Scherm>;
  if (plek) return <Scherm><Kaart style={{ paddingVertical: 26, gap: 6 }}><Tekst s={26} w="titel" midden>{plek.klant || plek.naam}</Tekst>{plek.klant ? <Tekst s={17} kleur={k.inkt2} midden>{plek.naam}</Tekst> : null}<Knop soort="hoofd" groot icoon={LogIn} style={{ marginTop: 20 }} bezig={klok.isPending} druk={() => klok.mutate(plek)}>{t("Nu inklokken")}</Knop><Knop soort="stil" uit={klok.isPending} druk={() => { sp(null); bezig.current = false; }}>{t("Andere code scannen")}</Knop><Tekst s={14} kleur={k.inkt2} midden>{t("Uw plek wordt alleen op dit moment vastgelegd, als controle.")}</Tekst></Kaart></Scherm>;
  return <Scherm>{mis ? <Bericht t="rood">{t(mis)}</Bericht> : null}
    {recht?.granted ? <View style={{ height: 400, borderRadius: 22, overflow: "hidden", backgroundColor: "#000" }}><CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => { const c = qrCode(data, verbinding.server); if (c) void zoek(c); else if (!bezig.current) sm("Dit is geen code van uw bedrijf"); }} /><View pointerEvents="none" style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><View style={{ width: 230, height: 230, borderRadius: 28, borderWidth: 4, borderColor: "#fff" }} /></View><View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: 14, backgroundColor: "rgba(6,20,32,.65)" }}><Tekst w="half" kleur="#fff" midden>{t("Richt op de QR-code die op de locatie hangt")}</Tekst></View></View>
      : <Kaart><Leeg icoon={ScanLine} titel={t("De camera is nodig om te scannen")} knop={<Knop soort="hoofd" druk={() => (recht?.canAskAgain ? void vraag() : void Linking.openSettings())}>{t(recht?.canAskAgain ? "Camera toestaan" : "Instellingen openen")}</Knop>}>{t("Lukt dat niet? Klok dan in bij uw dienst op het beginscherm.")}</Leeg></Kaart>}
    {kanNfc ? <Knop groot icoon={Nfc} bezig={leest || klok.isPending} druk={() => void tag()}>{t("NFC-tag gebruiken")}</Knop> : null}</Scherm>;
}
