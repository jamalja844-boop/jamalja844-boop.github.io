"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

// Kaart met klantlocaties (blauw), medewerkers (groen) en het kantoor (rood). Kaartdata: © OpenStreetMap-bijdragers.
export default function MapView({ data }: { data: any }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: any;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !ref.current) return;
      map = L.map(ref.current).setView([data.kantoor.lat, data.kantoor.lng], 11);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18, attribution: "© OpenStreetMap-bijdragers",
      }).addTo(map);
      const dot = (color: string, r = 9) => L.divIcon({
        className: "", iconSize: [r * 2, r * 2],
        html: `<div style="width:${r * 2}px;height:${r * 2}px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
      });
      const pts: [number, number][] = [];
      L.marker([data.kantoor.lat, data.kantoor.lng], { icon: dot("#dc2626", 11) }).addTo(map).bindPopup(`<b>${data.kantoor.naam}</b><br/>Kantoor`);
      for (const l of data.locaties) {
        if (l.lat == null) continue;
        pts.push([l.lat, l.lng]);
        const today = l.vandaag.map((v: any) => `${v.tijd}: ${v.medewerker || "⚠️ niemand"}`).join("<br/>") || "geen dienst vandaag";
        L.marker([l.lat, l.lng], { icon: dot("#1b6ca8") }).addTo(map)
          .bindPopup(`<b>${l.naam}</b><br/>${l.klant}<br/>${l.adres}<br/>${l.uren_week} u/week<hr/>${today}`);
      }
      for (const e of data.medewerkers) {
        if (e.lat == null) continue;
        L.marker([e.lat, e.lng], { icon: dot("#16a34a", 6) }).addTo(map).bindPopup(`<b>${e.naam}</b><br/>${e.woonplaats || ""}`);
      }
      if (pts.length) map.fitBounds(pts, { padding: [40, 40] });
    })();
    return () => { cancelled = true; map?.remove(); };
  }, [data]);
  return (
    <div>
      <div id="map" ref={ref} />
      <div className="row small muted" style={{ marginTop: 6 }}>
        <span><span className="dot" style={{ background: "#1b6ca8" }} /> Klantlocatie</span>
        <span><span className="dot" style={{ background: "#16a34a" }} /> Medewerker (woonplaats)</span>
        <span><span className="dot" style={{ background: "#dc2626" }} /> Kantoor Zeist</span>
      </div>
    </div>
  );
}
