// NFC-tags lezen en beschrijven. In de Android- en iPhone-app via de eigen plug-in CleanNfc (android/ en ios/), in Chrome op
// Android via Web NFC (alleen https). Is de app dicht, dan opent de telefoon het adres op de tag (/nfc/...) zelf.
import { registerPlugin } from "@capacitor/core";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { isNative } from "./common/api";

/** aan: luistert mee; start: eerst op een knop drukken (iPhone, of toestemming in Chrome); uit: NFC staat uit op het toestel. */
export type NfcState = "geen" | "uit" | "start" | "aan";
/** link: de telefoon opende een adres. Dat kan ook een QR-code zijn, dus alleen /nfc/ telt dan als NFC-scan. */
type RawTag = { text: string; serial: string; at?: number; link?: boolean };
export type NfcTag = RawTag & { code: string };

const w = window as any;
const Native = registerPlugin<{
  status(): Promise<{ state: NfcState }>;
  scan(): Promise<void>;
  write(o: { url: string }): Promise<{ serial: string }>;
  cancel(): Promise<void>;
  openSettings(): Promise<void>;
  notify(o: { title: string; body: string }): Promise<void>;
  addListener(event: "tag", cb: (tag: RawTag) => void): Promise<unknown>;
}>("CleanNfc");

/** Code uit een gescande tekst: eigen /nfc/- of /scan/-adres, bestaande sticker van het medewerkersportaal, of een losse code. */
export function parseCode(text: string): string | null {
  const m = text.match(/\/(?:scan|nfc)\/([A-Za-z0-9_-]{8,100})/) || text.match(/[?&]clean_qr=([A-Za-z0-9_-]{8,100})/);
  return m ? m[1] : /^[A-Za-z0-9_-]{16,100}$/.test(text) ? text : null;
}

let state: NfcState = isNative ? "geen" : w.NDEFReader ? "start" : "geen";
const watchers = new Set<() => void>();
const setState = (s: NfcState) => { state = s; watchers.forEach((f) => f()); };
/** Wie het laatst is geopend krijgt de tag (bijv. het programmeervenster); anders de app zelf. */
const readers: ((tag: NfcTag) => void)[] = [];

function received(raw: RawTag) {
  const serial = raw.serial.toLowerCase().replace(/[^0-9a-f]/g, "");
  // zonder bruikbaar adres telt het unieke nummer van de chip
  const code = parseCode(raw.text) || (serial.length >= 8 ? `nfc-${serial}` : "");
  (raw.link ? readers[0] : readers.at(-1))?.({ ...raw, serial, code });
}

const refresh = () => { Native.status().then((r) => setState(r.state)).catch(() => {}); };
let listening = false;
async function startWeb() {
  if (listening) return;
  listening = true;
  try {
    const reader = new w.NDEFReader();
    reader.onreading = (e: any) => {
      const r = [...e.message.records].find((x: any) => ["url", "absolute-url", "text"].includes(x.recordType));
      received({ text: r?.data ? new TextDecoder(r.encoding || "utf-8").decode(r.data) : "", serial: e.serialNumber || "" });
    };
    await reader.scan();
    setState("aan");
  } catch { listening = false; setState("uit"); }
}
let ready = false;
function init() {
  if (ready) return;
  ready = true;
  if (isNative) {
    Native.addListener("tag", received);
    refresh();
    document.addEventListener("visibilitychange", refresh);
  } else if (w.NDEFReader) {
    // toestemming eerder gegeven: meteen luisteren, zonder extra tik
    navigator.permissions?.query({ name: "nfc" as PermissionName }).then((p) => { if (p.state === "granted") startWeb(); }).catch(() => {});
  }
}

/** background: vangt alleen tags op die geen ander venster nodig heeft. */
export function useNfc(onTag: (tag: NfcTag) => void, background = false): { state: NfcState; start: () => void } {
  const cb = useRef(onTag);
  cb.current = onTag;
  useEffect(() => {
    const f = (tag: NfcTag) => cb.current(tag);
    if (background) readers.unshift(f); else readers.push(f);
    init();
    return () => { readers.splice(readers.indexOf(f), 1); };
  }, [background]);
  return useNfcButton();
}
/** Stand van NFC en de knop om te beginnen of NFC aan te zetten. */
export function useNfcButton(): { state: NfcState; start: () => void } {
  const start = useCallback(() => {
    if (!isNative) startWeb();
    else if (state === "uit") Native.openSettings();
    else if (state === "start") Native.scan().catch(() => {});
  }, []);
  return { state: useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => state), start };
}

/** Schrijft het adres op de eerstvolgende tag en geeft het chipnummer terug (leeg als de browser dat niet kent).
 *  Het tweede deel laat Android onze app kiezen, ook als het adres (nog) niet als App Link is geverifieerd. */
export async function writeNfc(url: string, app: string, signal: AbortSignal): Promise<string> {
  if (!isNative) {
    await new w.NDEFReader().write({ records: [{ recordType: "url", data: url }, { recordType: "android.com:pkg", data: new TextEncoder().encode(app) }] }, { signal });
    return "";
  }
  signal.addEventListener("abort", () => { Native.cancel(); });
  return (await Native.write({ url })).serial;
}

/** Melding van de telefoon zelf (alleen in de app); in de browser toont het scherm de bevestiging. */
export function notifyPhone(title: string, body: string) {
  if (isNative) Native.notify({ title, body }).catch(() => {});
}
