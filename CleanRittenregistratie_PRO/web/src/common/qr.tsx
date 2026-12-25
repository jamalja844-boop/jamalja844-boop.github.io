// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
// QR-scanner met de camera. Gebruikt de ingebouwde BarcodeDetector waar beschikbaar, anders jsQR (open source,
// draait lokaal op het toestel). Er gaat geen camerabeeld naar de server.
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import jsQR from "jsqr";
import { t } from "./i18n";

/** QR-code uit een foto lezen (jsQR), op verschillende groottes omdat een foto groot en onscherp kan zijn. */
export async function qrFromPhoto(file: File): Promise<string | null> {
  const bmp = await createImageBitmap(file);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  for (const max of [800, 1400, 2200, 500]) {
    const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const code = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    if (code?.data) return code.data;
  }
  return null;
}

/** Camerascherm over het hele toestel. `accept` haalt de code uit de tekst; geeft die niets, dan blijft de camera zoeken. */
export function QrScanner({ accept, onResult, onCancel, children }: { accept: (text: string) => string | null | undefined; onResult: (code: string) => void; onCancel: () => void; children?: React.ReactNode }) {
  const cb = useRef({ accept, onResult, onCancel });
  cb.current = { accept, onResult, onCancel };
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const [state, setState] = useState<"start" | "live" | "ok" | "err">("start");
  const [msg, setMsg] = useState("");
  const [torch, setTorch] = useState<boolean | null>(null);
  const timers = useRef<number[]>([]);
  const later = (f: () => void, ms: number) => timers.current.push(window.setTimeout(f, ms));
  /** Goede code: kort bevestigen, dan verder. */
  const found = (text: string): boolean => {
    const code = cb.current.accept(text);
    if (!code) { setMsg(t("unknown_code")); navigator.vibrate?.(200); return false; }
    setMsg(""); setState("ok");
    video.current?.pause();
    navigator.vibrate?.(60);
    later(() => cb.current.onResult(code), 450);
    return true;
  };
  useEffect(() => {
    let stream: MediaStream | null = null, raf = 0, done = false;
    const canvas = document.createElement("canvas");
    const Det = (window as any).BarcodeDetector;
    const det = Det ? new Det({ formats: ["qr_code"] }) : null;
    const read = async (v: HTMLVideoElement): Promise<string | undefined> => {
      if (det) return (await det.detect(v))[0]?.rawValue;
      canvas.width = v.videoWidth; canvas.height = v.videoHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(v, 0, 0);
      return jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data;
    };
    const tick = async () => {
      const v = video.current;
      let text: string | undefined;
      if (v && v.readyState >= 2) try { text = await read(v); } catch { /* volgende beeld */ }
      if (done) return;
      if (!text) raf = requestAnimationFrame(tick);
      else if (found(text)) done = true;
      else later(() => { setMsg(""); tick(); }, 1800);
    };
    const fail = (key: string) => { if (!done) { setState("err"); setMsg(t(key)); } };
    // zonder https geeft de browser geen live camera; een foto van de code werkt dan wel
    if (!navigator.mediaDevices?.getUserMedia) fail("cam_none");
    else navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then(async (s) => {
        if (done) { s.getTracks().forEach((x) => x.stop()); return; }
        stream = s;
        track.current = s.getVideoTracks()[0];
        if ((track.current.getCapabilities?.() as any)?.torch) setTorch(false);
        video.current!.srcObject = s;
        await video.current!.play().catch(() => { /* beeld volgt bij de volgende tik */ });
        if (!done) { setState("live"); tick(); }
      })
      .catch(() => fail("cam_denied"));
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); cb.current.onCancel(); } };
    addEventListener("keydown", key, true); // vóór een venster eronder, dat anders mee sluit
    box.current?.focus();
    return () => { done = true; cancelAnimationFrame(raf); timers.current.forEach(clearTimeout); removeEventListener("keydown", key, true); stream?.getTracks().forEach((x) => x.stop()); };
  }, []);
  const light = async () => {
    try { await track.current!.applyConstraints({ advanced: [{ torch: !torch } as any] }); setTorch(!torch); } catch { setTorch(null); }
  };
  return createPortal(
    <div className={`qr ${state}`} role="dialog" aria-modal="true" aria-label={t("scan_qr")} tabIndex={-1} ref={box}>
      <video ref={video} playsInline muted />
      <div className="qr-top">
        <button type="button" onClick={onCancel} aria-label={t("close")}><Svg d="M6 6l12 12M18 6 6 18" /></button>
        <b>{t("scan_qr")}</b>
        {torch === null ? <span className="qr-gap" /> : <button type="button" onClick={light} aria-pressed={torch} aria-label={t("qr_torch")}><Svg d="M13 3 6 13.5h5L10.5 21 18 10.5h-5z" /></button>}
      </div>
      <div className="qr-frame" aria-hidden="true"><i /><i /><i /><i />
        {state === "live" && <span className="qr-line" />}
        {state === "start" && <div className="spinner" />}
        {state === "ok" && <div className="qr-ok"><Svg d="m5 12.5 4.5 4.5L19 7.5" /></div>}
        {state === "err" && <Svg d="M3 8h4l2-3h6l2 3h4v11H3zM4 4l16 16" />}
      </div>
      <div className="qr-bottom">
        <p role="status" className={msg ? "warn" : ""}>{msg || t(state === "ok" ? "qr_found" : state === "start" ? "cam_start" : "qr_aim")}</p>
        {children}
        <PhotoButton icon={<Svg d="M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7" />} label={t("qr_photo")} className={state === "err" ? "primary" : ""} onFile={async (f) => {
          const text = await qrFromPhoto(f).catch(() => null);
          if (text) found(text); else setMsg(t("qr_photo_none"));
        }} />
      </div>
    </div>, document.body);
}

const Svg = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

/** Grote knop die het camerascherm opent. */
export function QrButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="qr-btn" onClick={onClick} disabled={disabled}>
      <span className="qr-btn-icon"><Svg d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 8h3v3H8zM13.5 8H16v3h-2.5zM8 13.5h3V16H8zM13.5 13.5H16V16" /></span>
      <span><b>{t("scan_qr")}</b><small>{t("qr_hint")}</small></span>
      <Svg d="m9 5 7 7-7 7" />
    </button>
  );
}

/** Foto of video (video) maken of kiezen. Op telefoons opent dit direct de camera. */
export function PhotoButton({ label, onFile, className, icon = "📷", video }: { label: string; onFile: (f: File) => void; className?: string; icon?: React.ReactNode; video?: boolean }) {
  return (
    <label className={`btn ${className || ""}`}>
      {icon} {label}
      <input type="file" accept={video ? "video/*" : "image/*"} capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </label>
  );
}
