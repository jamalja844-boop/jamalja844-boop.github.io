import { useDeferredValue, useState } from "react";
import { CalendarDays, FileText, Phone, Plus, Receipt, Search, User, Users, type LucideIcon } from "lucide-react-native";
import { useApi } from "@/lib/data";
import { bel, naar } from "@/lib/openen";
import { useSessie } from "@/lib/sessie";
import { useT } from "@/lib/taal";
import { Inhoud, Kaart, Knop, Kop, Leeg, Regel, Scherm, Veld } from "@/ui/basis";
import { Bladtitel } from "@/onderdelen/bladtitel";
const ICO: Record<string, LucideIcon> = { Klant: Users, Contact: User, Contactpersoon: User, Offerte: FileText, Factuur: Receipt, Afspraak: CalendarDays };
export default function Klanten() {
  const t = useT(), { mag } = useSessie(), [z, sz] = useState(""), d = useDeferredValue(z.trim()), zoek = d.length > 1, s = useApi<{ results: { type: string; id: string; title: string; sub: string; link: string }[] }>(zoek ? "/search" : null, { q: d }, { houd: true }), q = useApi<{ rows: any[] }>(!zoek && mag("customers.read") ? "/customers" : null, { status: "ACTIEF", limit: 60, sort: "name" });
  return <Scherm ververs={zoek ? s.ververs : q.ververs} sinds={zoek ? s.sinds : q.sinds} boven={<Bladtitel rechts={mag("customers.write") ? <Knop soort="hoofd" icoon={Plus} label={t("Klant toevoegen")} druk={() => naar("/klanten")} /> : null}>{t("Klanten")}</Bladtitel>}><Veld label={t("Zoeken")} value={z} onChangeText={sz} placeholder={t("Naam, plaats, telefoon of nummer")} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
    {zoek ? <Inhoud q={s} hoog={64}>{(r) => <Kaart style={{ paddingVertical: 4, gap: 0 }}>{r.results.length ? r.results.map((x, i) => <Regel key={x.type + x.id} icoon={ICO[x.type] ?? Search} titel={x.title} sub={[t(x.type), x.sub].filter(Boolean).join(", ")} druk={() => naar(x.link)} laatste={i === r.results.length - 1} />) : <Leeg icoon={Search} titel={t("Niets gevonden")} />}</Kaart>}</Inhoud> : <><Kop>{t("Actieve klanten")}</Kop><Inhoud q={q} hoog={64} n={5}>{(r) => <Kaart style={{ paddingVertical: 4, gap: 0 }}>{r.rows.length ? r.rows.map((x, i) => <Regel key={x.id} icoon={Users} titel={x.name} sub={[x.number, x.city].filter(Boolean).join(", ")} rechts={x.phone || x.mobile ? <Knop soort="stil" icoon={Phone} label={t("Bel {naam}", { naam: x.name })} druk={() => bel(x.phone || x.mobile)} /> : undefined} druk={() => naar(`/klanten/${x.id}`)} laatste={i === r.rows.length - 1} />) : <Leeg icoon={Users} titel={t("Nog geen actieve klanten")} />}</Kaart>}</Inhoud></>}</Scherm>;
}
