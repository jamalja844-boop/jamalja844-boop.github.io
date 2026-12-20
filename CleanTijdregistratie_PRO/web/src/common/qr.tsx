// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
// QR-scanner met de camera. Gebruikt de ingebouwde BarcodeDetector waar beschikbaar, anders jsQR (open source,
// draait lokaal op het toestel). Er gaat geen camerabeeld naar de server.
import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

export function QrScanner({ onResult, onCancel }: { onResult: (text: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let done = false;
    const Det = (window as any).BarcodeDetector;
    const det = Det ? new Det({ formats: ["qr_code"] }) : null;
    const tick = async () => {
      if (done) return;
      const v = video.current, c = canvas.current;
      if (v && c && v.readyState >= 2) {
        try {
          if (det) {
            const codes = await det.detect(v);
            if (codes[0]?.rawValue) { done = true; onResult(codes[0].rawValue); return; }
          } else {
            c.width = v.videoWidth; c.height = v.videoHeight;
            const ctx = c.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(v, 0, 0);
            const img = ctx.getImageData(0, 0, c.width, c.height);
            const code = jsQR(img.data, img.width, img.height);
            if (code?.data) { done = true; onResult(code.data); return; }
          }
        } catch { /* volgende frame */ }
      }
      raf = requestAnimationFrame(tick);
    };
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => { stream = s; if (video.current) { video.current.srcObject = s; video.current.play(); } tick(); })
      .catch(() => setErr("Geen toegang tot de camera. Sta cameratoegang toe in de instellingen of kies de locatie handmatig."));
    return () => { done = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onResult]);
  return (
    <div className="stack">
      {err ? <div className="alert red">{err}</div> : (
        <div style={{ position: "relative", borderRadius: 16, overflow: "hidden", background: "#000" }}>
          <video ref={video} playsInline muted style={{ width: "100%", display: "block" }} />
          <div style={{ position: "absolute", inset: "15%", border: "3px solid rgba(255,255,255,.85)", borderRadius: 16 }} />
        </div>
      )}
      <canvas ref={canvas} hidden />
      <button onClick={onCancel}>Annuleren</button>
    </div>
  );
}

/** Foto maken of kiezen. Op telefoons opent dit direct de camera. */
export function PhotoButton({ label, onFile, className }: { label: string; onFile: (f: File) => void; className?: string }) {
  return (
    <label className={`btn ${className || ""}`}>
      📷 {label}
      <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </label>
  );
}
