"use client";
import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";

function lees(bron: CanvasImageSource, w: number, h: number, canvas: HTMLCanvasElement) {
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bron, 0, 0, w, h);
  return jsQR(ctx.getImageData(0, 0, w, h).data, w, h)?.data;
}

/** Camerascherm; het beeld blijft op het toestel. `accept` haalt de code uit de tekst, of geeft null om door te zoeken. */
export default function QrScanner({ t, accept, onResult, onClose }: { t: (k: string) => string; accept: (s: string) => string | null; onResult: (code: string) => void; onClose: () => void }) {
  const cb = useRef({ accept, onResult, onClose, t });
  cb.current = { accept, onResult, onClose, t };
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [msg, setMsg] = useState("");
  const found = (text: string) => {
    const code = cb.current.accept(text);
    if (!code) { setMsg(cb.current.t("scan_ander")); return false; }
    navigator.vibrate?.(60);
    cb.current.onResult(code);
    return true;
  };
  useEffect(() => {
    let stream: MediaStream | null = null, timer = 0, done = false;
    const canvas = document.createElement("canvas");
    const tick = () => {
      const v = video.current;
      if (done || !v) return;
      const f = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight, 1));
      const text = v.readyState >= 2 && v.videoWidth ? lees(v, Math.round(v.videoWidth * f), Math.round(v.videoHeight * f), canvas) : null;
      if (text && found(text)) { done = true; return; }
      timer = window.setTimeout(tick, text ? 1500 : 120);
    };
    const fail = () => { if (!done) setMsg(cb.current.t("geen_camera")); };
    // Zonder https geeft de browser geen live camera; een foto van de code werkt dan wel
    if (!navigator.mediaDevices?.getUserMedia) fail();
    else navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false }).then(async (s) => {
      if (done) { s.getTracks().forEach((x) => x.stop()); return; }
      stream = s;
      video.current!.srcObject = s;
      await video.current!.play().catch(() => {});
      if (!done) { setLive(true); tick(); }
    }).catch(fail);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") cb.current.onClose(); };
    addEventListener("keydown", key);
    box.current?.focus();
    return () => { done = true; clearTimeout(timer); removeEventListener("keydown", key); stream?.getTracks().forEach((x) => x.stop()); };
  }, []);
  const foto = async (f?: File) => {
    if (!f) return;
    const bmp = await createImageBitmap(f).catch(() => null), canvas = document.createElement("canvas");
    // Een grote foto is soms alleen verkleind leesbaar
    for (const max of bmp ? [800, 1400, 2200, 500] : []) {
      const k = Math.min(1, max / Math.max(bmp!.width, bmp!.height));
      const text = lees(bmp!, Math.round(bmp!.width * k), Math.round(bmp!.height * k), canvas);
      if (text) { found(text); return; }
    }
    setMsg(t("foto_niets"));
  };
  return (
    <div className="scan" role="dialog" aria-modal="true" aria-label={t("scan")} tabIndex={-1} ref={box}>
      <video ref={video} playsInline muted />
      <div className="scan-top"><b>{t("scan")}</b><button type="button" onClick={onClose} aria-label={t("sluiten")}>✕</button></div>
      <div className={`scan-frame ${live ? "live" : ""}`} aria-hidden="true" />
      <div className="scan-bottom">
        <p role="status">{msg || t("scan_uitleg")}</p>
        <label className="btn">📷 {t("foto")}<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { foto(e.target.files?.[0]); e.target.value = ""; }} /></label>
      </div>
    </div>
  );
}
