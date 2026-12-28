import geo from "@/shared/data/geo-nl.json";
import type { Region } from "@/shared/ads";

/** Grenzen: OpenStreetMap (ODbL). Plaatsen en gemeenten: GeoNames (CC BY 4.0). */
type Prov = { code: string; name: string; lat: number; lng: number; rings: number[][][] };
type Gem = { code: string; name: string; p: string; lat: number; lng: number; r: number };
export const PROV = geo.provincies as Prov[];
export const GEM = geo.gemeenten as Gem[];
export type Place = { name: string; prov: string; gem: string; lat: number; lng: number };
export const PLACES: Place[] = (geo.plaatsen as [string, string, string, number, number][]).map(([name, prov, gem, lat, lng]) => ({ name, prov, gem, lat, lng }));
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const km = (a: number, b: number, c: number, d: number) => { const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const inRing = (lat: number, lng: number, ring: number[][]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [y1, x1] = ring[i], [y2, x2] = ring[j]; if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) c = !c; } return c; };
export const provAt = (lat: number, lng: number) => PROV.find((p) => p.rings.some((r) => inRing(lat, lng, r))) ?? null;
/** De plaats met deze naam; bij dubbele namen telt de plaats die ook gemeente is, anders de eerste. */
export function findPlace(name: string): Place | null { const n = norm(name); const l = PLACES.filter((p) => norm(p.name) === n); return l.find((p) => GEM.some((g) => g.code === p.gem && norm(g.name) === n)) ?? l[0] ?? null; }
export const provOf = (code: string) => PROV.find((p) => p.code === code) ?? null;

/** Zoeken op provincie, gemeente of plaats. Postcodes herkent het scherm zelf (4 cijfers). */
export function searchGeo(q: string, limit = 12): (Region & { sub: string })[] {
  const n = norm(q); if (n.length < 2) return []; const hit = (s: string) => { const x = norm(s); return x === n ? 0 : x.startsWith(n) ? 1 : x.includes(" " + n) ? 2 : 9; };
  const all = [
    ...PROV.map((p) => ({ s: hit(p.name) + 0.1, v: { kind: "PROVINCIE" as const, code: p.code, name: p.name, lat: p.lat, lng: p.lng, sub: "Provincie" } })),
    ...PLACES.map((p) => ({ s: hit(p.name) + (GEM.some((g) => g.code === p.gem && g.name === p.name) ? 0.15 : 0.4), v: { kind: "PLAATS" as const, code: `${p.gem}:${p.name}`, name: p.name, lat: p.lat, lng: p.lng, sub: `Plaats in ${provOf(p.prov)?.name ?? ""}` } })),
    ...GEM.map((g) => ({ s: hit(g.name) + 0.3, v: { kind: "GEMEENTE" as const, code: g.code, name: g.name, lat: g.lat, lng: g.lng, radius: g.r, sub: `Gemeente in ${provOf(g.p)?.name ?? ""}` } })),
  ].filter((x) => x.s < 9).sort((a, b) => a.s - b.s || a.v.name.localeCompare(b.v.name));
  return all.slice(0, limit).map((x) => x.v);
}

/** In welke provincies ligt deze regio? Een straal of gemeente kan over een provinciegrens heen gaan. */
export function provincesOf(r: Region): string[] {
  if (r.kind === "LAND") return PROV.map((p) => p.code); if (r.kind === "PROVINCIE") return [r.code]; if (r.kind === "GEMEENTE") { const g = GEM.find((x) => x.code === r.code); return g ? [g.p] : []; }
  if (r.lat == null || r.lng == null) return []; const own = provAt(r.lat, r.lng); const s = new Set(own ? [own.code] : []);
  if (r.radius) for (let i = 0; i < 24; i++) { const a = (i / 24) * 2 * Math.PI; const p = provAt(r.lat + (r.radius / 111.2) * Math.cos(a), r.lng + (r.radius / (111.2 * Math.cos((r.lat * Math.PI) / 180))) * Math.sin(a)); if (p) s.add(p.code); }
  if (!s.size) { const near = PLACES.reduce((b, p) => { const d = km(r.lat!, r.lng!, p.lat, p.lng); return d < b.d ? { d, p } : b; }, { d: 1e9, p: PLACES[0] }); if (near.d < 25) s.add(near.p.prov); } return [...s];
}
/** Regio's die buiten het bevestigde werkgebied vallen. */
export const outsideArea = (regions: Region[], area: string[]) => regions.filter((r) => !r.exclude && !provincesOf(r).every((p) => area.includes(p)));
