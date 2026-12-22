"use client";
import { useEffect, useState } from "react";

/** Registreert de service worker en toont een knop "Installeer app" waar de browser dat ondersteunt. */
export default function Pwa() {
  const [prompt, setPrompt] = useState<any>(null);
  const [iosHint, setIosHint] = useState(false);
  useEffect(() => {
    const secure = location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname);
    if ("serviceWorker" in navigator && secure) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone;
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window as any).Capacitor;
    if (ios && !standalone && !localStorage.getItem("cleanoffice_ios_hint")) setIosHint(true);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (prompt) {
    return <button className="btn sm install-btn" onClick={async () => { prompt.prompt(); await prompt.userChoice; setPrompt(null); }}>📲 Installeer app</button>;
  }
  if (iosHint) {
    return (
      <div className="ios-hint" onClick={() => { localStorage.setItem("cleanoffice_ios_hint", "1"); setIosHint(false); }}>
        📲 Installeer op iPhone: tik op <b>Deel</b> (vierkantje met pijl omhoog) en kies <b>Zet op beginscherm</b>. <span className="muted">(tik om te sluiten)</span>
      </div>
    );
  }
  return null;
}
