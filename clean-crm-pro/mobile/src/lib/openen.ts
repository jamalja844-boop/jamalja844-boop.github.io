import { Linking } from "react-native";
import { router } from "expo-router";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";
import { ApiFout, verbinding } from "./api";
import { pad } from "./adres";
/** Opent een scherm van het CRM: als de app er zelf een scherm voor heeft, anders het scherm uit het CRM. */
export function naar(link?: string | null) { const p = pad(link); if (!p) return; const [r, q = ""] = p.split("?"); if (r === "/mijn-werk") return router.navigate(/tab=rooster/.test(q) ? "/rooster" : /tab=uren/.test(q) ? "/uren" : /tab=verlof/.test(q) ? "/verlof" : /tab=kilometers/.test(q) ? "/kilometers" : /tab=sleutels/.test(q) ? "/sleutels" : "/"); if (r === "/inklokken") return router.navigate({ pathname: "/inklokken", params: { l: new RegExp("(?:^|&)l=([^&]+)").exec(q)?.[1] ?? "" } }); if (r === "/portaal/berichten") return router.navigate("/berichten"); if (r === "/taken" && !/scherm=crm/.test(q)) return router.navigate("/taken"); router.navigate({ pathname: "/crm", params: { naar: p } }); }
export const bel = (nr?: string | null) => { const n = (nr ?? "").replace(/[^\d+]/g, ""); if (n) void Linking.openURL(`tel:${n}`); };
export const route = (adres: string) => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adres)}`);
const haal = async (p: string, naam: string) => { const f = new File(Paths.cache, naam.replace(/[^\p{L}\p{N}. _()-]/gu, "-")); try { return await File.downloadFileAsync(`${verbinding.server}/api/v1${p}`, f, { headers: verbinding.kop(), idempotent: true }); } catch { throw new ApiFout(0, "Het bestand kon niet worden opgehaald"); } };
/** Bestand ophalen en openen of delen met de deelknop van de telefoon. */
export async function deel(p: string, naam: string, mimeType = "application/pdf") { const f = await haal(p, naam); await Sharing.shareAsync(f.uri, { mimeType, UTI: mimeType === "application/pdf" ? "com.adobe.pdf" : undefined, dialogTitle: naam }); }
/** Afdrukken met AirPrint of de printdienst van Android. */
export async function druk(p: string, naam: string) { const f = await haal(p, naam); await Print.printAsync({ uri: f.uri }); }
