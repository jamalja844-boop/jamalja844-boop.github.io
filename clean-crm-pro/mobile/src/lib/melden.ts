import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { roep } from "./api";
import { gewoon } from "./kluis";
/**
 * Twee soorten meldingen: berichten van het CRM (via de pushdienst van Expo, Apple en Google; daarvoor is een Expo-project nodig)
 * en herinneringen aan uw dienst. Die laatste maakt de telefoon zelf, ook zonder internet.
 */
const web = Platform.OS === "web"; const project = (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;
export const pushMogelijk = !web && !!project && Device.isDevice;
if (!web) Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
export async function mag(vraag = false): Promise<boolean> { if (web) return false; if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("default", { name: "CLEAN CRM PRO", importance: Notifications.AndroidImportance.HIGH, lightColor: "#1668b8" }); const p = await Notifications.getPermissionsAsync(); return p.granted || (vraag && p.canAskAgain ? (await Notifications.requestPermissionsAsync()).granted : false); }
let pushToken: string | null = null;
export async function pushAan(): Promise<boolean> { if (!pushMogelijk || !(await mag())) return false; try { pushToken = (await Notifications.getExpoPushTokenAsync({ projectId: project! })).data; await roep("POST", "/auth/push", { body: { token: pushToken, platform: Platform.OS } }); return true; } catch { return false; } }
export async function pushUit() { if (pushToken) await roep("DELETE", "/auth/push", { body: { token: pushToken }, wacht: 5000 }).catch(() => {}); pushToken = null; if (!web) await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {}); }
export const aantalOpIcoon = (n: number) => { if (!web) void Notifications.setBadgeCountAsync(n).catch(() => {}); };
export const herinnerAan = async () => (await gewoon.get("herinner")) === "1"; export const zetHerinner = (aan: boolean) => gewoon.set("herinner", aan ? "1" : "0");
/** Zet voor elke dienst in de komende twee weken een herinnering klaar, een uur van tevoren. */
export async function planHerinneringen(diensten: { startAt: string; naam: string; adres?: string | null }[], tekst: (d: { startAt: string; naam: string }) => string) {
  if (web) return; await Notifications.cancelAllScheduledNotificationsAsync(); if (!(await herinnerAan()) || !(await mag())) return;
  for (const d of diensten.slice(0, 40)) { const op = new Date(+new Date(d.startAt) - 36e5); if (+op > Date.now() + 60e3) await Notifications.scheduleNotificationAsync({ content: { title: tekst(d), body: d.adres ?? "", data: { link: "/mijn-werk" }, sound: "default" }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: op } }); }
}
export const opMelding = (f: (link?: string) => void) => { if (web) return () => {}; const s = Notifications.addNotificationResponseReceivedListener((e) => f(e.notification.request.content.data?.link as string | undefined)); const l = Notifications.getLastNotificationResponse(); if (l) { Notifications.clearLastNotificationResponse(); f(l.notification.request.content.data?.link as string | undefined); } return () => s.remove(); };
