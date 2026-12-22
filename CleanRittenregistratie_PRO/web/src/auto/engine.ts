// Automatische rittenregistratie in de app: koppelt de detector (detector.ts) aan opslag, server en meldingen.
// - De toestand wordt na elke gebeurtenis bewaard: na een herstart of als het systeem de app stillegt gaat hij verder
//   waar hij was, en omdat alles op het tijdstip van de gebeurtenis rekent kloppen vertrek- en aankomsttijd.
// - Gebeurtenissen gaan via een wachtrij met een uniek client_id naar de server: offline verzameld, later precies één
//   keer verwerkt (de server herkent dubbele verzending). Geen dubbele ritten.
// - Privé-modus: geen route, geen positie, geen adressen naar de server (alleen tijden en km).
// - Geen DOM, geen Capacitor: alles wat het toestel doet komt via 'deps' binnen, zodat dit ook in Node te testen is.
import { DEFAULT_CONFIG, initialState, step, type Action, type DetectorConfig, type DetectorContext, type DetectorEvent,
         type DetectorState, type Status } from "./detector.ts";

export type KV = { get(k: string): string | null; set(k: string, v: string): void; del(k: string): void };
/** api(path, body?) — zonder body = GET. Gooit een fout met .status (0 = geen verbinding). */
export type Api = (path: string, body?: any) => Promise<any>;
export type Notify = (n: { id: number; title: string; body: string }) => void;

export type ServerConfig = {
  toegestaan: boolean; aan: boolean; config: DetectorConfig; vast_voertuig: number | null; inklok_vraag: boolean; live_dashboard: boolean;
  voertuigen: { id: number; kenteken: string; naam: string; geen_prive?: boolean; koppelingen: { soort: string; id: string; naam?: string }[] }[];
  plaatsen: { id: number; naam: string; lat: number; lon: number; straal: number | null; categorie?: string }[];
};

export type Question =
  | { code: "rijdt_u"; t: number }
  | { code: "kies_voertuig"; t: number }
  | { code: "gps_kwijt"; t: number }
  | { code: "inklokken"; t: number; location_id: number; naam: string }
  | { code: "uitklokken"; t: number; sinds?: string };

type Out = { client_id: string; kind: "start" | "end" | "discard"; trip: string; body: Record<string, any> };

export type Persist = {
  v: 1;
  det: DetectorState;
  trip: null | { cid: string; vehicleId: number | null; private: boolean; startAt: number; via: string; synced: boolean; rejected: boolean };
  private: boolean;
  outbox: Out[];
  points: { at: string; lat: number; lon: number; accuracy: number | null; speed: number | null }[];
  questions: Question[];
  live: null | { status: Status | "probleem"; lat: number | null; lon: number | null; speed_kmh: number | null; place_id: number | null; problem: string; at: number };
  liveSentAt: number;
  lastFix: number;
  rejected: string[];             // ritten waarvan de start door de server is geweigerd
  log: { t: number; tekst: string }[];
};

const KEY = "clean_auto_v1";
const CFG_KEY = "clean_auto_cfg_v1";
const MAX_POINTS = 5000;

export function newState(): Persist {
  return { v: 1, det: initialState(), trip: null, private: false, outbox: [], points: [], questions: [], live: null, liveSentAt: 0,
           lastFix: 0, rejected: [], log: [] };
}

let seq = 0;
function makeId(now: number) {
  seq = (seq + 1) % 1e6;
  const rnd = typeof crypto !== "undefined" && (crypto as any).randomUUID ? (crypto as any).randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `auto-${now.toString(36)}-${seq.toString(36)}-${rnd}`;
}

export class AutoEngine {
  s: Persist;
  cfg: ServerConfig | null;
  private busy = false;
  private listeners = new Set<() => void>();

  private kv: KV;
  private api: Api;
  private notify: Notify;
  private now: () => number;

  constructor(kv: KV, api: Api, notify: Notify, now: () => number = () => Date.now()) {
    this.kv = kv; this.api = api; this.notify = notify; this.now = now;
    this.s = load(kv);
    this.cfg = (() => { try { return JSON.parse(kv.get(CFG_KEY) || "null"); } catch { return null; } })();
  }

  // ------------------------------------------------------------------ configuratie en toestand
  setConfig(c: ServerConfig) {
    this.cfg = c;
    this.kv.set(CFG_KEY, JSON.stringify(c));
    this.emit();
  }
  get detCfg(): DetectorConfig { return { ...DEFAULT_CONFIG, ...(this.cfg?.config || {}) }; }
  get ctx(): DetectorContext {
    return { places: (this.cfg?.plaatsen || []).map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, radius: p.straal, name: p.naam })),
             defaultVehicleId: this.cfg?.vast_voertuig ?? null };
  }
  get active(): boolean { return !!(this.cfg?.toegestaan && this.cfg?.aan); }
  subscribe(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private emit() { this.listeners.forEach((f) => f()); }
  private save() { this.kv.set(KEY, JSON.stringify(this.s)); this.emit(); }
  private note(tekst: string) { this.s.log = [{ t: this.now(), tekst }, ...this.s.log].slice(0, 40); }

  /** Bluetooth-apparaat (de auto) verbonden of los. Alleen bekende auto's tellen; koptelefoons e.d. worden genegeerd. */
  vehicleForDevice(ids: string[]): number | null {
    const want = ids.filter(Boolean).map((x) => x.trim().toUpperCase());
    for (const v of this.cfg?.voertuigen || []) for (const k of v.koppelingen) if (want.includes(k.id.trim().toUpperCase())) return v.id;
    return null;
  }

  // ------------------------------------------------------------------ gebeurtenissen van het toestel
  feed(ev: DetectorEvent): Action[] {
    if (!this.active) return [];
    if (ev.type === "loc") this.s.lastFix = ev.t;
    const r = step(this.s.det, ev, this.ctx, this.detCfg);
    this.s.det = r.state;
    for (const a of r.actions) this.handle(a);
    this.save();
    return r.actions;
  }
  car(connected: boolean, ids: string[], t = this.now()) {
    const vid = this.vehicleForDevice(ids);
    if (vid == null && connected) return null; // onbekend Bluetooth-apparaat
    // los: alleen als het om de verbonden auto ging
    if (!connected && vid == null && !this.s.det.bt?.connected) return null;
    this.feed({ type: "bt", t, connected, vehicleId: vid ?? this.s.det.bt?.vehicleId ?? null });
    return vid;
  }

  private handle(a: Action) {
    const s = this.s;
    if (a.type === "start") {
      const cid = makeId(this.now());
      const vehicleId = a.vehicleId ?? null;
      s.trip = { cid, vehicleId, private: s.private, startAt: a.at, via: a.via, synced: false, rejected: false };
      s.points = [];
      s.outbox.push({ client_id: cid + "-s", kind: "start", trip: cid,
                      body: { at: a.at, lat: a.lat, lon: a.lon, vehicle_id: vehicleId, via: a.via, private: s.private, warnings: a.warnings } });
      const plate = this.plate(vehicleId);
      this.note(`Rit gestart ${hm(a.at)}${plate ? ` (${plate})` : ""}${s.private ? " · privé" : ""}`);
      this.notify({ id: 1, title: s.private ? "Privérit gestart" : "Rit gestart", body: `Vertrek ${hm(a.at)}${plate ? ` · ${plate}` : ""}. De rit wordt automatisch opgeslagen.` });
      s.questions = s.questions.filter((q) => q.code !== "rijdt_u" && q.code !== "inklokken");
      if (this.cfg?.inklok_vraag && !s.private) this.checkClockedIn();
    } else if (a.type === "point") {
      if (s.trip && !s.trip.private) {
        s.points.push({ at: new Date(a.t).toISOString(), lat: a.lat, lon: a.lon, accuracy: a.acc, speed: a.speed });
        if (s.points.length > MAX_POINTS) s.points.splice(0, s.points.length - MAX_POINTS);
        if (!s.live || this.now() - s.liveSentAt > 60000) this.setLive("onderweg", a.lat, a.lon, a.speed, null, a.t);
      }
    } else if (a.type === "end") {
      const tr = s.trip;
      if (tr) {
        const pts = tr.private ? [] : s.points.splice(0, s.points.length);
        s.outbox.push({ client_id: tr.cid + "-e", kind: "end", trip: tr.cid,
                        body: { at: a.at, lat: a.lat, lon: a.lon, dist_km: a.distKm, temp_stops: a.tempStops, temp_stop_min: a.tempStopMin,
                                warnings: a.warnings, points: pts } });
        const place = this.cfg?.plaatsen.find((p) => p.id === a.placeId);
        this.note(`Rit beëindigd: aankomst ${hm(a.at)} · ${a.distKm.toFixed(1)} km${place && !tr.private ? ` · ${place.naam}` : ""}`);
        this.notify({ id: 2, title: "Rit opgeslagen", body: `Aankomst ${hm(a.at)}${place && !tr.private ? ` bij ${place.naam}` : ""} · ${a.distKm.toFixed(1)} km` });
      }
      s.trip = null;
      s.points = [];
      s.questions = s.questions.filter((q) => q.code !== "gps_kwijt" && q.code !== "kies_voertuig" && q.code !== "uitklokken");
    } else if (a.type === "discard") {
      const tr = s.trip;
      if (tr) {
        const pending = s.outbox.findIndex((o) => o.trip === tr.cid && o.kind === "start");
        if (pending >= 0) s.outbox.splice(pending, 1); // nooit verzonden: gewoon vergeten
        else s.outbox.push({ client_id: tr.cid + "-d", kind: "discard", trip: tr.cid, body: { at: a.at, reason: a.reason } });
        this.note(`Korte verplaatsing (${a.distKm.toFixed(2)} km) niet bewaard`);
      }
      s.trip = null;
      s.points = [];
      s.questions = s.questions.filter((q) => q.code !== "kies_voertuig" && q.code !== "uitklokken");
    } else if (a.type === "status") {
      const last = s.det.last;
      this.setLive(a.status, last?.lat ?? null, last?.lon ?? null, last?.speed ?? null, a.placeId ?? null, a.t);
    } else if (a.type === "prompt") {
      if (!s.questions.some((q) => q.code === a.code)) s.questions.push({ code: a.code, t: a.t } as Question);
      if (a.code === "rijdt_u") this.notify({ id: 3, title: "Rijdt u auto?", body: "Er is geen auto-Bluetooth herkend. Tik om de rit te registreren." });
      if (a.code === "kies_voertuig") this.notify({ id: 4, title: "Welke auto?", body: "Kies het voertuig, dan wordt de rit opgeslagen." });
      if (a.code === "gps_kwijt") this.setLive("probleem", null, null, null, null, a.t, "Geen GPS-signaal");
    }
  }

  private setLive(status: any, lat: number | null, lon: number | null, speed: number | null, place: number | null, t: number, problem = "") {
    if (this.s.trip?.private || this.s.private) { this.s.live = null; return; }
    this.s.live = { status, lat, lon, speed_kmh: speed != null ? Math.round(speed * 3.6) : null, place_id: place, problem, at: t };
  }

  private plate(id: number | null) { return this.cfg?.voertuigen.find((v) => v.id === id)?.kenteken || ""; }

  private async checkClockedIn() {
    try {
      const st = await this.api("/api/me/tijd/status");
      if (st?.gekoppeld && st.ingeklokt && !this.s.questions.some((q) => q.code === "uitklokken")) {
        this.s.questions.push({ code: "uitklokken", t: this.now(), sinds: st.sinds });
        this.notify({ id: 5, title: "U bent nog ingeklokt", body: "U bent vertrokken. Vergeet niet uit te klokken (werktijd en reistijd blijven gescheiden)." });
        this.save();
      }
    } catch { /* geen koppeling of geen verbinding: geen herinnering */ }
  }

  // ------------------------------------------------------------------ antwoorden van de bestuurder
  answer(code: Question["code"], value?: any): string | null {
    const s = this.s;
    if (code === "rijdt_u") {
      s.questions = s.questions.filter((q) => q.code !== "rijdt_u");
      if (value === true) this.feed({ type: "activity", t: this.now(), kind: "automotive" });
    } else if (code === "kies_voertuig") {
      const vid = Number(value);
      if (!this.cfg?.voertuigen.some((v) => v.id === vid)) return "Kies een voertuig uit de lijst";
      if (s.trip) {
        s.trip.vehicleId = vid;
        for (const o of s.outbox) if (o.trip === s.trip.cid && o.kind === "start") o.body.vehicle_id = vid;
        if (s.det.trip) s.det.trip.vehicleId = vid;
      }
      s.questions = s.questions.filter((q) => q.code !== "kies_voertuig");
    } else {
      s.questions = s.questions.filter((q) => q.code !== code);
    }
    this.save();
    return null;
  }

  /** Privé-modus. Tijdens een rit alleen te wijzigen zolang de start nog niet bij de server is (anders via kantoor). */
  setPrivate(on: boolean): string | null {
    const s = this.s;
    if (on && s.trip && this.cfg?.voertuigen.find((x) => x.id === s.trip!.vehicleId)?.geen_prive) return "Met dit voertuig mag u niet privé rijden.";
    if (s.trip && s.trip.private !== on) {
      const start = s.outbox.find((o) => o.trip === s.trip!.cid && o.kind === "start");
      if (!start) return "De rit is al opgeslagen; laat kantoor de ritsoort aanpassen of wacht tot de rit is afgelopen.";
      start.body.private = on;
      s.trip.private = on;
      if (on) { s.points = []; start.body.points = []; }
    }
    s.private = on;
    if (on) s.live = null;
    this.note(on ? "Privé-modus aan" : "Privé-modus uit");
    this.save();
    return null;
  }

  // ------------------------------------------------------------------ naar de server
  /** Verstuurt de wachtrij in volgorde, daarna GPS-punten en de live-status. Veilig om vaak aan te roepen. */
  async flush(): Promise<{ sent: number; left: number; offline: boolean }> {
    if (this.busy) return { sent: 0, left: this.s.outbox.length, offline: false };
    this.busy = true;
    let sent = 0, offline = false;
    try {
      while (this.s.outbox.length) {
        const o = this.s.outbox[0];
        const tr = this.s.trip;
        if (this.s.rejected.includes(o.trip) && o.kind !== "start") { this.s.outbox.shift(); this.save(); continue; }
        if (o.kind === "start" && o.body.vehicle_id == null) break; // eerst het voertuig kiezen
        try {
          const r = await this.api("/api/me/auto/events", { client_id: o.client_id, kind: o.kind, ...o.body });
          this.s.outbox.shift();
          sent += 1;
          if (o.kind === "start" && tr && tr.cid === o.trip) tr.synced = true;
          if (o.kind === "end" && r?.inklokken && this.cfg?.inklok_vraag) {
            this.s.questions = this.s.questions.filter((q) => q.code !== "inklokken");
            this.s.questions.push({ code: "inklokken", t: this.now(), location_id: r.inklokken.location_id, naam: r.inklokken.naam });
            this.notify({ id: 6, title: `Inklokken bij ${r.inklokken.naam}?`, body: "U bent aangekomen. Tik om in te klokken." });
          }
          this.save();
        } catch (e: any) {
          if (!e || e.status === 0 || e.status >= 500 || e.status === 401) { offline = true; break; }
          // geweigerd door de server (bv. buiten registratietijd, voertuig niet toegestaan): niet opnieuw proberen
          this.s.outbox.shift();
          if (o.kind === "start") {
            this.s.rejected = [o.trip, ...this.s.rejected].slice(0, 20);
            if (tr && tr.cid === o.trip) tr.rejected = true;
          }
          this.note(`Niet opgeslagen (${o.kind}): ${e.message || e.status}`);
          this.notify({ id: 7, title: "Automatische rit niet opgeslagen", body: String(e.message || "Controleer de rit in de app.") });
          this.save();
        }
      }
      const tr = this.s.trip;
      if (!offline && tr?.synced && !tr.private && this.s.points.length) {
        const batch = this.s.points.slice(0, 500);
        try {
          await this.api("/api/me/trips/points", { points: batch });
          this.s.points.splice(0, batch.length);
          this.save();
        } catch (e: any) { if (!e || e.status === 0) offline = true; else { this.s.points.splice(0, batch.length); this.save(); } }
      }
      if (!offline && this.s.live && this.cfg?.live_dashboard && !this.s.outbox.length) {
        const l = this.s.live;
        try {
          await this.api("/api/me/auto/live", { ...l, lat: tr?.private ? null : l.lat, lon: tr?.private ? null : l.lon });
          this.s.live = null;
          this.s.liveSentAt = this.now();
          this.save();
        } catch (e: any) { if (!e || e.status === 0) offline = true; else { this.s.live = null; this.save(); } }
      }
    } finally {
      this.busy = false;
    }
    return { sent, left: this.s.outbox.length, offline };
  }

  /** Na (her)start van de app of na stilleggen: tijdsverloop verwerken (een rit die al lang stilstaat eindigt dan op het juiste moment). */
  resume() { this.feed({ type: "tick", t: this.now() }); }

  /** Uitzetten: lopende rit afsluiten op de laatste stilstand/positie, daarna niets meer bijhouden. */
  stopAll() {
    const det = this.s.det;
    if (det.trip && det.last) {
      const t = det.trip.pause?.t ?? det.last.t;
      this.feed({ type: "tick", t: t + 24 * 3600000 });
    }
    this.s.det = initialState();
    this.s.questions = [];
    this.s.live = null;
    this.save();
  }

  /** Niet-verzonden gegevens wissen (uitloggen zonder verbinding, na bevestiging): mogen nooit onder een ander account belanden. */
  discardQueue() { this.s.outbox = []; this.s.points = []; this.s.live = null; this.s.trip = null; this.save(); }

  /** Waarschuwingen voor het scherm (GPS uit, lang geen positie, wachtende gegevens). */
  health(opts: { gpsPermission: string; native: boolean; carMonitor: boolean }): { niveau: "rood" | "oranje" | "info"; tekst: string }[] {
    const out: { niveau: "rood" | "oranje" | "info"; tekst: string }[] = [];
    if (opts.gpsPermission === "denied") out.push({ niveau: "rood", tekst: "Locatie staat uit of is geweigerd: ritten worden niet automatisch geregistreerd." });
    else if (opts.native && opts.gpsPermission !== "always" && opts.gpsPermission !== "granted")
      out.push({ niveau: "oranje", tekst: "Geef 'Altijd' toegang tot locatie, anders stopt de registratie op de achtergrond." });
    if (!opts.native) out.push({ niveau: "oranje", tekst: "In de browser werkt automatische registratie alleen zolang deze pagina open is, zonder auto-Bluetooth. Installeer de app voor registratie op de achtergrond." });
    else if (!opts.carMonitor) out.push({ niveau: "oranje", tekst: "Bluetooth/activiteit niet beschikbaar: geef toestemming voor 'Apparaten in de buurt' en 'Fysieke activiteit'." });
    if (this.s.trip && this.s.det.trip?.gpsLost) out.push({ niveau: "rood", tekst: "Geen GPS-signaal tijdens de rit (tunnel, garage of GPS uit)." });
    if (this.s.trip && this.s.lastFix && this.now() - this.s.lastFix > 10 * 60000)
      out.push({ niveau: "oranje", tekst: `Al ${Math.round((this.now() - this.s.lastFix) / 60000)} min geen positie ontvangen.` });
    if (this.s.outbox.length) out.push({ niveau: "info", tekst: `${this.s.outbox.length} ritgebeurtenis(sen) wachten op verbinding.` });
    return out;
  }
}

function load(kv: KV): Persist {
  try {
    const p = JSON.parse(kv.get(KEY) || "null");
    if (p && p.v === 1 && p.det) return { ...newState(), ...p };
  } catch { /* beschadigd: opnieuw beginnen */ }
  return newState();
}

export function hm(t: number) {
  return new Intl.DateTimeFormat("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" }).format(new Date(t));
}
