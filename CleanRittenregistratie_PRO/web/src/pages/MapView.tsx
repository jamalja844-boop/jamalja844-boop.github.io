// Kaart met OpenStreetMap-tegels (Leaflet, open source). Toont alleen wat de server teruggeeft: de opgeslagen
// GPS-punten van een zakelijke rit. Tegelserver en bronvermelding komen uit Instellingen > kaart.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import React, { useEffect, useRef } from "react";

export function MapView({ points, tiles, attribution, height = 340 }: { points: [number, number][]; tiles?: string; attribution?: string; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || points.length === 0) return;
    const map = L.map(el.current, { attributionControl: true });
    L.tileLayer(tiles || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: attribution || "© OpenStreetMap-bijdragers" }).addTo(map);
    const line = L.polyline(points, { color: "#1f6feb", weight: 4 }).addTo(map);
    L.circleMarker(points[0], { radius: 7, color: "#fff", weight: 2, fillColor: "#16a34a", fillOpacity: 1 }).addTo(map).bindTooltip("Start");
    L.circleMarker(points[points.length - 1], { radius: 7, color: "#fff", weight: 2, fillColor: "#dc2626", fillOpacity: 1 }).addTo(map).bindTooltip("Einde");
    map.fitBounds(line.getBounds(), { padding: [24, 24] });
    return () => { map.remove(); };
  }, [JSON.stringify(points), tiles]);
  if (points.length === 0) return <div className="muted small">Geen GPS-route opgeslagen (GPS stond uit, privérit, of de route is na de bewaartermijn verwijderd).</div>;
  return <div ref={el} style={{ height, borderRadius: 10, overflow: "hidden" }} role="img" aria-label={`Route met ${points.length} GPS-punten`} />;
}
