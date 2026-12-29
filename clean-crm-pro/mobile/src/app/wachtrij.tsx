import { View } from "react-native";
import { CloudUpload, RotateCw, Trash2 } from "lucide-react-native";
import { useDoe } from "@/lib/data";
import { useT } from "@/lib/taal";
import { useKleur } from "@/lib/thema";
import { dagKort, uur } from "@/lib/tijd";
import { opnieuw, useWachtrij, weg, type Soort } from "@/lib/wachtrij";
import { Kaart, Knop, Leeg, Scherm, Tekst, useMelding } from "@/ui/basis";
const NAAM: Record<Soort, string> = { in: "Inklokken", uit: "Uitklokken", checklist: "Checklist", rit: "Rit", verlof: "Verlof", foto: "Foto" };
export default function Wachtrij() {
  const r = useWachtrij(), t = useT(), k = useKleur(), meld = useMelding(), go = useDoe(opnieuw, { klaar: (n) => meld(n ? t("Alsnog verstuurd: {n}", { n }) : t("Er is nog geen verbinding"), n ? "goed" : "fout") });
  return <Scherm>{r.length ? <><Tekst kleur={k.inkt2}>{t("Dit staat veilig op uw telefoon. De tijd waarop u heeft geklokt blijft bewaard.")}</Tekst>{r.map((x) => <Kaart key={x.id}><View><Tekst s={18} w="titel">{t(NAAM[x.soort])}</Tekst><Tekst kleur={k.inkt2}>{[x.naam, `${dagKort(x.at)}, ${uur(x.at)}`].filter(Boolean).join(", ")}</Tekst></View>{x.fout ? <><Tekst kleur={k.fout}>{t(x.fout)}</Tekst><Knop soort="gevaar" icoon={Trash2} druk={() => void weg(x.id)} style={{ alignSelf: "flex-start" }}>{t("Verwijderen")}</Knop></> : null}</Kaart>)}<Knop soort="hoofd" icoon={RotateCw} bezig={go.isPending} druk={() => go.mutate()}>{t("Nu versturen")}</Knop></> : <Kaart><Leeg icoon={CloudUpload} titel={t("Alles is verstuurd")} /></Kaart>}</Scherm>;
}
