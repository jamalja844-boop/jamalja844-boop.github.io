// node --test src/auto/*.test.ts — de app-engine met nagebootste opslag/server (alleen fictieve testroutes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_CONFIG } from "./detector.ts";
import { AutoEngine, hm, type KV, type ServerConfig } from "./engine.ts";
import { expand } from "./scenario.ts";

const scenarios: any[] = JSON.parse(readFileSync(new URL("../../../tests/rit-scenarios.json", import.meta.url), "utf8"));
const sc = (name: string) => scenarios.find((s) => s.name.startsWith(name));

function memKV(): KV & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), del: (k) => void m.delete(k) };
}

function server(opts: { reject?: (body: any) => string | null } = {}) {
  const calls: { path: string; body: any }[] = [];
  const seen = new Map<string, any>();
  let offline = false;
  let nextTrip = 1;
  const api = async (path: string, body?: any) => {
    if (offline) { const e: any = new Error("offline"); e.status = 0; throw e; }
    calls.push({ path, body });
    if (path === "/api/me/tijd/status") return { gekoppeld: true, ingeklokt: false };
    if (path === "/api/me/auto/events") {
      if (seen.has(body.client_id)) return { ...seen.get(body.client_id), dubbel: true };
      const why = opts.reject?.(body);
      if (why) { const e: any = new Error(why); e.status = 409; throw e; }
      const r = body.kind === "start" ? { trip_id: nextTrip++ } : { trip_id: nextTrip - 1, ...(body.kind === "end" && body.lat > 52.06 && body.lat < 52.08 ? { inklokken: { location_id: 9, naam: "Klant Utrecht" } } : {}) };
      seen.set(body.client_id, r);
      return r;
    }
    return { ok: true };
  };
  return { api, calls, setOffline: (v: boolean) => { offline = v; }, events: () => calls.filter((c) => c.path === "/api/me/auto/events").map((c) => c.body) };
}

function cfgFor(s: any, extra: Partial<ServerConfig> = {}): ServerConfig {
  return {
    toegestaan: true, aan: true, inklok_vraag: true, live_dashboard: true,
    config: { ...DEFAULT_CONFIG, ...s.config }, vast_voertuig: s.defaultVehicleId,
    voertuigen: [{ id: 1, kenteken: "T-001-X", naam: "Testauto", koppelingen: [{ soort: "bluetooth", id: "AA:BB:CC:00:00:01" }] },
                 { id: 2, kenteken: "T-002-X", naam: "Testbus", koppelingen: [{ soort: "bluetooth", id: "AA:BB:CC:00:00:02" }] }],
    plaatsen: s.places.map((p: any) => ({ id: p.id, naam: p.name, lat: p.lat, lon: p.lon, straal: p.radius })),
    ...extra,
  };
}

async function drive(name: string, o: { offline?: boolean; restartAt?: number; private?: boolean; flushEvery?: number; cfg?: Partial<ServerConfig>;
                                         reject?: (b: any) => string | null; answer?: (e: AutoEngine) => void } = {}) {
  const s = sc(name);
  const kv = memKV();
  const srv = server({ reject: o.reject });
  let now = new Date(s.start).getTime();
  const notes: string[] = [];
  const mk = () => { const e = new AutoEngine(kv, srv.api, (n) => notes.push(n.title), () => now); e.setConfig(cfgFor(s, o.cfg)); return e; };
  let eng = mk();
  if (o.private) assert.equal(eng.setPrivate(true), null);
  srv.setOffline(!!o.offline);
  const evs = expand(s);
  for (let i = 0; i < evs.length; i++) {
    const ev = evs[i];
    now = ev.t;
    eng.feed(ev);
    o.answer?.(eng);
    if (o.restartAt && i === Math.floor(evs.length * o.restartAt)) { eng = mk(); eng.resume(); } // app herstart, toestand uit opslag
    if (!o.offline && i % (o.flushEvery || 6) === 0) await eng.flush();
  }
  srv.setOffline(false);
  await eng.flush();
  await eng.flush();
  return { eng, srv, notes, kv };
}

test("praktijkvoorbeeld online: twee ritten, juiste tijden, punten en live-status", async () => {
  const { srv, eng, notes } = await drive("praktijkvoorbeeld");
  const ev = srv.events();
  assert.deepEqual(ev.map((e) => e.kind), ["start", "end", "start", "end"]);
  assert.deepEqual(ev.map((e) => hm(e.at)), ["08:00", "08:30", "09:30", "10:15"]);
  assert.equal(ev[0].vehicle_id, 1);
  assert.equal(ev[3].temp_stops, 1);
  assert.ok(srv.calls.some((c) => c.path === "/api/me/trips/points" && c.body.points.length > 0));
  assert.ok(srv.calls.some((c) => c.path === "/api/me/auto/live" && c.body.status === "onderweg" && c.body.lat != null));
  assert.equal(eng.s.outbox.length, 0);
  assert.ok(notes.includes("Rit gestart") && notes.includes("Rit opgeslagen") && notes.includes("Inklokken bij Klant Utrecht?"));
  assert.ok(eng.s.questions.length === 0 || eng.s.questions.every((q) => q.code !== "kies_voertuig"));
});

test("offline + herstart van de app: alles precies één keer, in volgorde, met de oorspronkelijke tijden", async () => {
  const { srv, eng } = await drive("praktijkvoorbeeld", { offline: true, restartAt: 0.45 });
  const ev = srv.events();
  assert.deepEqual(ev.map((e) => e.kind), ["start", "end", "start", "end"]);
  assert.deepEqual(ev.map((e) => hm(e.at)), ["08:00", "08:30", "09:30", "10:15"]);
  assert.equal(new Set(ev.map((e) => e.client_id)).size, 4);
  assert.ok(ev[1].points.length > 50 && ev[3].points.length > 50, "punten gaan mee met het einde van de rit");
  const before = srv.events().length;
  await eng.flush();
  assert.equal(srv.events().length, before, "niets dubbel verzonden");
});

test("privé-modus: geen route, geen positie, privé-vlag naar de server", async () => {
  const { srv } = await drive("praktijkvoorbeeld", { private: true });
  const ev = srv.events();
  assert.equal(ev.length, 4);
  assert.ok(ev.filter((e) => e.kind === "start").every((e) => e.private === true));
  assert.ok(ev.filter((e) => e.kind === "end").every((e) => e.points.length === 0));
  assert.ok(!srv.calls.some((c) => c.path === "/api/me/trips/points"));
  assert.ok(!srv.calls.some((c) => c.path === "/api/me/auto/live"));
  assert.ok(!srv.calls.some((c) => c.path === "/api/me/tijd/status"));
});

test("te korte verplaatsing offline: start wordt nooit verzonden", async () => {
  const { srv, eng } = await drive("te korte", { offline: true });
  assert.deepEqual(srv.events(), []);
  assert.equal(eng.s.outbox.length, 0);
});

test("onbekend voertuig: rit wacht op de keuze van de bestuurder", async () => {
  let asked = false;
  const { srv } = await drive("praktijkvoorbeeld", {
    cfg: { vast_voertuig: null },
    answer: (e) => { if (!asked && e.s.questions.some((q) => q.code === "kies_voertuig")) { asked = true; assert.equal(e.answer("kies_voertuig", 99), "Kies een voertuig uit de lijst"); } },
  });
  // zonder antwoord wordt niets verzonden
  assert.ok(asked);
  assert.deepEqual(srv.events(), []);
  let n = 0;
  const r = await drive("praktijkvoorbeeld", { cfg: { vast_voertuig: null }, answer: (e) => { if (e.s.questions.some((q) => q.code === "kies_voertuig")) { n++; e.answer("kies_voertuig", 2); } } });
  assert.ok(n >= 1);
  assert.deepEqual(r.srv.events().filter((e) => e.kind === "start").map((e) => e.vehicle_id), [2, 2]);
});

test("auto-Bluetooth: alleen bekende auto's tellen, koptelefoon niet", () => {
  const s = sc("praktijkvoorbeeld");
  const e = new AutoEngine(memKV(), async () => ({}), () => {}, () => new Date(s.start).getTime());
  e.setConfig(cfgFor(s));
  assert.equal(e.car(true, ["11:22:33:44:55:66"]), null);
  assert.equal(e.s.det.bt, null);
  assert.equal(e.car(true, ["aa:bb:cc:00:00:02"]), 2);
  assert.equal(e.s.det.bt?.vehicleId, 2);
  e.car(false, ["aa:bb:cc:00:00:02"]);
  assert.equal(e.s.det.bt?.connected, false);
});

test("server weigert de start: het einde van die rit wordt niet verstuurd, bestuurder krijgt een melding", async () => {
  const { srv, notes, eng } = await drive("praktijkvoorbeeld", { reject: (b) => (b.kind === "start" && hm(b.at) === "08:00" ? "Buiten de registratietijden" : null) });
  const ev = srv.events();
  assert.deepEqual(ev.map((e) => `${e.kind} ${hm(e.at)}`), ["start 08:00", "start 09:30", "end 10:15"]); // 08:00 geweigerd, het bijbehorende einde niet verstuurd
  assert.ok(notes.includes("Automatische rit niet opgeslagen"));
  assert.equal(eng.s.outbox.length, 0);
});

test("uitgeschakeld of geen toestemming: niets wordt bijgehouden", () => {
  const s = sc("praktijkvoorbeeld");
  const e = new AutoEngine(memKV(), async () => ({}), () => {}, () => 0);
  e.setConfig(cfgFor(s, { aan: false }));
  for (const ev of expand(s)) e.feed(ev);
  assert.equal(e.s.outbox.length, 0);
  assert.equal(e.s.det.anchor, null);
});

test("rijdt u? alleen GPS zonder sensor: pas na 'ja' wordt het een rit (met bevestigvraag)", async () => {
  let said = false;
  const { srv } = await drive("alleen GPS", { answer: (e) => { if (!said && e.s.questions.some((q) => q.code === "rijdt_u")) { said = true; e.answer("rijdt_u", true); } } });
  assert.ok(said);
  const st = srv.events().filter((e) => e.kind === "start");
  assert.equal(st.length, 1);
  assert.ok(st[0].warnings.includes("vervoermiddel_bevestigen"));
});

test("uitloggen zonder verbinding: gewiste wachtrij komt niet onder een ander account terecht", async () => {
  const { srv, eng } = await drive("praktijkvoorbeeld", { reject: () => { const e: any = new Error("sessie"); throw Object.assign(e, { status: 401 }); } });
  assert.ok(eng.s.outbox.length > 0); // verlopen sessie: ritten blijven bewaard
  const n = eng.s.outbox.length;
  eng.discardQueue();
  assert.equal(eng.s.outbox.length, 0);
  const before = srv.calls.length;
  await eng.flush();
  assert.equal(srv.calls.length, before);
  assert.ok(n > 0);
});
