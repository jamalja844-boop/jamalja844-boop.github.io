import { KeyRound } from "lucide-react-native";
import { useApi } from "@/lib/data";
import { useT } from "@/lib/taal";
import { dag } from "@/lib/tijd";
import { Inhoud, Kaart, Leeg, Merk, Regel, Scherm } from "@/ui/basis";
const S: Record<string, string> = { SLEUTEL: "Sleutel", PAS: "Toegangspas", CODE: "Alarmcode", TAG: "Tag of druppel" };
export default function Sleutels() { const t = useT(), q = useApi<any[]>("/self/keys"); return <Scherm ververs={q.ververs} sinds={q.sinds}><Inhoud q={q} hoog={64}>{(r) => <Kaart style={{ paddingVertical: 4, gap: 0 }}>{r.length ? r.map((x, i) => <Regel key={x.id} icoon={KeyRound} titel={x.customer} sub={[x.label, x.issuedAt && t("ontvangen op {dag}", { dag: dag(x.issuedAt) })].filter(Boolean).join(", ")} rechts={<Merk t="grijs">{t(S[x.kind] ?? x.kind)}</Merk>} laatste={i === r.length - 1} />) : <Leeg icoon={KeyRound} titel={t("U heeft geen sleutels in bezit")} />}</Kaart>}</Inhoud></Scherm>; }
