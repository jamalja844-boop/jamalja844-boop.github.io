import * as Location from "expo-location";
/** Legt de plek één keer vast bij het in- of uitklokken. Er is geen volgen op de achtergrond. Zonder toestemming werkt klokken gewoon. */
export async function plek(): Promise<{ lat?: number; lng?: number }> {
  try { const p = await Location.requestForegroundPermissionsAsync(); if (!p.granted) return {}; const oud = await Location.getLastKnownPositionAsync({ maxAge: 60000, requiredAccuracy: 100 }); if (oud) return { lat: oud.coords.latitude, lng: oud.coords.longitude };
    const n = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), new Promise<null>((r) => setTimeout(() => r(null), 7000))]); return n ? { lat: n.coords.latitude, lng: n.coords.longitude } : {}; } catch { return {}; }
}
