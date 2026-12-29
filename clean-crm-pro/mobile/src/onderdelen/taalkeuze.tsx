import { useState } from "react";
import { View } from "react-native";
import { Check, Languages } from "lucide-react-native";
import { TALEN, useTaal } from "@/lib/taal";
import { useKleur } from "@/lib/thema";
import { Blad, Knop, Regel } from "@/ui/basis";
export function TaalBlad({ dicht }: { dicht: () => void }) { const { t, taal, zet } = useTaal(), k = useKleur(); return <Blad open dicht={dicht} titel={t("Taal")}><View>{TALEN.map(([l, n], i) => <Regel key={l} titel={n} druk={() => { dicht(); void zet(l); }} rechts={l === taal ? <Check size={21} color={k.actie} /> : <View />} laatste={i === TALEN.length - 1} />)}</View></Blad>; }
export function TaalKnop() { const { taal } = useTaal(), [o, so] = useState(false); return <><Knop soort="stil" icoon={Languages} druk={() => so(true)}>{TALEN.find(([l]) => l === taal)![1]}</Knop>{o ? <TaalBlad dicht={() => so(false)} /> : null}</>; }
