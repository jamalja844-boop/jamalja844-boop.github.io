// Chauffeurs-app: automatische rittenregistratie. Toestemming (met uitleg), status met kleur, privé-modus,
// vragen (rijdt u? welke auto? inklokken/uitklokken), open vragen na een rit en waarschuwingen (GPS/toestemmingen).
import React, { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "../common/api";
import { fmtDateTime, fmtNum, fmtTime } from "../common/format";
import { Badge, ErrorBox, Field, Loading, Modal, errMsg, useApi, useToast } from "../common/ui";
import { hm, type ServerConfig } from "../auto/engine.ts";
import { engine, isNativeApp, hasCarPlugin, openLocationSettings, runtimeInfo, startRuntime, stopRuntime } from "../auto/native.ts";

const STATUS: Record<string, [string, string, string]> = {
  onderweg: ["Onderweg", "#16a34a", "green"], tijdelijk_gestopt: ["Tijdelijk gestopt", "#ea8a0c", "amber"],
  bij_klant: ["Bij klant / locatie", "#2563eb", "blue"], geparkeerd: ["Geparkeerd", "#6b7280", ""],
  probleem: ["Registratieprobleem", "#dc2626", "red"], wacht: ["Wacht op vertrek", "#6b7280", ""], buiten_tijd: ["Buiten registratietijd", "#6b7280", ""],
};
const CATS: [string, string][] = [["klant", "Klant"], ["kantoor", "Kantoor"], ["leverancier", "Leverancier"], ["tankstation", "Tankstation"],
  ["laadpaal", "Laadpaal"], ["garage", "Garage"], ["magazijn", "Magazijn"], ["favoriet", "Favoriet (alleen voor mij)"], ["prive", "Privé (alleen voor mij)"]];

function useEngine() {
  return useSyncExternalStore((f) => engine.subscribe(f), () => JSON.stringify(engine.s) + (engine.cfg ? "1" : "0"));
}

/** Haalt instellingen op en start/stopt de achtergronddiensten. Eén keer in de chauffeurs-app opnemen. */
export function useAutoRuntime() {
  const [cfg, setCfg] = useState<ServerConfig | null>(engine.cfg);
  const load = async () => {
    try {
      const c = await api<ServerConfig>("/api/me/auto");
      engine.setConfig(c);
      setCfg(c);
      if (c.toegestaan && c.aan) await startRuntime(); else await stopRuntime();
    } catch { if (engine.active) startRuntime(); } // offline: met de laatst bekende instellingen verder
  };
  useEffect(() => { load(); const i = setInterval(load, 15 * 60000); return () => clearInterval(i); }, []);
  return { cfg, reload: load };
}

export function AutoPanel({ auto }: { auto: ReturnType<typeof useAutoRuntime> }) {
  useEngine();
  const toast = useToast();
  const [consent, setConsent] = useState(false);
  const [, force] = useState(0);
  useEffect(() => { const i = setInterval(() => force((x) => x + 1), 15000); return () => clearInterval(i); }, []);
  const c = auto.cfg;
  if (!c || !c.toegestaan) return null;
  if (!c.aan) return (
    <div className="card stack">
      <b>🚗 Automatische rittenregistratie</b>
      <div className="small">Instappen en wegrijden: de app herkent zelf vertrek en aankomst (auto-Bluetooth, beweging en GPS), herkent de klant en slaat de rit op. Alleen binnen de registratietijden, met een privé-modus.</div>
      <button className="btn primary" onClick={() => setConsent(true)}>Uitleg lezen en aanzetten</button>
      {consent && <ConsentModal cfg={c} onClose={() => setConsent(false)} onDone={() => { setConsent(false); auto.reload(); }} />}
    </div>
  );
  const s = engine.s;
  const st = STATUS[s.det.status] || STATUS.wacht;
  const info = runtimeInfo();
  const health = engine.health({ gpsPermission: info.gps, native: isNativeApp, carMonitor: hasCarPlugin() && (info.car || info.activity) });
  const tr = s.det.trip;
  const vehicle = c.voertuigen.find((v) => v.id === (s.trip?.vehicleId ?? tr?.vehicleId));
  const place = c.plaatsen.find((p) => p.id === s.det.statusPlace);
  const togglePrivate = () => { const err = engine.setPrivate(!s.private); if (err) toast(err, "error"); else engine.flush(); };
  return (
    <div className="card stack" style={{ borderLeft: `6px solid ${st[1]}` }}>
      <div className="row between"><b>🚗 Automatisch</b><Badge color={st[2] as any}>{st[0]}{place && s.det.status === "bij_klant" ? ` · ${place.naam}` : ""}</Badge></div>
      {tr ? (
        <div className="small">
          {s.trip?.private ? "Privérit" : "Zakelijke rit"} sinds <b>{hm(tr.startT)}</b>{vehicle ? ` · ${vehicle.kenteken}` : ""} · {fmtNum(tr.distM / 1000, 1)} km
          {tr.tempStops > 0 && ` · ${tr.tempStops} korte stop(s)`} · via {tr.via}
          {s.det.phase === "paused" && tr.pause && <div className="muted">Stilstand sinds {hm(tr.pause.t)}: bij langer stilstaan wordt de rit opgeslagen met aankomst {hm(tr.pause.t)}.</div>}
        </div>
      ) : <div className="small muted">Geen rit bezig. Een rit start vanzelf bij wegrijden{c.vast_voertuig ? "" : " (met herkende auto-Bluetooth)"}.</div>}
      <label className="small" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
        <input type="checkbox" checked={s.private} onChange={togglePrivate} style={{ width: "auto" }} />
        <span><b>Privé-modus</b> — alleen datum, tijden en km; geen adressen, route of positie.</span>
      </label>
      {health.map((h, i) => <div key={i} className={`alert small ${h.niveau === "rood" ? "red" : h.niveau === "oranje" ? "amber" : ""}`}>{h.niveau === "info" ? "ℹ" : "⚠"} {h.tekst}</div>)}
      {info.simulated && <div className="alert red small">⚠ Nep-locatie (ontwikkelaarsopties) gedetecteerd: die posities worden genegeerd.</div>}
      {isNativeApp && info.gps === "denied" && <button onClick={openLocationSettings}>Locatie-instellingen openen</button>}
      <Questions cfg={c} />
      {s.log.length > 0 && <details className="small"><summary>Laatste gebeurtenissen</summary>{s.log.slice(0, 8).map((l, i) => <div key={i} className="muted">{fmtTime(new Date(l.t).toISOString())} {l.tekst}</div>)}</details>}
      <button className="small" onClick={async () => {
        if (!confirm("Automatische rittenregistratie uitzetten? Een lopende rit wordt afgesloten op de laatste stilstand.")) return;
        await stopRuntime();
        try { await api("/api/me/auto/consent", { body: { aan: false } }); } catch (e) { toast(errMsg(e), "error"); }
        auto.reload();
      }}>Automatisch registreren uitzetten</button>
    </div>
  );
}

function ConsentModal({ cfg, onClose, onDone }: { cfg: any; onClose: () => void; onDone: () => void }) {
  const full = useApi(() => api("/api/me/auto"));
  const toast = useToast();
  const [ok, setOk] = useState(false);
  const r = cfg.config?.registratietijden;
  const days = ["", "ma", "di", "wo", "do", "vr", "za", "zo"];
  return (
    <Modal title="Automatische rittenregistratie" onClose={onClose}>
      {full.loading ? <Loading /> : full.error ? <ErrorBox error={full.error} /> : (
        <div className="stack">
          <p className="small">{full.data.toestemming_tekst}</p>
          {r && <div className="small">Registratietijden: <b>{r.dagen.map((d: number) => days[d]).join(", ")} {r.van}–{r.tot}</b>. Een rit eindigt na {cfg.config.stilstand_minuten} min stilstand (bij een bekende locatie na {cfg.config.klant_stilstand_minuten} min); de aankomsttijd is het moment van stilstaan.</div>}
          <div className="small muted">De app vraagt hierna om locatie ('Altijd'), meldingen{isNativeApp ? ", 'Apparaten in de buurt' (Bluetooth) en 'Fysieke activiteit'" : ""}. Zonder die toestemmingen werkt automatisch registreren niet of alleen met de app open.</div>
          <label className="row small"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ width: "auto" }} /> Ik heb de uitleg gelezen en zet automatische registratie aan.</label>
          <button className="btn primary" disabled={!ok} onClick={async () => {
            try { await api("/api/me/auto/consent", { body: { aan: true, versie: full.data.toestemming_versie } }); onDone(); } catch (e) { toast(errMsg(e), "error"); }
          }}>Aanzetten</button>
        </div>
      )}
    </Modal>
  );
}

function Questions({ cfg }: { cfg: ServerConfig }) {
  const toast = useToast();
  const [vid, setVid] = useState("");
  const qs = engine.s.questions;
  if (!qs.length) return null;
  const clock = async (path: string, body: any, code: any) => {
    try { await api(path, { body }); toast(path.endsWith("in") ? "Ingeklokt" : "Uitgeklokt", "ok"); engine.answer(code); } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <div className="stack">
      {qs.map((q, i) => (
        <div key={i} className="alert amber small stack">
          {q.code === "rijdt_u" && <><b>Rijdt u nu auto?</b><div>Er is geen auto-Bluetooth herkend. Alleen bij "ja" wordt deze verplaatsing als autorit opgeslagen (u bevestigt achteraf).</div>
            <div className="row"><button className="btn primary" onClick={() => engine.answer("rijdt_u", true)}>Ja, ik rijd</button><button onClick={() => engine.answer("rijdt_u", false)}>Nee</button></div></>}
          {q.code === "kies_voertuig" && <><b>Met welke auto rijdt u?</b>
            <div className="row"><select value={vid} onChange={(e) => setVid(e.target.value)}><option value="">Kies…</option>{cfg.voertuigen.map((v) => <option key={v.id} value={v.id}>{v.kenteken} {v.naam}</option>)}</select>
              <button className="btn primary" disabled={!vid} onClick={() => { const err = engine.answer("kies_voertuig", Number(vid)); if (err) toast(err, "error"); else engine.flush(); }}>OK</button></div></>}
          {q.code === "gps_kwijt" && <><b>Geen GPS-signaal</b><div>Tunnel of parkeergarage? De rit loopt door; bij lange stilstand wordt hij afgesloten op de laatste bekende positie.</div><button onClick={() => engine.answer("gps_kwijt")}>OK</button></>}
          {q.code === "inklokken" && <><b>Aangekomen bij {q.naam}</b><div>Wilt u inklokken? Reistijd en werktijd blijven gescheiden.</div>
            <div className="row"><button className="btn primary" onClick={() => clock("/api/me/tijd/clock-in", { location_id: q.location_id }, "inklokken")}>Inklokken</button><button onClick={() => engine.answer("inklokken")}>Niet nu</button></div></>}
          {q.code === "uitklokken" && <><b>U bent nog ingeklokt{q.sinds ? ` (sinds ${fmtTime(q.sinds)})` : ""}</b><div>U bent vertrokken. Uitklokken?</div>
            <div className="row"><button className="btn primary" onClick={() => clock("/api/me/tijd/clock-out", {}, "uitklokken")}>Uitklokken</button><button onClick={() => engine.answer("uitklokken")}>Ik werk nog</button></div></>}
        </div>
      ))}
    </div>
  );
}

/** Open vragen bij afgeronde automatische ritten: klant kiezen, onbekend adres benoemen, vervoermiddel bevestigen, km aflezen. */
export function OpenQuestions() {
  const r = useApi(() => api<any[]>("/api/me/auto/open"));
  useEffect(() => { const f = () => r.reload(); addEventListener("clean-refresh", f); const i = setInterval(f, 60000); return () => { removeEventListener("clean-refresh", f); clearInterval(i); }; }, []);
  if (r.loading || r.error || !r.data?.length) return null;
  return (
    <div className="stack">
      <h3 style={{ margin: 0 }}>Te bevestigen ({r.data.length})</h3>
      {r.data.map((t) => <TripQuestions key={t.id} trip={t} onDone={r.reload} />)}
    </div>
  );
}

function TripQuestions({ trip, onDone }: { trip: any; onDone: () => void }) {
  const toast = useToast();
  const [naam, setNaam] = useState("");
  const [cat, setCat] = useState("klant");
  const [bedrijf, setBedrijf] = useState("");
  const send = async (body: any) => {
    try { await api(`/api/me/trips/${trip.id}/confirm`, { body }); toast("Opgeslagen", "ok"); onDone(); } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <div className="card small stack">
      <div><b>{trip.ritnummer}</b> · {fmtDateTime(trip.start)} → {trip.eind ? fmtTime(trip.eind) : ""} · {fmtNum(trip.km, 0)} km {trip.voertuig?.kenteken}</div>
      <div className="muted">{trip.van} → {trip.naar}</div>
      {trip.open_vragen.map((q: any) => (
        <div key={q.code} className="stack" style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
          <b>{q.tekst}</b>
          {q.code === "klant" && <div className="row">{q.kandidaten.map((c: any) => <button key={c.id} onClick={() => send({ code: "klant", place_id: c.id })}>{c.naam}{c.gepland ? " (gepland)" : ""} · {c.afstand_m} m</button>)}</div>}
          {q.code === "vervoermiddel" && <div className="row"><button className="btn primary" onClick={() => send({ code: "vervoermiddel", ja: true })}>Ja, met de auto</button>
            <button onClick={() => confirm("Dan wordt deze rit geannuleerd. Doorgaan?") && send({ code: "vervoermiddel", ja: false })}>Nee (trein, fiets, lopen)</button></div>}
          {(q.code === "adres" || q.code === "locatie") && <>
            <div className="form">
              <Field label="Naam"><input value={naam} onChange={(e) => setNaam(e.target.value)} placeholder="bv. Kantoorpand Noord" /></Field>
              <Field label="Soort"><select value={cat} onChange={(e) => setCat(e.target.value)}>{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              {cat === "klant" && <Field label="Bedrijf (klant)"><input value={bedrijf} onChange={(e) => setBedrijf(e.target.value)} /></Field>}
            </div>
            <div className="row"><button className="btn primary" disabled={!naam.trim()} onClick={() => send({ code: q.code, naam, categorie: cat, bedrijf })}>Opslaan en voortaan herkennen</button>
              {q.optioneel && <button onClick={() => send({ code: q.code, overslaan: true })}>Niet opslaan</button>}</div>
          </>}
        </div>
      ))}
      {trip.km_bron?.eind === "berekend" && <OdoFix trip={trip} onDone={onDone} />}
    </div>
  );
}

function OdoFix({ trip, onDone }: { trip: any; onDone: () => void }) {
  const [km, setKm] = useState("");
  const toast = useToast();
  return (
    <div className="row small muted" style={{ alignItems: "end" }}>
      <Field label={`Eindstand berekend (${fmtNum(trip.eindstand, 0)}). Afgelezen stand:`}><input inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))} /></Field>
      <button disabled={!km} onClick={async () => { try { await api(`/api/me/trips/${trip.id}/odometer`, { body: { km: Number(km) } }); toast("Km-stand opgeslagen (gemeten)", "ok"); onDone(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button>
    </div>
  );
}
