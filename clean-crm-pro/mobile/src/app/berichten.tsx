import type React from "react";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MessageSquare, Send } from "lucide-react-native";
import { useApi, useDoe } from "@/lib/data";
import { roep } from "@/lib/api";
import { useT } from "@/lib/taal";
import { useKleur } from "@/lib/thema";
import { dagKort, uur, ymd } from "@/lib/tijd";
import { Inhoud, Knop, Leeg, Tekst, useMelding, Veld } from "@/ui/basis";
type B = { id: string; direction: "IN" | "UIT"; author: string; body: string; createdAt: string };
/** Gesprek tussen de klant en kantoor. */
export default function Berichten() {
  const t = useT(), k = useKleur(), i = useSafeAreaInsets(), hoogte = useHeaderHeight(), meld = useMelding(), q = useApi<B[]>("/portal/messages", {}, { elke: 15000 }), [x, sx] = useState(""), lijst = useRef<React.ComponentRef<typeof ScrollView>>(null), n = q.data?.length ?? 0; useEffect(() => { setTimeout(() => lijst.current?.scrollToEnd({ animated: false }), 60); }, [n]);
  const go = useDoe(() => roep("POST", "/portal/messages", { body: { body: x.trim() } }), { klaar: () => sx(""), mis: (e) => meld(t(e.message), "fout") });
  return <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== "web"} keyboardVerticalOffset={hoogte} style={{ flex: 1, backgroundColor: k.bg }}><ScrollView ref={lijst} contentContainerStyle={{ padding: 16, gap: 10, flexGrow: 1 }}><Inhoud q={q}>{(r) => r.length ? r.map((m, j) => { const ik = m.direction === "IN", dag1 = ymd(m.createdAt) !== (j ? ymd(r[j - 1].createdAt) : ""); return <View key={m.id} style={{ gap: 10 }}>{dag1 ? <Tekst s={14} kleur={k.inkt2} midden>{dagKort(m.createdAt)}</Tekst> : null}<View style={{ alignSelf: ik ? "flex-end" : "flex-start", maxWidth: "84%", backgroundColor: ik ? k.actie : k.vlak, borderRadius: 18, borderBottomEndRadius: ik ? 5 : 18, borderBottomStartRadius: ik ? 18 : 5, paddingHorizontal: 14, paddingVertical: 10 }}>{ik ? null : <Tekst s={14} w="vet" kleur={k.actieTekst}>{m.author}</Tekst>}<Tekst kleur={ik ? "#fff" : k.inkt}>{m.body}</Tekst><Tekst s={12.5} kleur={ik ? "#dbe9f7" : k.inkt3} style={{ alignSelf: "flex-end" }}>{uur(m.createdAt)}</Tekst></View></View>; }) : <Leeg icoon={MessageSquare} titel={t("Nog geen berichten")}>{t("Stel hier uw vraag. U krijgt antwoord van ons kantoor.")}</Leeg>}</Inhoud></ScrollView><View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10, padding: 12, paddingBottom: 12 + i.bottom, backgroundColor: k.vlak, borderTopWidth: 1, borderTopColor: k.lijn }}><View style={{ flex: 1 }}><Veld label={t("Uw bericht")} value={x} onChangeText={sx} multiline style={{ minHeight: 50, maxHeight: 140 }} /></View><Knop soort="hoofd" icoon={Send} label={t("Versturen")} uit={!x.trim()} bezig={go.isPending} druk={() => go.mutate()} style={{ minHeight: 50 }} /></View></KeyboardAvoidingView>;
}
