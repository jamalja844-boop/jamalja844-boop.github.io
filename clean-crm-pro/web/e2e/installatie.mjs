// Proef op een verse installatie: node e2e/installatie.mjs http://127.0.0.1:3180 INSTALLATIECODE
// Doorloopt de eerste inrichting, een offerte met Word en PDF, een video via de achtergrondserver en een back-up.
import { readFileSync, writeFileSync } from "node:fs";
const [, , basis, code, uit = "."] = process.argv; const B = basis + "/api/v1"; let cookie = ""; const t0 = Date.now(); let fouten = 0;
const roep = async (method, pad, body) => { const r = await fetch(B + pad, { method, headers: { ...(body && !(body instanceof FormData) && { "content-type": "application/json" }), cookie }, body: body instanceof FormData ? body : body && JSON.stringify(body) }); const c = r.headers.getSetCookie?.() ?? []; if (c.length) cookie = c.map((x) => x.split(";")[0]).join("; "); const buf = Buffer.from(await r.arrayBuffer()); let j = null; try { j = JSON.parse(buf); } catch {} return { status: r.status, body: j, buf }; };
const eis = (naam, goed, extra = "") => { console.log(`${goed ? "goed" : "FOUT"}  ${naam}${extra ? `  ${extra}` : ""}`); if (!goed) fouten++; return goed; };
const wacht = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ww = "Proef-Installatie-2026!"; const wie = { name: "Proef Beheerder", email: "proef@crm.test", password: ww };
eis("server gezond", (await roep("GET", "/health")).body?.database === true);
eis("eerste inrichting weigert een verkeerde code", (await roep("POST", "/auth/setup", { ...wie, setupToken: "fout" })).status === 403);
let r = await roep("POST", "/auth/setup", { ...wie, setupToken: code }); eis("eerste beheerder aangemaakt", r.status === 200, r.body?.error ?? "");
eis("tweede inrichting geweigerd", (await roep("POST", "/auth/setup", { ...wie, email: "ander@crm.test", setupToken: code })).status === 400);
if (!(await roep("GET", "/auth/me")).body?.id) { r = await roep("POST", "/auth/login", { email: wie.email, password: ww }); } eis("ingelogd", (await roep("GET", "/auth/me")).status === 200);
const k = (await roep("POST", "/customers", { name: "Proefklant BV", email: "proef@klant.test", street: "Dorpsstraat 1", postcode: "3700 AA", city: "Zeist", region: "Utrecht" })).body; eis("klant opgeslagen", !!k?.id);
const q = (await roep("POST", "/quotes", { customerId: k.id, salutation: "mevrouw Jansen", text1: "Wij maken uw pand vijf keer per week schoon.", text2: "De startdatum kiezen we in overleg.", lines: [{ description: "Kantoorschoonmaak", service: "Schoonmaak", frequency: "5 keer per week", visitsPerYear: 260, hoursPerVisit: 2, rate: 31 }] })).body; eis("offerte gemaakt", !!q?.id);
r = await roep("GET", `/quotes/${q.id}/docx`); eis("Word-bestand", r.buf.subarray(0, 2).toString() === "PK", `${r.buf.length} bytes`); writeFileSync(`${uit}/proef-offerte.docx`, r.buf);
r = await roep("GET", `/quotes/${q.id}/pdf`); eis("PDF via LibreOffice", r.buf.subarray(0, 4).toString() === "%PDF", `${r.buf.length} bytes`); writeFileSync(`${uit}/proef-offerte.pdf`, r.buf);
const f = new FormData(); f.set("file", new Blob([readFileSync(new URL("../public/icon-512.png", import.meta.url))], { type: "image/png" }), "proefbeeld.png"); f.set("rights", "EIGEN"); r = await roep("POST", "/ads/assets", f); const beeld = r.body?.id ?? r.body?.[0]?.id; eis("beeld geüpload", !!beeld, r.body?.error ?? "");
const v = (await roep("POST", "/ads/videos", { service: "KANTOOR", seconds: 10, source: { kind: "FOTO" }, assetIds: [beeld] })).body; eis("video opgezet", !!v?.id, v?.error ?? ""); let s = v; if (v?.id) { r = await roep("POST", `/ads/videos/${v.id}/render`); for (let i = 0; i < 50 && !["KLAAR", "FOUT"].includes(s.status); i++) { await wacht(1500); s = (await roep("GET", `/ads/videos/${v.id}`)).body; } eis("video gemaakt door de achtergrondserver", s.status === "KLAAR", s.error ?? r.body?.error ?? ""); }
r = await roep("POST", "/backups"); eis("back-up gemaakt en teruggelezen", r.status === 200, r.body?.name ?? r.body?.error); eis("systeemstatus", (await roep("GET", "/system")).status === 200);
eis("geen testomgeving zichtbaar", (await roep("GET", "/auth/state")).body?.env === "production"); cookie = ""; eis("zonder inloggen geen gegevens", (await roep("GET", "/customers")).status === 401);
console.log(`${fouten ? `${fouten} fout(en)` : "Alles in orde"}, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(fouten ? 1 : 0);
