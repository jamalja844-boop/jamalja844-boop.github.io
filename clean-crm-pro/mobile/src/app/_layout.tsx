import { useEffect } from "react";
import { AppState, Image, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as Network from "expo-network";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { focusManager, QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { BricolageGrotesque_600SemiBold } from "@expo-google-fonts/bricolage-grotesque/600SemiBold";
import { InstrumentSans_400Regular } from "@expo-google-fonts/instrument-sans/400Regular";
import { InstrumentSans_500Medium } from "@expo-google-fonts/instrument-sans/500Medium";
import { InstrumentSans_600SemiBold } from "@expo-google-fonts/instrument-sans/600SemiBold";
import { LockKeyhole } from "lucide-react-native";
import { ApiFout } from "@/lib/api";
import { meldKnoppen, opMelding } from "@/lib/melden";
import { naar } from "@/lib/openen";
import { SessieProvider, useSessie } from "@/lib/sessie";
import { TaalProvider, useT } from "@/lib/taal";
import { letter, ThemaProvider, useThema } from "@/lib/thema";
import { verwerk } from "@/lib/wachtrij";
import { Knop, MeldingProvider, Tekst, useMelding } from "@/ui/basis";
void SplashScreen.preventAutoHideAsync().catch(() => {});
const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 15e3, networkMode: "always", retry: (n, e) => !(e instanceof ApiFout && e.status >= 400 && e.status < 500) && n < 1 } } });
export default function Wortel() { const [klaar, mis] = useFonts({ BricolageGrotesque_600SemiBold, InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold }); if (!klaar && !mis) return null; return <SafeAreaProvider><QueryClientProvider client={qc}><TaalProvider><ThemaProvider><MeldingProvider><SessieProvider><Schermen /></SessieProvider></MeldingProvider></ThemaProvider></TaalProvider></QueryClientProvider></SafeAreaProvider>; }
function Schermen() {
  const { fase, dicht } = useSessie(), { k, nacht } = useThema(), t = useT(), meld = useMelding(), c = useQueryClient(), r = useRouter();
  useEffect(() => { if (fase !== "laden") void SplashScreen.hideAsync().catch(() => {}); }, [fase]);
  // Verstuur wat is blijven staan: bij het openen, als er weer internet is, en anders elke minuut.
  useEffect(() => { if (fase !== "klaar") return; const ga = () => void verwerk().then((n) => { if (n) { meld(t("Alsnog verstuurd: {n}", { n })); void c.invalidateQueries(); } }).catch(() => {}); ga(); const a = AppState.addEventListener("change", (x) => { focusManager.setFocused(x === "active"); if (x === "active") ga(); }), n = Network.addNetworkStateListener((s) => { if (s.isInternetReachable !== false && s.isConnected) ga(); }), i = setInterval(ga, 60000); return () => { a.remove(); n.remove(); clearInterval(i); }; }, [fase, c, meld, t]);
  useEffect(() => (fase === "klaar" ? opMelding((l) => setTimeout(() => naar(l ?? "/"), 50)) : undefined), [fase, r]);
  useEffect(() => { if (fase === "klaar") void meldKnoppen(t); }, [fase, t]);
  if (fase === "laden") return <View style={{ flex: 1, backgroundColor: k.navy }} />;
  const kop = { headerShown: true, headerBackButtonDisplayMode: "minimal" as const, headerTitleStyle: { fontFamily: letter.titel, fontSize: 19 }, headerStyle: { backgroundColor: k.vlak }, headerTintColor: k.inkt, headerShadowVisible: false };
  return <View style={{ flex: 1, backgroundColor: k.bg }}><StatusBar style={nacht ? "light" : "dark"} /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: k.bg } }}>
    <Stack.Protected guard={fase === "verbinden"}><Stack.Screen name="verbinden" /></Stack.Protected><Stack.Protected guard={fase === "inloggen"}><Stack.Screen name="inloggen" /></Stack.Protected>
    <Stack.Protected guard={fase === "klaar"}><Stack.Screen name="(tabs)" /><Stack.Screen name="inklokken" options={{ ...kop, title: t("Inklokken") }} /><Stack.Screen name="mijnwerk" options={{ ...kop, title: t("Mijn werk") }} /><Stack.Screen name="crm" options={{ ...kop, title: "CLEAN CRM PRO" }} /><Stack.Screen name="wachtrij" options={{ ...kop, title: t("Nog te versturen") }} /><Stack.Screen name="instellingen" options={{ ...kop, title: t("Instellingen") }} /><Stack.Screen name="verlof" options={{ ...kop, title: t("Verlof") }} /><Stack.Screen name="kilometers" options={{ ...kop, title: t("Kilometers") }} /><Stack.Screen name="sleutels" options={{ ...kop, title: t("Sleutels") }} /><Stack.Screen name="taken" options={{ ...kop, title: t("Taken") }} /><Stack.Screen name="berichten" options={{ ...kop, title: t("Berichten") }} /></Stack.Protected>
  </Stack>{fase === "klaar" && dicht ? <Slot /> : null}</View>;
}
/** Het slot: pas open na Face ID, vingerafdruk of de toegangscode van de telefoon. */
function Slot() { const { open, uit } = useSessie(), t = useT(), i = useSafeAreaInsets(); useEffect(() => { void open(t("Ontgrendel CLEAN CRM PRO")); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <View accessibilityViewIsModal style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "#0b3352", alignItems: "center", justifyContent: "center", padding: 28, paddingBottom: 28 + i.bottom, gap: 18 }}><StatusBar style="light" /><Image source={require("../../assets/logo-wit.png")} accessibilityLabel="Clean Schoonmaakbedrijf" style={{ width: 210, height: 83 }} resizeMode="contain" /><Tekst kleur="#c4d6e4" midden>{t("De app is vergrendeld om klantgegevens te beschermen.")}</Tekst><Knop soort="licht" groot icoon={LockKeyhole} druk={() => void open(t("Ontgrendel CLEAN CRM PRO"))}>{t("Ontgrendelen")}</Knop><Knop soort="stil" druk={() => void uit()}><Tekst w="vet" kleur="#fff">{t("Uitloggen")}</Tekst></Knop></View>; }
