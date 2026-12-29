import { Tabs } from "expo-router";
import { Bell, CalendarDays, Clock, FolderOpen, House, Menu, Users, type LucideIcon } from "lucide-react-native";
import { useEffect } from "react";
import { useApi } from "@/lib/data";
import { aantalOpIcoon } from "@/lib/melden";
import { useRol } from "@/lib/rol";
import { useT } from "@/lib/taal";
import { letter, useKleur } from "@/lib/thema";
export default function TabLayout() {
  const rol = useRol(), t = useT(), k = useKleur(), n = useApi<{ unread: number }>("/notifications", {}, { elke: 45000 }).data?.unread ?? 0; useEffect(() => aantalOpIcoon(n), [n]);
  const tab = (naam: string, titel: string, I: LucideIcon, toon = true) => <Tabs.Screen key={naam} name={naam} options={{ title: t(titel), href: toon ? undefined : null, tabBarIcon: ({ color, focused }) => <I size={24} color={color} strokeWidth={focused ? 2.3 : 1.8} />, ...(naam === "meldingen" && n ? { tabBarBadge: n > 99 ? "99+" : n } : {}) }} />;
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: k.actieTekst, tabBarInactiveTintColor: k.inkt2, tabBarStyle: { backgroundColor: k.vlak, borderTopColor: k.lijn }, tabBarLabelStyle: { fontFamily: letter.half, fontSize: 12.5 }, tabBarBadgeStyle: { backgroundColor: k.actie, color: "#fff", fontFamily: letter.vet, fontSize: 11.5 }, sceneStyle: { backgroundColor: k.bg } }}>{tab("index", rol === "ploeg" ? "Vandaag" : "Overzicht", House)}{tab("rooster", rol === "ploeg" ? "Rooster" : rol === "klant" ? "Planning" : "Agenda", CalendarDays)}{tab("klanten", "Klanten", Users, rol === "kantoor")}{tab("uren", "Uren", Clock, rol === "ploeg")}{tab("documenten", "Documenten", FolderOpen, rol === "klant")}{tab("meldingen", "Meldingen", Bell)}{tab("meer", "Meer", Menu)}</Tabs>;
}
