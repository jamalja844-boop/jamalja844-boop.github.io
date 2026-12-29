import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tekst } from "@/ui/basis";
import { useKleur } from "@/lib/thema";
/** De titel van een tabblad. */
export function Bladtitel({ children, sub, rechts }: { children: string; sub?: string; rechts?: ReactNode }) { const i = useSafeAreaInsets(), k = useKleur(); return <View style={{ paddingTop: i.top + 14, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12, width: "100%", maxWidth: 724, alignSelf: "center" }}><View style={{ flex: 1 }}><Tekst s={29} w="titel" accessibilityRole="header">{children}</Tekst>{sub ? <Tekst kleur={k.inkt2}>{sub}</Tekst> : null}</View>{rechts}</View>; }
