// Ritdetectie: een pure, deterministische toestandsmachine. Hij krijgt gebeurtenissen (GPS-positie, Bluetooth van
// de auto, bewegingsactiviteit van het toestel, timer) met hun EIGEN tijdstip en geeft acties terug (rit starten,
// rit beëindigen, status). Omdat alles op het tijdstip van de gebeurtenis rekent, klopt de aankomsttijd ook als het
// besturingssysteem de app een tijd heeft stilgelegd: de rit eindigt op het moment dat de auto stilstond.
//
// Dezelfde regels staan in backend/app/detector.py (voor GPS-boxen); beide worden getest met tests/scenarios.json.
// Geen DOM, geen imports: dit bestand draait in de app, in de browser en direct in Node (tests).

export type ActivityKind = "automotive" | "walking" | "running" | "cycling" | "still" | "unknown";

export type DetectorConfig = {
  stilstand_minuten: number;          // stilstand waarna een rit eindigt (geen bekende locatie)
  klant_stilstand_minuten: number;    // stilstand bij een bekende locatie (klant, kantoor …)
  klant_stilstand_bt_minuten: number; // idem, maar de auto-Bluetooth is nog verbonden (motor/radio aan)
  stilstand_bt_minuten: number;       // stilstand onderweg terwijl de auto-Bluetooth verbonden blijft (file)
  geparkeerd_minuten: number;         // na Bluetooth los / lopen: zoveel minuten stilstand = geparkeerd
  start_snelheid_kmh: number;         // snelheid die als rijden telt
  start_afstand_m: number;            // afstand vanaf de parkeerplek voordat een rit kan starten
  stop_snelheid_kmh: number;          // onder deze snelheid staat de auto stil
  stop_straal_m: number;              // binnen deze straal geldt de auto als stilstaand (GPS-ruis)
  min_rit_km: number;                 // kortere ritten (bv. verplaatsen op het terrein) worden niet bewaard
  geofence_straal_m: number;          // standaard straal van een bekende locatie
  max_nauwkeurigheid_m: number;       // onnauwkeurigere posities tellen niet mee voor beweging/afstand
  gps_verlies_seconden: number;       // zo lang geen bruikbare positie = GPS kwijt (parkeergarage, tunnel)
  max_lopen_kmh: number;              // gemiddeld langzamer dan dit = lopen
  gps_start_kmh: number;              // alleen GPS (geen sensor): pas boven deze snelheid (2x achter elkaar)
  ov_max_kmh: number;                 // sneller dan dit is waarschijnlijk trein: rit laten bevestigen
  sensor_vereist: boolean;            // start alleen met auto-Bluetooth, CarPlay/Android Auto, rij-activiteit of GPS-box
  registratietijden: { dagen: number[]; van: string; tot: string }; // 1 = maandag … 7 = zondag; Europe/Amsterdam
  tijdzone: string;
};

export const DEFAULT_CONFIG: DetectorConfig = {
  stilstand_minuten: 10, klant_stilstand_minuten: 2, klant_stilstand_bt_minuten: 4, stilstand_bt_minuten: 20,
  geparkeerd_minuten: 1, start_snelheid_kmh: 20, start_afstand_m: 250, stop_snelheid_kmh: 5, stop_straal_m: 60,
  min_rit_km: 0.5, geofence_straal_m: 100, max_nauwkeurigheid_m: 60, gps_verlies_seconden: 90, max_lopen_kmh: 7,
  gps_start_kmh: 35, ov_max_kmh: 150, sensor_vereist: true,
  registratietijden: { dagen: [1, 2, 3, 4, 5], van: "06:00", tot: "20:00" }, tijdzone: "Europe/Amsterdam",
};

export type Place = { id: number; lat: number; lon: number; radius?: number | null; name?: string };

export type DetectorContext = {
  places: Place[];
  defaultVehicleId: number | null; // vast voertuig van de bestuurder
  hardware?: boolean;              // gebeurtenissen komen van een GPS-box in de auto zelf
};

export type DetectorEvent =
  | { type: "loc"; t: number; lat: number; lon: number; acc?: number | null; speed?: number | null }
  | { type: "bt"; t: number; connected: boolean; vehicleId: number | null }
  | { type: "activity"; t: number; kind: ActivityKind }
  | { type: "tick"; t: number };

export type Status = "wacht" | "onderweg" | "tijdelijk_gestopt" | "bij_klant" | "geparkeerd" | "probleem" | "buiten_tijd";

export type Action =
  | { type: "start"; at: number; lat: number; lon: number; vehicleId: number | null; via: string; warnings: string[] }
  | { type: "point"; t: number; lat: number; lon: number; acc: number | null; speed: number | null }
  | { type: "end"; at: number; lat: number; lon: number; distKm: number; placeId: number | null; reason: string;
      tempStops: number; tempStopMin: number; maxKmh: number; warnings: string[] }
  | { type: "discard"; at: number; reason: string; distKm: number }
  | { type: "status"; status: Status; t: number; placeId?: number | null }
  | { type: "prompt"; code: "rijdt_u" | "kies_voertuig" | "gps_kwijt"; t: number };

type Fix = { t: number; lat: number; lon: number; speed: number | null; acc: number | null };

export type DetectorState = {
  phase: "idle" | "driving" | "paused";
  anchor: Fix | null;           // laatste stilstaande positie (idle) = vertrekpunt van de volgende rit
  last: Fix | null;             // laatste bruikbare positie
  bt: { connected: boolean; vehicleId: number | null; t: number } | null;
  activity: { kind: ActivityKind; t: number } | null;
  trip: null | {
    startT: number; startLat: number; startLon: number; vehicleId: number | null; via: string;
    distM: number; maxKmh: number; tempStops: number; tempStopMs: number; warnings: string[];
    pause: Fix | null; parkedT: number | null; gpsLost: boolean;
  };
  status: Status;
  statusPlace: number | null;
  fastNoSensor: number;         // aantal snelle posities zonder sensor (voor 'rijdt u?')
  prompted: boolean;
};

export function initialState(): DetectorState {
  return { phase: "idle", anchor: null, last: null, bt: null, activity: null, trip: null, status: "wacht",
           statusPlace: null, fastNoSensor: 0, prompted: false };
}

// ------------------------------------------------------------------ hulpfuncties
export function distM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = 6371008.8, rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad, dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

const fmtCache: Record<string, Intl.DateTimeFormat> = {};
function localParts(t: number, tz: string): { day: number; minutes: number } {
  const f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
  const parts = f.formatToParts(new Date(t));
  const get = (k: string) => parts.find((p) => p.type === k)?.value || "";
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")) + 1;
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return (h || 0) * 60 + (m || 0); };

export function inRegistrationWindow(t: number, cfg: DetectorConfig): boolean {
  const w = cfg.registratietijden;
  if (!w || !w.dagen?.length) return false;
  const { day, minutes } = localParts(t, cfg.tijdzone);
  return w.dagen.includes(day) && minutes >= hm(w.van) && minutes < hm(w.tot);
}

/** Dichtstbijzijnde bekende locatie waarbinnen de positie ligt (voor de 2-minutenregel; de server kiest definitief). */
export function placeAt(lat: number, lon: number, ctx: DetectorContext, cfg: DetectorConfig): Place | null {
  let best: Place | null = null, bestD = Infinity;
  for (const p of ctx.places) {
    const d = distM(lat, lon, p.lat, p.lon);
    if (d <= (p.radius || cfg.geofence_straal_m) && d < bestD) { best = p; bestD = d; }
  }
  return best;
}

// ------------------------------------------------------------------ de machine
export function step(state: DetectorState, ev: DetectorEvent, ctx: DetectorContext, cfg: DetectorConfig): { state: DetectorState; actions: Action[] } {
  const s: DetectorState = JSON.parse(JSON.stringify(state));
  const out: Action[] = [];
  const setStatus = (st: Status, t: number, placeId: number | null = null) => {
    if (s.status !== st || s.statusPlace !== placeId) { s.status = st; s.statusPlace = placeId; out.push({ type: "status", status: st, t, placeId }); }
  };

  if (ev.type === "bt") {
    const prevVehicle = s.bt?.connected ? s.bt.vehicleId : null;
    s.bt = { connected: ev.connected, vehicleId: ev.vehicleId, t: ev.t };
    if (s.trip && s.phase === "paused" && ev.connected && ev.vehicleId != null && s.trip.vehicleId != null && ev.vehicleId !== s.trip.vehicleId) {
      // overgestapt in een andere auto: de vorige rit eindigde toen de eerste auto stilstond
      finish(s, out, ctx, cfg, "ander_voertuig");
    } else if (s.trip && ev.connected && ev.vehicleId === s.trip.vehicleId) {
      s.trip.parkedT = null; // weer verbonden (korte storing of motor weer aan)
    } else if (s.trip && !ev.connected && prevVehicle != null && prevVehicle === s.trip.vehicleId && s.phase === "paused") {
      s.trip.parkedT = s.trip.parkedT ?? ev.t;
    }
    checkPause(s, out, ev.t, ctx, cfg);
    return { state: s, actions: out };
  }

  if (ev.type === "activity") {
    s.activity = { kind: ev.kind, t: ev.t };
    if (s.trip && s.phase === "paused" && (ev.kind === "walking" || ev.kind === "running") && ev.t >= (s.trip.pause?.t ?? 0)) {
      s.trip.parkedT = s.trip.parkedT ?? ev.t;
    }
    checkPause(s, out, ev.t, ctx, cfg);
    return { state: s, actions: out };
  }

  if (ev.type === "tick") {
    tick(s, out, ev.t, ctx, cfg, setStatus);
    return { state: s, actions: out };
  }

  // ---- positie
  const acc = ev.acc ?? null;
  if (acc != null && acc > cfg.max_nauwkeurigheid_m) {
    tick(s, out, ev.t, ctx, cfg, setStatus); // onbruikbare positie telt alleen als tijdsverloop
    return { state: s, actions: out };
  }
  if (s.last && ev.t <= s.last.t) return { state: s, actions: out }; // dubbel of oude positie
  const prev = s.last;
  let speed = ev.speed != null && ev.speed >= 0 ? ev.speed : null;
  if (speed == null && prev) {
    // geen snelheid van het toestel: afleiden uit afstand en tijd, maar alleen de beweging BUITEN de nauwkeurigheid telt
    const d = distM(prev.lat, prev.lon, ev.lat, ev.lon) - ((prev.acc ?? 10) + (acc ?? 10));
    speed = Math.max(0, d) / Math.max(1, (ev.t - prev.t) / 1000);
  }
  const fix: Fix = { t: ev.t, lat: ev.lat, lon: ev.lon, speed, acc };
  const kmh = (speed ?? 0) * 3.6;

  if (s.phase === "idle") {
    idleFix(s, out, fix, kmh, ctx, cfg, setStatus);
  } else if (s.trip) {
    const tr = s.trip;
    tr.gpsLost = false; // GPS weer bruikbaar (na tunnel of garage)
    if (s.phase === "driving") {
      if (prev) {
        const d = distM(prev.lat, prev.lon, fix.lat, fix.lon);
        if (d > Math.max(5, (acc ?? 10) * 0.5)) tr.distM += d;
      }
      tr.maxKmh = Math.max(tr.maxKmh, kmh);
      out.push({ type: "point", t: fix.t, lat: fix.lat, lon: fix.lon, acc, speed });
      if (kmh < cfg.stop_snelheid_kmh) {
        s.phase = "paused";
        tr.pause = { ...fix };
        tr.parkedT = s.bt && !s.bt.connected && s.bt.t >= fix.t - 60000 && tr.via === "bluetooth" ? s.bt.t : null;
      }
      setStatus(s.phase === "paused" ? "tijdelijk_gestopt" : "onderweg", fix.t);
    } else if (s.phase === "paused" && tr.pause) {
      const d = distM(tr.pause.lat, tr.pause.lon, fix.lat, fix.lon);
      const limit = pauseLimitMs(s, ctx, cfg);
      if (fix.t - tr.pause.t >= limit) {
        // de stilstand was al lang genoeg: rit beëindigen op het moment van stilstaan, daarna deze positie opnieuw bekijken
        finish(s, out, ctx, cfg, tr.parkedT != null ? "geparkeerd" : "stilstand");
        idleFix(s, out, fix, kmh, ctx, cfg, setStatus);
      } else if (d > Math.max(cfg.stop_straal_m, (acc ?? 0) * 1.5) && kmh >= cfg.stop_snelheid_kmh) {
        // verder gereden: het was een tijdelijke stop (stoplicht, file, spoorwegovergang)
        tr.tempStops += 1;
        tr.tempStopMs += fix.t - tr.pause.t;
        tr.distM += d;
        tr.pause = null; tr.parkedT = null;
        s.phase = "driving";
        tr.maxKmh = Math.max(tr.maxKmh, kmh);
        out.push({ type: "point", t: fix.t, lat: fix.lat, lon: fix.lon, acc, speed });
        setStatus("onderweg", fix.t);
      } else {
        const p = placeAt(tr.pause.lat, tr.pause.lon, ctx, cfg);
        setStatus(p ? "bij_klant" : "tijdelijk_gestopt", fix.t, p ? p.id : null);
      }
    }
  }
  s.last = fix;
  checkPause(s, out, fix.t, ctx, cfg);
  return { state: s, actions: out };
}

function sensorVia(s: DetectorState, ctx: DetectorContext, t: number): { via: string; vehicleId: number | null } | null {
  if (ctx.hardware) return { via: "gps-box", vehicleId: ctx.defaultVehicleId };
  if (s.bt?.connected && s.bt.vehicleId != null) return { via: "bluetooth", vehicleId: s.bt.vehicleId };
  if (s.activity && s.activity.kind === "automotive" && t - s.activity.t < 5 * 60000) return { via: "activiteit", vehicleId: ctx.defaultVehicleId };
  return null;
}

function idleFix(s: DetectorState, out: Action[], fix: Fix, kmh: number, ctx: DetectorContext, cfg: DetectorConfig,
                 setStatus: (st: Status, t: number, p?: number | null) => void) {
  const inWindow = inRegistrationWindow(fix.t, cfg);
  if (!inWindow) {
    // buiten de afgesproken registratietijden: niets bijhouden, ook geen parkeerplek
    s.anchor = null; s.fastNoSensor = 0; s.prompted = false;
    setStatus("buiten_tijd", fix.t);
    return;
  }
  if (!s.anchor) { s.anchor = { ...fix }; return; }
  const d = distM(s.anchor.lat, s.anchor.lon, fix.lat, fix.lon);
  if (d <= Math.max(cfg.stop_straal_m, (fix.acc ?? 0) * 1.5)) {
    s.anchor.t = fix.t; // nog steeds op de parkeerplek: vertrektijd schuift mee
    s.fastNoSensor = 0;
    if (s.status === "buiten_tijd") setStatus("wacht", fix.t);
    return;
  }
  if (d < cfg.start_afstand_m && kmh < cfg.start_snelheid_kmh) return; // nog te weinig bewogen om te beslissen
  const avgKmh = d / Math.max(1, (fix.t - s.anchor.t) / 1000) * 3.6;
  const walking = avgKmh <= cfg.max_lopen_kmh && kmh <= cfg.max_lopen_kmh * 1.5;
  const act = s.activity && fix.t - s.activity.t < 5 * 60000 ? s.activity.kind : "unknown";
  const sensor = sensorVia(s, ctx, fix.t);
  const humanPowered = (act === "walking" || act === "running" || act === "cycling") && !(sensor && sensor.via !== "activiteit");
  if (walking || humanPowered) {
    // lopen of fietsen: geen autorit; het nieuwe punt is de nieuwe uitgangspositie
    s.anchor = { ...fix }; s.fastNoSensor = 0;
    return;
  }
  let start = sensor && (kmh >= cfg.start_snelheid_kmh || avgKmh > cfg.max_lopen_kmh * 2 || d >= cfg.start_afstand_m);
  let via = sensor?.via || "gps";
  let vehicleId = sensor?.vehicleId ?? null;
  if (!sensor) {
    if (kmh >= cfg.gps_start_kmh) s.fastNoSensor += 1; else s.fastNoSensor = 0;
    if (!cfg.sensor_vereist && s.fastNoSensor >= 2) { start = true; via = "gps"; vehicleId = ctx.defaultVehicleId; }
    else if (cfg.sensor_vereist && s.fastNoSensor >= 2 && !s.prompted) { s.prompted = true; out.push({ type: "prompt", code: "rijdt_u", t: fix.t }); }
  }
  if (!start) return;
  const a = s.anchor;
  const warnings: string[] = [];
  if (via === "activiteit" || via === "gps") warnings.push("vervoermiddel_bevestigen");
  if (vehicleId == null) { warnings.push("voertuig_onbekend"); out.push({ type: "prompt", code: "kies_voertuig", t: fix.t }); }
  s.trip = { startT: a.t, startLat: a.lat, startLon: a.lon, vehicleId, via, distM: d, maxKmh: kmh, tempStops: 0, tempStopMs: 0,
             warnings, pause: null, parkedT: null, gpsLost: false };
  s.phase = "driving"; s.fastNoSensor = 0; s.prompted = false; s.anchor = null;
  out.push({ type: "start", at: a.t, lat: a.lat, lon: a.lon, vehicleId, via, warnings: [...warnings] });
  out.push({ type: "point", t: a.t, lat: a.lat, lon: a.lon, acc: a.acc, speed: 0 });
  out.push({ type: "point", t: fix.t, lat: fix.lat, lon: fix.lon, acc: fix.acc, speed: fix.speed });
  setStatus("onderweg", fix.t);
}

function pauseLimitMs(s: DetectorState, ctx: DetectorContext, cfg: DetectorConfig): number {
  const tr = s.trip!;
  const p = tr.pause!;
  const place = placeAt(p.lat, p.lon, ctx, cfg);
  const btOn = !!(s.bt?.connected && tr.vehicleId != null && s.bt.vehicleId === tr.vehicleId);
  let limit = place ? (btOn ? cfg.klant_stilstand_bt_minuten : cfg.klant_stilstand_minuten)
                    : (btOn ? Math.max(cfg.stilstand_bt_minuten, cfg.stilstand_minuten) : cfg.stilstand_minuten);
  limit *= 60000;
  if (tr.parkedT != null) limit = Math.min(limit, Math.max(0, tr.parkedT - p.t) + cfg.geparkeerd_minuten * 60000);
  return limit;
}

function checkPause(s: DetectorState, out: Action[], t: number, ctx: DetectorContext, cfg: DetectorConfig) {
  if (s.phase !== "paused" || !s.trip?.pause) return;
  if (t - s.trip.pause.t >= pauseLimitMs(s, ctx, cfg)) finish(s, out, ctx, cfg, s.trip.parkedT != null ? "geparkeerd" : "stilstand");
}

function tick(s: DetectorState, out: Action[], t: number, ctx: DetectorContext, cfg: DetectorConfig,
              setStatus: (st: Status, t: number, p?: number | null) => void) {
  if (s.phase === "driving" && s.trip && s.last && t - s.last.t > cfg.gps_verlies_seconden * 1000) {
    const tr = s.trip;
    if (!tr.gpsLost) { tr.gpsLost = true; tr.warnings.push("gps_kwijt"); out.push({ type: "prompt", code: "gps_kwijt", t }); }
    const lastKmh = (s.last.speed ?? 0) * 3.6;
    // langzaam rijden en dan geen GPS meer: vrijwel zeker een parkeergarage of overdekte plek; lang geen GPS: idem
    if (lastKmh < 30 || t - s.last.t > (cfg.stilstand_minuten * 60 + cfg.gps_verlies_seconden) * 1000) {
      s.phase = "paused"; tr.pause = { ...s.last };
    }
    setStatus("probleem", t);
  }
  checkPause(s, out, t, ctx, cfg);
  if (s.phase === "idle" && s.status !== "buiten_tijd" && !inRegistrationWindow(t, cfg)) { s.anchor = null; setStatus("buiten_tijd", t); }
}

function finish(s: DetectorState, out: Action[], ctx: DetectorContext, cfg: DetectorConfig, reason: string) {
  const tr = s.trip!;
  const p = tr.pause || s.last!;
  const distKm = Math.round(tr.distM) / 1000;
  if (distKm < cfg.min_rit_km) {
    out.push({ type: "discard", at: p.t, reason: "te_kort", distKm });
  } else {
    const place = placeAt(p.lat, p.lon, ctx, cfg);
    const warnings = [...tr.warnings];
    if (tr.maxKmh > cfg.ov_max_kmh && !warnings.includes("vervoermiddel_bevestigen")) warnings.push("vervoermiddel_bevestigen");
    out.push({ type: "end", at: p.t, lat: p.lat, lon: p.lon, distKm, placeId: place ? place.id : null, reason,
               tempStops: tr.tempStops, tempStopMin: Math.round(tr.tempStopMs / 60000), maxKmh: Math.round(tr.maxKmh), warnings });
  }
  const place = placeAt(p.lat, p.lon, ctx, cfg);
  s.trip = null; s.phase = "idle";
  // vertrekpunt van de volgende rit: deze plek, met het laatste moment dat de auto hier nog stond
  const still = s.last && s.last.t > p.t && distM(p.lat, p.lon, s.last.lat, s.last.lon) <= Math.max(cfg.stop_straal_m, (s.last.acc ?? 0) * 1.5);
  s.anchor = { ...p, t: still ? s.last!.t : p.t };
  s.status = place ? "bij_klant" : "geparkeerd"; s.statusPlace = place ? place.id : null;
  out.push({ type: "status", status: s.status, t: p.t, placeId: s.statusPlace });
}

/** Handig voor tests en herstel: een reeks gebeurtenissen in volgorde verwerken. */
export function run(events: DetectorEvent[], ctx: DetectorContext, cfg: DetectorConfig = DEFAULT_CONFIG, state = initialState()) {
  const actions: Action[] = [];
  for (const ev of [...events].sort((a, b) => a.t - b.t)) {
    const r = step(state, ev, ctx, cfg);
    state = r.state; actions.push(...r.actions);
  }
  return { state, actions };
}
