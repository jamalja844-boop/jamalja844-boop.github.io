// Zet een testscenario (tests/rit-scenarios.json) om in gebeurtenissen voor de detector. Alleen voor tests:
// synthetische, fictieve routes. backend/tests/scenario.py doet exact hetzelfde voor de Python-detector.
import type { DetectorEvent } from "./detector.ts";

type LL = [number, number];
const M = 111320;

function lerp(path: LL[], frac: number): LL {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) { const d = flat(path[i - 1], path[i]); seg.push(d); total += d; }
  let want = frac * total;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i] || i === seg.length - 1) {
      const f = seg[i] ? Math.min(1, want / seg[i]) : 1;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f];
    }
    want -= seg[i];
  }
  return path[path.length - 1];
}

function flat(a: LL, b: LL): number {
  const dy = (b[0] - a[0]) * M, dx = (b[1] - a[1]) * M * Math.cos(a[0] * Math.PI / 180);
  return Math.sqrt(dx * dx + dy * dy);
}

function jitter(p: LL, k: number, j: number): LL {
  const dx = ((k * 37) % 11 - 5) * j / 5, dy = ((k * 53) % 13 - 6) * j / 6;
  return [p[0] + dy / M, p[1] + dx / (M * Math.cos(p[0] * Math.PI / 180))];
}

export function expand(sc: any): DetectorEvent[] {
  const I = sc.interval_s * 1000;
  let t = Date.parse(sc.start);
  let pos: LL = sc.script[0].park.at;
  let k = 0;
  const ev: DetectorEvent[] = [];
  for (const item of sc.script) {
    const [kind, a] = Object.entries(item)[0] as [string, any];
    if (kind === "bt") ev.push({ type: "bt", t, connected: a.connected, vehicleId: a.vehicle });
    else if (kind === "activity") ev.push({ type: "activity", t, kind: a });
    else if (kind === "park" || kind === "noise") {
      if (a.at) pos = a.at;
      const n = Math.round(a.min * 60000 / I);
      for (let i = 0; i < n; i++) {
        t += I; k++;
        if (kind === "noise" && a.outliers && k % 5 === 0) {
          const o = jitter([pos[0] + 500 / M, pos[1]], k, 50);
          ev.push({ type: "loc", t, lat: o[0], lon: o[1], acc: 250, speed: null });
        } else {
          const p = jitter(pos, k, kind === "noise" ? a.jitter : 6);
          ev.push({ type: "loc", t, lat: p[0], lon: p[1], acc: a.acc ?? 8, speed: kind === "noise" ? null : 0 });
        }
        ev.push({ type: "tick", t });
      }
    } else if (kind === "drive" || kind === "walk") {
      const path: LL[] = [pos, ...(a.via || []), a.to];
      let total = 0;
      for (let i = 1; i < path.length; i++) total += flat(path[i - 1], path[i]);
      const n = Math.round(a.min * 60000 / I);
      const speed = total / (a.min * 60);
      for (let i = 1; i <= n; i++) {
        t += I; k++;
        const p = lerp(path, i / n);
        ev.push({ type: "loc", t, lat: p[0], lon: p[1], acc: 8, speed: a.nospeed ? null : speed });
      }
      pos = a.to;
    } else if (kind === "gap") {
      const n = Math.round(a.min * 60000 / I);
      for (let i = 0; i < n; i++) { t += I; ev.push({ type: "tick", t }); }
      if (a.to) pos = a.to;
    }
  }
  return ev;
}
