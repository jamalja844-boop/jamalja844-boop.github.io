import { useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, Linking, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { WebView } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RotateCw } from "lucide-react-native";
import { verbinding } from "@/lib/api";
import { deelVerzoek, isAppLink, pad } from "@/lib/adres";
import { deel } from "@/lib/openen";
import { useT } from "@/lib/taal";
import { useThema } from "@/lib/thema";
import { Bericht, Knop } from "@/ui/basis";
/** Elk scherm van het CRM, in de app. De app geeft zijn eigen toegang mee; andere websites openen in de browser. */
export default function Crm() {
  const p = useLocalSearchParams<{ naar?: string }>(), { k } = useThema(), t = useT(), i = useSafeAreaInsets(), w = useRef<WebView<object>>(null), terug = useRef(false), [mis, sm] = useState(false), [klaar, sk] = useState(false), s = verbinding.server, doel = pad(p.naar) ?? "/";
  useFocusEffect(useCallback(() => { const b = BackHandler.addEventListener("hardwareBackPress", () => { if (!terug.current) return false; w.current?.goBack(); return true; }); return () => b.remove(); }, []));
  return <View style={{ flex: 1, backgroundColor: k.bg, paddingBottom: i.bottom }}><Stack.Screen options={{ headerRight: () => <Knop soort="stil" icoon={RotateCw} label={t("Verversen")} druk={() => { sm(false); w.current?.reload(); }} /> }} />
    {mis ? <View style={{ padding: 16 }}><Bericht t="rood" knop={<Knop druk={() => { sm(false); sk(false); }}>{t("Opnieuw proberen")}</Knop>}>{t("Geen verbinding met de server")}</Bericht></View> : <WebView<object> ref={w} style={{ flex: 1, backgroundColor: k.bg }} source={{ uri: `${s}/api/v1/auth/app?naar=${encodeURIComponent(doel)}`, headers: verbinding.kop() }} originWhitelist={["https://*", "http://*", "about:*", "blob:*", "mailto:*", "tel:*"]} onShouldStartLoadWithRequest={(r) => { if (isAppLink(r.url, s) || r.isTopFrame === false) return true; void Linking.openURL(r.url).catch(() => {}); return false; }} onNavigationStateChange={(n) => { terug.current = n.canGoBack; }} onMessage={(e) => { const x = deelVerzoek(e.nativeEvent.data, e.nativeEvent.url, s); if (x) void deel(x.pad, x.naam).catch((f) => Alert.alert(t(f instanceof Error ? f.message : "Het bestand kon niet worden opgehaald"))); }} onError={() => sm(true)} onLoadEnd={() => sk(true)} sharedCookiesEnabled domStorageEnabled setSupportMultipleWindows={false} allowsBackForwardNavigationGestures allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} pullToRefreshEnabled mixedContentMode="never" allowFileAccess={false} webviewDebuggingEnabled={__DEV__} />}
    {!klaar && !mis ? <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" }}><ActivityIndicator size="large" color={k.actie} /></View> : null}</View>;
}
