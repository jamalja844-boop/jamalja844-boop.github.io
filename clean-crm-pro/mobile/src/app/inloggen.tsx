import { useState } from "react";
import { Linking } from "react-native";
import { useSessie } from "@/lib/sessie";
import { useDoe } from "@/lib/data";
import { useT } from "@/lib/taal";
import { Bericht, Knop, Veld } from "@/ui/basis";
import { Welkom } from "@/onderdelen/welkom";
import { TaalKnop } from "@/onderdelen/taalkeuze";
export default function Inloggen() {
  const { login, code, bericht, ander, server } = useSessie(), t = useT(), [stap, ss] = useState<"ww" | "code">("ww"), [e, se] = useState(""), [w, sw] = useState(""), [c, sc] = useState("");
  const go = useDoe(async () => { if (stap === "code") return code(c.trim()); if (!e.trim() || !w) throw new Error("Vul uw e-mailadres en wachtwoord in"); if ((await login(e.trim(), w)) === "code") { sw(""); ss("code"); } });
  if (stap === "code") return <Welkom titel={t("Extra controle")} sub={t("Vul de code in uit uw verificatie-app.")}>{go.error ? <Bericht t="rood">{t(go.error.message)}</Bericht> : null}<Veld label={t("Code van 6 cijfers")} value={c} onChangeText={sc} autoFocus autoComplete="one-time-code" textContentType="oneTimeCode" keyboardType="number-pad" onSubmitEditing={() => go.mutate()} uitleg={t("Geen toegang tot uw app? Gebruik een herstelcode.")} /><Knop soort="hoofd" groot bezig={go.isPending} druk={() => go.mutate()}>{t("Inloggen")}</Knop><Knop soort="stil" druk={() => { go.reset(); sc(""); ss("ww"); }}>{t("Terug")}</Knop></Welkom>;
  return <Welkom titel={t("Welkom")} sub={t("Log in met de gegevens die u ook op de computer gebruikt.")} onder={<><TaalKnop /><Knop soort="stil" druk={() => void ander()}>{t("Ander webadres")}</Knop></>}>{go.error ? <Bericht t="rood">{t(go.error.message)}</Bericht> : bericht ? <Bericht t="oranje">{t(bericht)}</Bericht> : null}<Veld label={t("E-mailadres")} value={e} onChangeText={se} autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username" keyboardType="email-address" inputMode="email" returnKeyType="next" /><Veld label={t("Wachtwoord")} value={w} onChangeText={sw} secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={() => go.mutate()} /><Knop soort="hoofd" groot bezig={go.isPending} druk={() => go.mutate()}>{t("Inloggen")}</Knop><Knop soort="stil" druk={() => void Linking.openURL(`${server}/wachtwoord`)}>{t("Wachtwoord vergeten")}</Knop></Welkom>;
}
