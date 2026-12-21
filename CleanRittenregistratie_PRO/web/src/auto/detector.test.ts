// node --test src/auto/   (Node 22.18+ voert TypeScript direct uit)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_CONFIG, initialState, step, type Action, type DetectorEvent } from "./detector.ts";
import { expand } from "./scenario.ts";

const scenarios = JSON.parse(readFileSync(new URL("../../../tests/rit-scenarios.json", import.meta.url), "utf8"));
const hhmm = (t: number) => new Intl.DateTimeFormat("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" }).format(new Date(t));

export function simulate(sc: any) {
  const cfg = { ...DEFAULT_CONFIG, ...sc.config };
  const ctx = { places: sc.places, defaultVehicleId: sc.defaultVehicleId, hardware: sc.hardware };
  let state = initialState();
  const trips: any[] = [];
  let open: any = null, discards = 0;
  const prompts: string[] = [];
  const evs: DetectorEvent[] = expand(sc);
  for (const ev of evs) {
    const r = step(state, ev, ctx, cfg);
    state = r.state;
    for (const a of r.actions as Action[]) {
      if (a.type === "start") open = { start: hhmm(a.at), via: a.via, vehicle: a.vehicleId };
      else if (a.type === "end") { trips.push({ ...open, end: hhmm(a.at), saved: hhmm(ev.t), place: a.placeId, tempStops: a.tempStops, reason: a.reason, warnings: a.warnings, km: a.distKm }); open = null; }
      else if (a.type === "discard") { discards++; open = null; }
      else if (a.type === "prompt") prompts.push(a.code);
    }
  }
  return { trips, open, discards, prompts };
}

for (const sc of scenarios) {
  test(sc.name, () => {
    const r = simulate(sc);
    const e = sc.expect;
    assert.equal(r.trips.length, e.trips.length, `aantal ritten: ${JSON.stringify(r.trips)}`);
    e.trips.forEach((x: any, i: number) => {
      const got = r.trips[i];
      for (const k of ["start", "end", "saved", "place", "tempStops", "via", "vehicle", "reason"]) {
        if (k in x) assert.deepEqual(got[k], x[k], `rit ${i + 1} ${k}: ${JSON.stringify(got)}`);
      }
      for (const w of x.warnings_include || []) assert.ok(got.warnings.includes(w), `rit ${i + 1} waarschuwing ${w}: ${JSON.stringify(got)}`);
    });
    assert.equal(r.discards, e.discards, "weggegooide ritten");
    if (e.open === false) assert.equal(r.open, null, `geen open rit: ${JSON.stringify(r.open)}`);
    for (const p of e.prompts || []) assert.ok(r.prompts.includes(p), `vraag ${p}: ${JSON.stringify(r.prompts)}`);
  });
}

test("herstel na herstart: toestand is serialiseerbaar en gaat verder", () => {
  const sc = scenarios[0];
  const cfg = { ...DEFAULT_CONFIG, ...sc.config };
  const ctx = { places: sc.places, defaultVehicleId: 1 };
  const evs = expand(sc);
  let state = initialState();
  const ends: number[] = [];
  evs.forEach((ev, i) => {
    if (i % 97 === 0) state = JSON.parse(JSON.stringify(state)); // 'app herstart': toestand uit opslag
    for (const a of step(state, ev, ctx, cfg).actions) if (a.type === "end") ends.push(a.at);
    state = step(state, ev, ctx, cfg).state;
  });
  assert.equal(ends.length, 2);
});

test("app tijdelijk stilgelegd: aankomsttijd blijft het moment van stilstaan", () => {
  const sc = scenarios[0];
  const ctx = { places: sc.places, defaultVehicleId: 1 };
  // na 08:31 levert het toestel 40 minuten niets (iOS legt de app stil); daarna weer posities
  const evs = expand(sc).filter((e) => !(e.t > Date.parse("2026-03-02T08:31:00+01:00") && e.t < Date.parse("2026-03-02T09:11:00+01:00")));
  let state = initialState();
  const ends: number[] = [];
  for (const ev of evs) { const r = step(state, ev, ctx, DEFAULT_CONFIG); state = r.state; for (const a of r.actions) if (a.type === "end") ends.push(a.at); }
  assert.equal(hhmm(ends[0]), "08:30");
});
