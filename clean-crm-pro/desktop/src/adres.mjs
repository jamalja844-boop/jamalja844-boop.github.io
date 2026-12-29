// Zuivere hulpfuncties, los te testen van Electron.
export const STANDAARD = "https://crm.cleanschoonmaakbedrijf.nl";
const LOKAAL = /^(localhost|127\.0\.0\.1|[a-z0-9.-]+\.test)$/i;
/** Maakt van wat iemand intypt een veilig serveradres. Zonder https alleen op de eigen computer of in een testomgeving. */
export function serverAdres(invoer) {
  let t = String(invoer ?? "").trim(); if (!t) throw new Error("Vul het webadres van uw CRM in"); if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) t = `${LOKAAL.test(t.split(/[:/]/)[0]) ? "http" : "https"}://${t}`;
  let u; try { u = new URL(t); } catch { throw new Error("Dit is geen geldig webadres"); }
  if (u.username || u.password) throw new Error("Zet geen gebruikersnaam of wachtwoord in het webadres"); if (u.protocol !== "https:" && !(u.protocol === "http:" && LOKAAL.test(u.hostname))) throw new Error("Gebruik een beveiligd adres dat begint met https://");
  if (!LOKAAL.test(u.hostname) && !u.hostname.includes(".")) throw new Error("Dit is geen volledig webadres"); return u.origin;
}
/** Een link naar een scherm in het CRM, ook uit cleancrm://… Geeft null als het geen eigen pad is. */
export function pad(link) {
  const s = String(link ?? ""); let p = s; if (/^cleancrm:/i.test(s)) p = "/" + s.replace(/^cleancrm:\/*/i, ""); if (!p.startsWith("/") || p.startsWith("//") || /[\\\u0000-\u001f]/.test(p)) return null;
  try { const u = new URL(p, "https://x.invalid"); return u.host === "x.invalid" && !u.pathname.startsWith("/api/") ? u.pathname + u.search : null; } catch { return null; }
}
/** Wat doen we met een link? eigen = in de app, extern = in de browser, koppelen = moet in een gewone browser, weiger = niets. */
export function soort(link, server) {
  let u; try { u = new URL(link); } catch { return "weiger"; }
  if (u.origin === server || (u.protocol === "blob:" && u.href.startsWith(`blob:${server}/`))) return "eigen"; if (/^(accounts\.google\.com|login\.microsoftonline\.com)$/.test(u.hostname) && u.protocol === "https:") return "koppelen";
  return ["https:", "http:", "mailto:", "tel:"].includes(u.protocol) ? "extern" : "weiger";
}
/** Overschrijft nooit een bestaand bestand: "Offerte.pdf" wordt "Offerte (2).pdf". */
export function vrijeNaam(naam, bestaat) { const n = String(naam).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/[. ]+$/, "") || "bestand"; if (!bestaat(n)) return n; const i = n.lastIndexOf("."), [a, b] = i > 0 ? [n.slice(0, i), n.slice(i)] : [n, ""]; for (let k = 2; ; k++) if (!bestaat(`${a} (${k})${b}`)) return `${a} (${k})${b}`; }
/** Houdt het venster zichtbaar, ook als een tweede scherm is losgekoppeld. */
export function past(b, schermen) { return !!b && schermen.some((s) => b.x < s.x + s.width - 80 && b.x + b.width > s.x + 80 && b.y >= s.y - 10 && b.y < s.y + s.height - 60); }
