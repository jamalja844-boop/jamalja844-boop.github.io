import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dispatch } from "@/server/dispatch";
import { dataDir } from "@/server/files";
import { ready, user } from "./helpers";
const m = join(dataDir(), "apps", "windows"), n = "CLEAN-CRM-PRO-Setup-9.10.0.exe", haal = (p: string, h = {}) => dispatch(new Request(`http://localhost/api/v1/apps/${p}`, { headers: h }));
beforeAll(async () => { await ready(); mkdirSync(m, { recursive: true }); writeFileSync(join(m, n), Buffer.from("0123456789")); writeFileSync(join(m, "CLEAN-CRM-PRO-Setup-9.9.0.exe"), "oud"); writeFileSync(join(m, "latest.yml"), "version: 9.10.0"); writeFileSync(join(m, "geheim.txt"), "nee"); });
afterAll(() => rmSync(m, { recursive: true, force: true }));
describe("apps op de eigen server", () => {
  it("toont de nieuwste versie, alleen na inloggen", async () => { expect((await haal("")).status).toBe(401); const u = await user("MEDEWERKER", { employee: true }); const r = (await u.get("/apps")).body; expect(r.windows).toMatchObject({ version: "9.10.0", size: 10, url: `/api/v1/apps/windows/${n}` }); });
  it("levert het bestand, ook in delen voor automatisch bijwerken", async () => { let r = await haal(`windows/${n}`); expect(r.status).toBe(200); expect(await r.text()).toBe("0123456789"); r = await haal(`windows/${n}`, { range: "bytes=2-4" }); expect(r.status).toBe(206); expect(r.headers.get("content-range")).toBe("bytes 2-4/10"); expect(await r.text()).toBe("234"); expect((await haal(`windows/${n}`, { range: "bytes=50-" })).status).toBe(416); expect(await (await haal("windows/latest.yml")).text()).toContain("9.10.0"); });
  it("geeft geen andere bestanden", async () => { for (const p of ["windows/geheim.txt", "windows/..%2F..%2Ffiles", "windows/CLEAN-CRM-PRO-Setup-1.0.0.exe", "linux/latest.yml", `android/${n}`]) expect((await haal(p)).status, p).toBe(404); });
});
