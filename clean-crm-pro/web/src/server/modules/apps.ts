import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { dataDir } from "../files";
import { notFound, route } from "../http";

/**
 * De Windows-app en de Android-app staan op de eigen server: om te downloaden en om zichzelf bij te werken.
 * De bestanden bevatten geen bedrijfsgegevens. Alleen deze namen worden geserveerd; de serverbeheerder plaatst ze met `cleancrm apps`.
 */
const SOORT = { windows: { map: "windows", naam: /^CLEAN-CRM-PRO-Setup-(\d+\.\d+\.\d+)\.exe$/, ook: /^(latest\.yml|CLEAN-CRM-PRO-Setup-\d+\.\d+\.\d+\.exe\.blockmap)$/, mime: "application/vnd.microsoft.portable-executable" }, android: { map: "android", naam: /^CLEAN-CRM-PRO-(\d+\.\d+\.\d+)\.apk$/, ook: /^$/, mime: "application/vnd.android.package-archive" } } as const; type S = keyof typeof SOORT;
const map = (s: S) => join(dataDir(), "apps", SOORT[s].map), hoger = (a: string, b: string) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]; };
async function nieuwste(s: S) { const l = (await readdir(map(s)).catch(() => [])).flatMap((n) => { const m = SOORT[s].naam.exec(n); return m ? [{ name: n, version: m[1] }] : []; }).sort((a, b) => hoger(a.version, b.version))[0]; if (!l) return null; const f = await stat(join(map(s), l.name)); return { ...l, size: f.size, at: f.mtime, url: `/api/v1/apps/${s}/${l.name}` }; }
route("GET", "/apps", "auth", async () => ({ windows: await nieuwste("windows"), android: await nieuwste("android") }), "Beschikbare apps om te downloaden");
route("GET", "/apps/:soort/:bestand", "public", async (c) => {
  const s = SOORT[c.params.soort as S], n = c.params.bestand; if (!s || !(s.naam.test(n) || s.ook.test(n))) throw notFound("Onbekend bestand"); const p = join(map(c.params.soort as S), n), f = await stat(p).catch(() => null); if (!f?.isFile()) throw notFound("Dit bestand staat niet op de server");
  const h: Record<string, string> = { "content-type": s.naam.test(n) ? s.mime : "application/octet-stream", "accept-ranges": "bytes", "x-content-type-options": "nosniff", "cache-control": n === "latest.yml" ? "no-store" : "public, max-age=3600", ...(s.naam.test(n) && { "content-disposition": `attachment; filename="${n}"` }) };
  const m = /^bytes=(\d+)-(\d*)$/.exec(c.req.headers.get("range") ?? ""), a = m ? +m[1] : 0, b = m?.[2] ? Math.min(+m[2], f.size - 1) : f.size - 1; if (m && (a > b || a >= f.size)) return new Response(null, { status: 416, headers: { "content-range": `bytes */${f.size}` } });
  return new Response(Readable.toWeb(createReadStream(p, { start: a, end: b })) as ReadableStream, { status: m ? 206 : 200, headers: { ...h, "content-length": String(b - a + 1), ...(m && { "content-range": `bytes ${a}-${b}/${f.size}` }) } });
}, "App-bestand, ook voor automatisch bijwerken");
