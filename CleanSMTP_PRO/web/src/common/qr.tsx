// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
// QR-scanner met de camera. Gebruikt de ingebouwde BarcodeDetector waar beschikbaar, anders jsQR (open source,
// draait lokaal op het toestel). Er gaat geen camerabeeld naar de server.
import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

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

/** onResult mag false teruggeven (verkeerde code): dan scant de camera door. */
export function QrScanner({ onResult, onCancel }: { onResult: (text: string) => void | boolean; onCancel: () => void }) {
  const cb = useRef(onResult);
  cb.current = onResult;
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let done = false;
    const Det = (window as any).BarcodeDetector;
    const det = Det ? new Det({ formats: ["qr_code"] }) : null;
    const found = (text: string) => {
      if (cb.current(text) === false) setTimeout(tick, 1500);
      else done = true;
    };
    const tick = async () => {
      if (done) return;
      const v = video.current, c = canvas.current;
      if (v && c && v.readyState >= 2) {
        try {
          if (det) {
            const codes = await det.detect(v);
            if (codes[0]?.rawValue && !done) { found(codes[0].rawValue); return; }
          } else {
            c.width = v.videoWidth; c.height = v.videoHeight;
            const ctx = c.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(v, 0, 0);
            const img = ctx.getImageData(0, 0, c.width, c.height);
            const code = jsQR(img.data, img.width, img.height);
            if (code?.data) { found(code.data); return; }
          }
        } catch { /* volgende frame */ }
      }
      raf = requestAnimationFrame(tick);
    };
    // zonder https geeft de browser geen live camera; een foto van de code werkt dan wel
    if (!navigator.mediaDevices?.getUserMedia) setErr("De live camera werkt hier niet. Maak hieronder een foto van de QR-code.");
    else navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => { if (done) { s.getTracks().forEach((x) => x.stop()); return; } stream = s; if (video.current) { video.current.srcObject = s; video.current.play(); } tick(); })
      .catch(() => setErr("Geen toegang tot de camera. Sta cameratoegang toe, of maak hieronder een foto van de QR-code."));
    return () => { done = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div className="stack">
      {err ? <div className="alert amber">{err}</div> : (
        <div style={{ position: "relative", borderRadius: 16, overflow: "hidden", background: "#000" }}>
          <video ref={video} playsInline muted style={{ width: "100%", display: "block" }} />
          <div style={{ position: "absolute", inset: "15%", border: "3px solid rgba(255,255,255,.85)", borderRadius: 16 }} />
        </div>
      )}
      <canvas ref={canvas} hidden />
      <PhotoButton label="Foto van QR-code maken" className={err ? "primary" : ""} onFile={async (f) => {
        const text = await qrFromPhoto(f).catch(() => null);
        if (text) cb.current(text); else setErr("Geen QR-code gevonden op de foto. Houd de telefoon recht en dichterbij en probeer opnieuw.");
      }} />
      <button onClick={onCancel}>Annuleren</button>
    </div>
  );
}

/** Foto maken of kiezen. Op telefoons opent dit direct de camera. */
export function PhotoButton({ label, onFile, className, icon = "📷" }: { label: string; onFile: (f: File) => void; className?: string; icon?: React.ReactNode }) {
  return (
    <label className={`btn ${className || ""}`}>
      {icon} {label}
      <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </label>
  );
}
