// Toestel-koppeling voor automatische ritten.
// App (Android/iPhone):
//  - @capacitor-community/background-geolocation (MIT, gratis): locatie ook met vergrendeld scherm. Op Android draait
//    dit als voorgrondservice met een VASTE, zichtbare melding — er is geen verborgen tracking.
//  - CleanAuto (eigen plugin in android/ en ios/): auto-Bluetooth (Android: verbinding met een gekoppeld apparaat;
//    iPhone: audioroute Bluetooth/CarPlay) en bewegingsactiviteit (Android Activity Recognition, iOS Core Motion).
//  - @capacitor/local-notifications: meldingen bij start, opslaan, vragen en inklokken.
// Browser: navigator.geolocation zolang de pagina open is; geen Bluetooth en geen activiteit (eerlijk gemeld in het scherm).
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { App } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { api } from "../common/api";
import { AutoEngine, type KV } from "./engine.ts";

type BgLocation = { latitude: number; longitude: number; accuracy: number; speed: number | null; time: number | null; simulated: boolean };
type BgPlugin = {
  addWatcher(o: { backgroundMessage?: string; backgroundTitle?: string; requestPermissions?: boolean; stale?: boolean; distanceFilter?: number },
             cb: (p?: BgLocation, e?: { code?: string; message?: string }) => void): Promise<string>;
  removeWatcher(o: { id: string }): Promise<void>;
  openSettings(): Promise<void>;
};
type CarEvent = { connected: boolean; id: string; name?: string; kind?: "bluetooth" | "carplay" | "android_auto" };
type ActivityEvent = { kind: "automotive" | "walking" | "running" | "cycling" | "still" | "unknown"; confidence?: number };
type CleanAutoPlugin = {
  startMonitoring(o: { identifiers: string[] }): Promise<{ bluetooth: boolean; activity: boolean }>;
  stopMonitoring(): Promise<void>;
  getConnected(): Promise<{ devices: CarEvent[] }>;
  listPairedDevices(): Promise<{ devices: { id: string; name: string }[] }>;
  checkPermissions(): Promise<Record<string, string>>;
  requestPermissions(): Promise<Record<string, string>>;
  addListener(ev: "car", f: (e: CarEvent) => void): Promise<PluginListenerHandle>;
  addListener(ev: "activity", f: (e: ActivityEvent) => void): Promise<PluginListenerHandle>;
};

export const isNativeApp = Capacitor.isNativePlatform();
const BG = registerPlugin<BgPlugin>("BackgroundGeolocation");
export const CleanAuto = registerPlugin<CleanAutoPlugin>("CleanAuto");
export const hasCarPlugin = () => isNativeApp && Capacitor.isPluginAvailable("CleanAuto");

const kv: KV = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v), del: (k) => localStorage.removeItem(k) };

function notify(n: { id: number; title: string; body: string }) {
  if (isNativeApp) {
    LocalNotifications.schedule({ notifications: [{ id: n.id, title: n.title, body: n.body }] }).catch(() => {});
  } else if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
    try { new Notification(n.title, { body: n.body, icon: "/logo.png" }); } catch { /* niet ondersteund */ }
  }
}

export const engine = new AutoEngine(kv, (path, body) => api(path, body === undefined ? {} : { body }), notify);

// Sessie verlopen of ingetrokken: ritten blijven bewaard, maar worden pas na opnieuw inloggen verzonden.
addEventListener("clean-logout", () => {
  if (engine.active) notify({ id: 9, title: "Log opnieuw in", body: "Uw ritten worden pas verzonden nadat u opnieuw bent ingelogd." });
});

export type RuntimeInfo = { running: boolean; gps: "always" | "granted" | "prompt" | "denied" | "unknown"; car: boolean; activity: boolean;
                            simulated: boolean; error: string };
const info: RuntimeInfo = { running: false, gps: "unknown", car: false, activity: false, simulated: false, error: "" };
let cleanup: (() => void)[] = [];

export function runtimeInfo(): RuntimeInfo { return { ...info }; }

/** Start alles wat nodig is. Alleen aanroepen als de bestuurder het zelf heeft aangezet. */
export async function startRuntime(): Promise<RuntimeInfo> {
  if (info.running) return runtimeInfo();
  info.running = true;
  info.error = "";
  engine.resume();
  const onLoc = (lat: number, lon: number, acc: number | null, speed: number | null, t: number, simulated: boolean) => {
    if (simulated) { info.simulated = true; return; } // nep-GPS (ontwikkelaarsopties) telt niet: geen gesimuleerde ritten
    info.gps = info.gps === "unknown" || info.gps === "prompt" ? "granted" : info.gps;
    engine.feed({ type: "loc", t, lat, lon, acc, speed: speed != null && speed >= 0 ? speed : null });
  };

  if (isNativeApp) {
    try {
      await LocalNotifications.requestPermissions();
    } catch { /* geen meldingen: registratie werkt wel */ }
    try {
      const id = await BG.addWatcher({
        backgroundTitle: "Rittenregistratie actief",
        backgroundMessage: "Automatische rittenregistratie staat aan. Uitzetten kan in de app.",
        requestPermissions: true, stale: false, distanceFilter: 15,
      }, (p, e) => {
        if (e) { info.gps = e.code === "NOT_AUTHORIZED" ? "denied" : info.gps; info.error = e.message || ""; return; }
        if (p) onLoc(p.latitude, p.longitude, p.accuracy, p.speed, p.time || Date.now(), !!p.simulated);
      });
      cleanup.push(() => { BG.removeWatcher({ id }).catch(() => {}); });
    } catch (e: any) { info.error = e?.message || "Locatie niet beschikbaar"; }
    if (hasCarPlugin()) {
      try {
        await CleanAuto.requestPermissions();
        const ids = (engine.cfg?.voertuigen || []).flatMap((v) => v.koppelingen.map((k) => k.id));
        const r = await CleanAuto.startMonitoring({ identifiers: ids });
        info.car = r.bluetooth; info.activity = r.activity;
        const h1 = await CleanAuto.addListener("car", (e) => engine.car(e.connected, [e.id, e.name || ""]));
        const h2 = await CleanAuto.addListener("activity", (e) => engine.feed({ type: "activity", t: Date.now(), kind: e.kind }));
        cleanup.push(() => { h1.remove(); h2.remove(); CleanAuto.stopMonitoring().catch(() => {}); });
        const now = await CleanAuto.getConnected();
        for (const d of now.devices) engine.car(true, [d.id, d.name || ""]);
      } catch (e: any) { info.error = e?.message || "Bluetooth/activiteit niet beschikbaar"; }
    }
    const h = await App.addListener("appStateChange", () => { engine.resume(); engine.flush(); });
    cleanup.push(() => h.remove());
  } else if (navigator.geolocation) {
    const w = navigator.geolocation.watchPosition(
      (p) => onLoc(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.coords.speed, p.timestamp, false),
      (err) => { info.gps = err.code === 1 ? "denied" : info.gps; info.error = err.code === 1 ? "Geen toestemming voor locatie" : "Geen GPS-signaal"; },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 60000 });
    cleanup.push(() => navigator.geolocation.clearWatch(w));
    try {
      const st = await (navigator as any).permissions?.query({ name: "geolocation" });
      if (st) { info.gps = st.state; st.onchange = () => { info.gps = st.state; }; }
    } catch { /* niet ondersteund */ }
  } else {
    info.error = "Dit toestel heeft geen locatievoorziening";
  }
  // timer: stilstand afhandelen ook als er geen nieuwe positie komt; wachtrij versturen
  const tick = setInterval(() => { engine.resume(); engine.flush(); }, 30000);
  const online = () => engine.flush();
  addEventListener("online", online);
  cleanup.push(() => { clearInterval(tick); removeEventListener("online", online); });
  engine.flush();
  return runtimeInfo();
}

export async function stopRuntime() {
  engine.stopAll();
  await engine.flush();
  cleanup.forEach((f) => f());
  cleanup = [];
  info.running = false;
}

export async function openLocationSettings() {
  if (isNativeApp) await BG.openSettings().catch(() => {});
}

export async function pairedDevices(): Promise<{ id: string; name: string }[]> {
  if (!hasCarPlugin()) return [];
  try { return (await CleanAuto.listPairedDevices()).devices; } catch { return []; }
}
