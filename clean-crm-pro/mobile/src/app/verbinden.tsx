import { useState } from "react";
import { useSessie } from "@/lib/sessie";
import { useDoe } from "@/lib/data";
import { useT } from "@/lib/taal";
import { STANDAARD } from "@/lib/adres";
import { Knop, Veld } from "@/ui/basis";
import { Welkom } from "@/onderdelen/welkom";
import { TaalKnop } from "@/onderdelen/taalkeuze";
export default function Verbinden() { const { verbind } = useSessie(), t = useT(), [a, sa] = useState(STANDAARD), go = useDoe(() => verbind(a)); return <Welkom titel={t("Verbinden met uw CRM")} sub={t("Uw gegevens staan veilig op de server van uw bedrijf.")} onder={<TaalKnop />}><Veld label={t("Webadres van uw CRM")} value={a} onChangeText={sa} autoCapitalize="none" autoCorrect={false} keyboardType="url" inputMode="url" returnKeyType="go" onSubmitEditing={() => go.mutate()} fout={go.error ? t(go.error.message) : undefined} uitleg={t("Dit adres krijgt u van uw werkgever of leverancier.")} /><Knop soort="hoofd" groot bezig={go.isPending} druk={() => go.mutate()}>{t("Verbinden")}</Knop></Welkom>; }
