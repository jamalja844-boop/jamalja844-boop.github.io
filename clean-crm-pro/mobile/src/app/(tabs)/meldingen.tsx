import { Bell, CheckCheck } from "lucide-react-native";
import { useApi, useDoe } from "@/lib/data";
import { roep } from "@/lib/api";
import { naar } from "@/lib/openen";
import { useT } from "@/lib/taal";
import { useKleur } from "@/lib/thema";
import { dagKort, uur, ymd } from "@/lib/tijd";
import { Inhoud, Kaart, Knop, Leeg, Regel, Scherm, Tekst } from "@/ui/basis";
import { Bladtitel } from "@/onderdelen/bladtitel";
type M = { rows: { id: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }[]; unread: number };
export default function Meldingen() { const t = useT(), k = useKleur(), q = useApi<M>("/notifications"), lees = useDoe((id: string | undefined) => roep("POST", "/notifications/read", { body: { id } })), nu = ymd(); return <Scherm ververs={q.ververs} sinds={q.sinds} boven={<Bladtitel sub={q.data?.unread ? t("Ongelezen: {n}", { n: q.data.unread }) : undefined}>{t("Meldingen")}</Bladtitel>}>{q.data?.unread ? <Knop icoon={CheckCheck} bezig={lees.isPending} druk={() => lees.mutate(undefined)} style={{ alignSelf: "flex-start" }}>{t("Alles gelezen")}</Knop> : null}<Inhoud q={q} hoog={64} n={5}>{(d) => <Kaart style={{ paddingVertical: 4, gap: 0 }}>{d.rows.length ? d.rows.map((m, i) => <Regel key={m.id} icoon={Bell} stip={!m.readAt} titel={m.title} sub={<><>{m.body ? <Tekst s={14.5} kleur={k.inkt2} numberOfLines={2}>{m.body}</Tekst> : null}</><Tekst s={13.5} kleur={k.inkt3}>{ymd(m.createdAt) === nu ? uur(m.createdAt) : `${dagKort(m.createdAt)}, ${uur(m.createdAt)}`}</Tekst></>} druk={() => { if (!m.readAt) lees.mutate(m.id); naar(m.link); }} laatste={i === d.rows.length - 1} />) : <Leeg icoon={Bell} titel={t("Geen meldingen")}>{t("Hier ziet u nieuws over uw planning, uren en berichten.")}</Leeg>}</Kaart>}</Inhoud></Scherm>; }
