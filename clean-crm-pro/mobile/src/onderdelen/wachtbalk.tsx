import { router } from "expo-router";
import { CloudUpload, TriangleAlert } from "lucide-react-native";
import { useT } from "@/lib/taal";
import { useWachtrij } from "@/lib/wachtrij";
import { Bericht, Knop } from "@/ui/basis";
/** Laat zien dat er nog iets op de telefoon staat dat niet is verstuurd. */
export function Wachtbalk() { const r = useWachtrij(), t = useT(), mis = r.filter((x) => x.fout).length; if (!r.length) return null; return <Bericht t={mis ? "rood" : "oranje"} icoon={mis ? TriangleAlert : CloudUpload} knop={<Knop druk={() => router.navigate("/wachtrij")}>{t("Bekijken")}</Knop>}>{mis ? t("Niet verwerkt: {n}. Kijk wat er aan de hand is.", { n: mis }) : t("Nog te versturen: {n}. Dit gaat vanzelf zodra er internet is.", { n: r.length })}</Bericht>; }
