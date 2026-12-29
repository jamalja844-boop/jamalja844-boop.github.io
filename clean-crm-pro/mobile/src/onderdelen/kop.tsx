import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useIsFocused } from "expo-router";
import { useKleur } from "@/lib/thema";
import { Tekst } from "@/ui/basis";
/** De donkerblauwe bovenkant van het beginscherm. */
export function Voorkant({ titel, sub, children }: { titel: string; sub: string; children?: ReactNode }) { const k = useKleur(), i = useSafeAreaInsets(), f = useIsFocused(); return <View style={{ backgroundColor: k.navy, paddingTop: i.top + 16, paddingBottom: 20, paddingHorizontal: 18, borderBottomLeftRadius: 26, borderBottomRightRadius: 26 }}>{f ? <StatusBar style="light" /> : null}<View style={{ width: "100%", maxWidth: 720, alignSelf: "center", gap: 12 }}><View><Tekst s={29} w="titel" kleur="#fff" accessibilityRole="header">{titel}</Tekst><Tekst s={16} kleur={k.navyInkt}>{sub}</Tekst></View>{children}</View></View>; }
export const groet = () => { const u = new Date().getHours(); return u < 6 ? "Goedenacht" : u < 12 ? "Goedemorgen" : u < 18 ? "Goedemiddag" : "Goedenavond"; };
