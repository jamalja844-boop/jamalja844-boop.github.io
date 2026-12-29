/** Zuivere hulpfuncties voor adressen en codes. */
export const STANDAARD = "https://crm.cleanschoonmaakbedrijf.nl";
const LOKAAL = /^(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|[a-z0-9.-]+\.test)$/i;
/** Maakt van wat iemand intypt een veilig serveradres. Zonder https alleen in een testomgeving. */
export function serverAdres(invoer: string, test = false): string {
  let t = invoer.trim(); if (!t) throw new Error("Vul het webadres van uw CRM in"); if (/[\\\s]/.test(t)) throw new Error("Dit is geen geldig webadres"); if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) t = `${test && LOKAAL.test(t.split(/[:/]/)[0]) ? "http" : "https"}://${t}`;
  const m = /^(https?):\/\/([^/?#\\]+)/i.exec(t); if (!m) throw new Error("Dit is geen geldig webadres"); const [, p, plek] = m; if (plek.includes("@")) throw new Error("Zet geen gebruikersnaam of wachtwoord in het webadres");
  const h = /^([a-z0-9.-]+)(:\d{1,5})?$/i.exec(plek); if (!h) throw new Error("Dit is geen geldig webadres"); const lok = LOKAAL.test(h[1]); if (p.toLowerCase() !== "https" && !(test && lok)) throw new Error("Gebruik een beveiligd adres dat begint met https://"); if (!lok && !/^[^.].*\.[a-z]{2,}$/i.test(h[1])) throw new Error("Dit is geen volledig webadres");
  return `${p.toLowerCase()}://${h[1].toLowerCase()}${h[2] ?? ""}`;
}
/** Een scherm in het CRM. Geeft null als het geen eigen pad is. */
export function pad(link?: string | null): string | null { let p = String(link ?? ""); if (/^cleancrm:/i.test(p)) p = "/" + p.replace(/^cleancrm:\/*/i, ""); return /^\/(?!\/)[^\\\s\u0000-\u001f]*$/.test(p) && !p.startsWith("/api/") ? p : null; }
/** Haalt de code uit een QR-sticker: een link naar /inklokken?l=… op uw eigen server, of alleen de code. */
export function qrCode(tekst: string, server: string): string | null {
  const t = tekst.trim(); if (/^[A-Za-z0-9_-]{12,80}$/.test(t)) return t; const m = /^(https?:\/\/[^/]+|cleancrm:\/)\/inklokken\?(?:.*&)?l=([^&#]+)/i.exec(t); if (!m) return null;
  if (m[1].toLowerCase() !== server.toLowerCase() && !m[1].startsWith("cleancrm")) return null; try { return decodeURIComponent(m[2]); } catch { return null; }
}
export const isAppLink = (u: string, server: string) => u === server || u.startsWith(server + "/") || u.startsWith("about:") || u.startsWith("blob:" + server + "/");
/** Waar een knop onder een melding heen gaat. Alleen voor een bericht dat op akkoord wacht; al het andere opent de gewone link. */
export const knopLink = (link: string | null | undefined, knop: string) => { const id = /^\/goedkeuren\/bericht\/([\w-]+)$/.exec(link ?? "")?.[1]; return !id ? link ?? undefined : knop === "aanpassen" ? `/marketing/social/${id}` : knop === "weigeren" ? `/goedkeuren/bericht/${id}?actie=weigeren` : link!; };
/** Een verzoek van een CRM-scherm om een factuur te delen. Alleen de PDF van een factuur, en alleen vanaf uw eigen server. */
export function deelVerzoek(data: string, url: string, server: string): { pad: string; naam: string } | null { if (!url.startsWith(server + "/")) return null; try { const x = JSON.parse(data); return x?.soort === "deel" && typeof x.pad === "string" && /^\/invoices\/[\w-]{8,64}\/pdf$/.test(x.pad) ? { pad: x.pad, naam: `${String(x.naam || "Factuur").replace(/\.pdf$/i, "").slice(0, 120)}.pdf` } : null; } catch { return null; } }
