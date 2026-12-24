// NFC-stickers lezen en beschrijven. In de Android-app via MainActivity (window.CleanNfc), in Chrome op Android via
// Web NFC (alleen https). Een iPhone opent een beschreven sticker zelf in de browser; daar is geen code voor nodig.
import { useCallback, useEffect, useRef, useState } from "react";

const w = window as any;
type Tag = { text: string; serial: string };
export type NfcState = "geen" | "uit" | "start" | "aan";

/** Code uit een QR-tekst: eigen /scan/-adres, bestaande sticker van het medewerkersportaal, of een losse code. */
export function parseCode(text: string): string | null {
  const m = text.match(/\/scan\/([A-Za-z0-9_-]{10,100})/) || text.match(/[?&]clean_qr=([A-Za-z0-9_-]{8,100})/);
  return m ? m[1] : /^[A-Za-z0-9_-]{16,100}$/.test(text) ? text : null;
}
/** Staat er geen bruikbaar adres op de sticker, dan telt het unieke nummer van de NFC-chip. */
function codeFromTag(tag: Tag): string | null {
  const serial = tag.serial.toLowerCase().replace(/[^0-9a-f]/g, "");
  return parseCode(tag.text) || (serial.length >= 8 ? `nfc-${serial}` : null);
}

export function useNfc(onCode: (code: string) => void): { state: NfcState; start: () => void } {
  const cb = useRef(onCode);
  cb.current = onCode;
  const stop = useRef<AbortController | null>(null);
  const native = () => (w.CleanNfc ? (w.CleanNfc.status() as NfcState) : null);
  const [state, setState] = useState<NfcState>(() => native() || (w.NDEFReader ? "start" : "geen"));
  const start = useCallback(async () => {
    if (w.CleanNfc || !w.NDEFReader || stop.current) return;
    const ctl = (stop.current = new AbortController());
    try {
      const reader = new w.NDEFReader();
      reader.onreading = (e: any) => {
        const r = [...e.message.records].find((x: any) => ["url", "absolute-url", "text"].includes(x.recordType));
        const code = codeFromTag({ text: r?.data ? new TextDecoder(r.encoding || "utf-8").decode(r.data) : "", serial: e.serialNumber || "" });
        if (code) cb.current(code);
      };
      await reader.scan({ signal: ctl.signal });
      setState("aan");
    } catch { stop.current = null; setState("uit"); }
  }, []);
  useEffect(() => {
    const onTag = (e: any) => { const code = codeFromTag(e.detail); if (code) cb.current(code); };
    const refresh = () => { const s = native(); if (s) setState(s); };
    addEventListener("clean-nfc", onTag);
    document.addEventListener("visibilitychange", refresh);
    // toestemming eerder gegeven: meteen luisteren, zonder extra tik
    if (w.NDEFReader && !w.CleanNfc) navigator.permissions?.query({ name: "nfc" as PermissionName }).then((p) => { if (p.state === "granted") start(); }).catch(() => {});
    return () => { removeEventListener("clean-nfc", onTag); document.removeEventListener("visibilitychange", refresh); stop.current?.abort(); stop.current = null; };
  }, [start]);
  return { state, start };
}

export const canWriteNfc = () => (w.CleanNfc ? w.CleanNfc.status() === "aan" : !!w.NDEFReader);

/** Schrijft het adres op de eerstvolgende sticker die tegen de telefoon wordt gehouden. */
export async function writeNfc(url: string, signal: AbortSignal): Promise<void> {
  if (!w.CleanNfc) return new w.NDEFReader().write({ records: [{ recordType: "url", data: url }] }, { signal });
  return new Promise((res, rej) => {
    const done = (e: any) => { removeEventListener("clean-nfc-written", done); e.detail.error ? rej(new Error(e.detail.error)) : res(); };
    addEventListener("clean-nfc-written", done);
    signal.addEventListener("abort", () => { w.CleanNfc.write(""); removeEventListener("clean-nfc-written", done); rej(new DOMException("", "AbortError")); });
    w.CleanNfc.write(url);
  });
}
