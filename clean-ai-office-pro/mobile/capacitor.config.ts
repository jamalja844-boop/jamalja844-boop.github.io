import type { CapacitorConfig } from "@capacitor/cli";

/**
 * De app is een beveiligde schil rond uw eigen CLEAN AI OFFICE PRO-server.
 * Zet APP_SERVER_URL (bijv. https://office.cleanschoonmaakbedrijf.nl) tijdens het bouwen;
 * zonder APP_SERVER_URL toont de app een instelscherm waarin u het serveradres invult.
 * Alleen https wordt geaccepteerd (geen onversleuteld verkeer met persoonsgegevens).
 */
const serverUrl = process.env.APP_SERVER_URL?.trim();
if (serverUrl && !serverUrl.startsWith("https://")) {
  throw new Error("APP_SERVER_URL moet met https:// beginnen");
}

const config: CapacitorConfig = {
  appId: "nl.cleanschoonmaakbedrijf.office",
  appName: "Clean Business PRO",
  webDir: "www",
  backgroundColor: "#13517C",
  server: serverUrl
    ? { url: serverUrl, cleartext: false, allowNavigation: [new URL(serverUrl).hostname], errorPath: "geen-verbinding.html" }
    : { cleartext: false, allowNavigation: ["*"], errorPath: "geen-verbinding.html" },
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
  ios: { contentInset: "automatic", limitsNavigationsToAppBoundDomains: false },
};

export default config;
