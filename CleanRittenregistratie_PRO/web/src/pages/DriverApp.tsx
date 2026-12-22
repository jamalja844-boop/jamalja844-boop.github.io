// Chauffeurs-app (telefoon). Rit starten/stoppen met km-foto en OCR-voorstel dat de chauffeur zelf bevestigt.
// GPS wordt ALLEEN gevolgd tijdens een actieve zakelijke rit waarvoor de chauffeur GPS heeft aangezet; het
// GPS-symbool is dan steeds zichtbaar. Zonder verbinding worden start/stop lokaal bewaard en later verzonden.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, blobUrl } from "../common/api";
import { AccountPage } from "../common/admin";
import { useAuth } from "../common/auth";
import { fmtDate, fmtDateTime, fmtMoney, fmtNum, fmtTime, today, uid } from "../common/format";
import { LANGS, Lang, setLang, t, useLang } from "../common/i18n";
import { queueAdd, queueAll, queueRemove } from "../common/offline";
import { PhotoButton } from "../common/qr";
import { Badge, ErrorBox, Field, Link, Loading, Modal, StatusBadge, errMsg, navigate, useApi, useCachedApi, usePath, useToast } from "../common/ui";
import { engine, stopRuntime } from "../auto/native";
import { AutoPanel, OpenQuestions, useAutoRuntime } from "./AutoTrips";

const LOCAL_ACTIVE = "clean_ritten_offline_actief";

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    addEventListener("online", a); addEventListener("offline", b);
    return () => { removeEventListener("online", a); removeEventListener("offline", b); };
  }, []);
  return on;
}

/** Offline wachtrij: start/stop worden in volgorde verzonden met hun oorspronkelijke tijd en een uniek id. */
async function syncQueue(toast: (m: string, k?: any) => void): Promise<number> {
  const q = await queueAll();
  if (!q.length || !navigator.onLine) return q.length;
  for (const a of q) {
    try {
      await api(`/api/me/trips/${a.kind}`, { body: { ...a.body, at: a.at, client_id: a.id } });
      await queueRemove(a.id);
      if (a.kind === "stop") localStorage.removeItem(LOCAL_ACTIVE);
    } catch (e: any) {
      if (!e?.status || e.status === 401 || e.status >= 500) break; // geen verbinding of server/sessieprobleem: bewaren
      await queueRemove(a.id);
      if (a.kind === "start") localStorage.removeItem(LOCAL_ACTIVE);
      toast(`Offline ${a.kind === "start" ? "start" : "stop"} geweigerd: ${errMsg(e)}. Controleer de rit of vraag kantoor.`, "error");
    }
  }
  const left = (await queueAll()).length;
  if (!left) window.dispatchEvent(new Event("clean-refresh"));
  return left;
}

/** GPS-volger: alleen actief zolang 'enabled' waar is (actieve zakelijke rit met GPS aan). */
function useTripGps(enabled: boolean, intervalSec: number) {
  const buf = useRef<any[]>([]);
  const [state, setState] = useState<{ on: boolean; last?: number; error?: string; sent: number }>({ on: false, sent: 0 });
  useEffect(() => {
    if (!enabled || !navigator.geolocation) { setState((s) => ({ ...s, on: false })); return; }
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        buf.current.push({ at: new Date(p.timestamp).toISOString(), lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, speed: p.coords.speed });
        if (buf.current.length > 2000) buf.current.splice(0, buf.current.length - 2000);
        setState((s) => ({ ...s, on: true, last: Date.now(), error: undefined }));
      },
      (err) => setState((s) => ({ ...s, on: false, error: err.code === 1 ? "Geen toestemming voor locatie" : "Geen GPS-signaal" })),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
    const flush = async () => {
      if (!buf.current.length || !navigator.onLine) return;
      const batch = buf.current.splice(0, buf.current.length);
      try {
        const r = await api<{ opgeslagen: number }>("/api/me/trips/points", { body: { points: batch } });
        setState((s) => ({ ...s, sent: s.sent + r.opgeslagen }));
      } catch { buf.current.unshift(...batch); }
    };
    const timer = setInterval(flush, Math.max(10, intervalSec) * 1000);
    return () => { navigator.geolocation.clearWatch(watch); clearInterval(timer); flush(); buf.current = []; setState({ on: false, sent: 0 }); };
  }, [enabled, intervalSec]);
  return state;
}

export function DriverApp() {
  const path = usePath().split("?")[0];
  const { logout } = useAuth();
  useLang();
  const online = useOnline();
  const toast = useToast();
  const [pending, setPending] = useState(0);
  const sync = useCallback(async () => setPending(await syncQueue(toast)), [toast]);
  const auto = useAutoRuntime();
  useEffect(() => { sync(); const i = setInterval(sync, 30000); addEventListener("online", sync); return () => { clearInterval(i); removeEventListener("online", sync); }; }, [sync]);
  const signOut = async () => {
    // eerst de registratie stoppen en alles verzenden: na uitloggen wordt er niets meer gemeten
    await stopRuntime();
    const left = engine.s.outbox.length;
    if (left && !confirm(`${left} gegeven(s) zijn nog niet verzonden en gaan verloren als u nu uitlogt. Toch uitloggen?`)) { auto.reload(); return; }
    engine.discardQueue();
    localStorage.removeItem("clean_status");
    logout();
  };
  const tabs: [string, string, string][] = [["/app", "🚗", "Rit"], ["/app/ritten", "📋", "Mijn ritten"], ["/app/kosten", "⛽", "Kosten"], ["/app/werk", "⏱", "Werk"], ["/app/meer", "☰", t("more")]];
  let page: React.ReactNode;
  if (path === "/app" || path === "/") page = <Home onQueued={sync} pending={pending} auto={auto} />;
  else if (path === "/app/ritten") page = <MyTrips />;
  else if (path === "/app/kosten") page = <Costs />;
  else if (path === "/app/werk") page = <Work />;
  else if (path === "/app/documenten") page = <Documents />;
  else if (path === "/app/favorieten") page = <Favorites />;
  else if (path === "/app/meldingen") page = <Notifications />;
  else if (path === "/app/account") page = <AccountPage />;
  else page = <More onLogout={signOut} />;
  return (
    <>
      <div className="mobile-top"><img src="/logo-wit.png" alt="Clean" /><div style={{ flex: 1 }} />{!online && <Badge color="amber">offline</Badge>}{pending > 0 && <Badge color="amber">{pending} wachtend</Badge>}</div>
      {!online && <div className="alert amber small" style={{ borderRadius: 0 }}>{t("offline")}</div>}
      <div className="mobile">{page}</div>
      <nav className="tabbar">{tabs.map(([to, ic, l]) => <Link key={to} to={to} className={(to === "/app" ? path === "/app" : path.startsWith(to)) ? "active" : ""}><span style={{ fontSize: 20 }}>{ic}</span>{l}</Link>)}</nav>
    </>
  );
}

function Warnings({ list }: { list: any[] }) {
  if (!list?.length) return null;
  return <>{list.map((w, i) => <div key={i} className={`alert small ${w.niveau === "fout" ? "red" : "amber"}`}>⚠ {w.tekst}</div>)}</>;
}

function Home({ onQueued, pending, auto }: { onQueued: () => void; pending: number; auto: ReturnType<typeof useAutoRuntime> }) {
  const s = useCachedApi("clean_status", () => api("/api/me/status"));
  const [mode, setMode] = useState<"" | "start" | "stop">("");
  const [after, setAfter] = useState<any>(null);
  const [nowMs, setNow] = useState(Date.now());
  const toast = useToast();
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); const f = () => s.reload(); addEventListener("clean-refresh", f); return () => { clearInterval(i); removeEventListener("clean-refresh", f); }; }, []);
  const local = JSON.parse(localStorage.getItem(LOCAL_ACTIVE) || "null");
  const a = s.data?.actief || (pending > 0 ? local : null);
  // automatische ritten: de engine (src/auto) volgt en verstuurt de route zelf, ook op de achtergrond
  const gps = useTripGps(!!(s.data?.actief?.gps && s.data?.actief?.fiscaal === "zakelijk" && !s.data?.actief?.automatisch), s.data?.gps?.interval || 30);
  if (s.loading && !s.data) return <Loading />;
  if (s.error && !s.data) return <div className="stack"><ErrorBox error={s.error} /><AutoPanel auto={auto} /></div>;
  const d = s.data;
  const mins = a ? Math.max(0, Math.floor((nowMs - new Date(a.start).getTime()) / 60000)) : 0;
  const cancel = async () => {
    try { await api("/api/me/trips/cancel", { method: "POST" }); toast("Rit geannuleerd", "ok"); s.reload(); } catch (e) { toast(errMsg(e), "error"); }
  };
  const addStop = async () => {
    const adr = prompt("Adres van de tussenstop");
    if (!adr) return;
    try { await api("/api/me/trips/stops", { body: { address: adr } }); s.reload(); } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <div className="stack">
      <div className="card"><div className="muted small">{t("hello")}</div><h1>{d.bestuurder.naam}</h1>
        <div className="row small muted"><span>Deze maand: <b>{fmtNum(d.maand.km, 0)} km</b></span><span>zakelijk <b>{fmtNum(d.maand.zakelijk_km, 0)}</b></span><span>privé <b>{fmtNum(d.maand.prive_km, 0)}</b></span></div></div>
      {pending > 0 && <div className="alert amber small">{pending} actie(s) wachten op verbinding en worden daarna verzonden.</div>}
      {after && <AfterTrip trip={after} onClose={() => setAfter(null)} />}
      <AutoPanel auto={auto} />
      <OpenQuestions />
      {a ? (
        <>
          <div className="card stack">
            <div className="row between"><b>{a.voertuig?.kenteken} · {a.voertuig?.naam}</b><Badge color="green">onderweg</Badge></div>
            <div className="small">{a.ritnummer && <span className="muted">{a.ritnummer} · </span>}{(d.ritsoorten.find((x: any) => x.code === a.soort) || {}).naam || a.soort} · gestart {fmtTime(a.start)} ({Math.floor(mins / 60)}:{String(mins % 60).padStart(2, "0")})</div>
            <div className="small muted">Van: {a.van} · beginstand {fmtNum(a.beginstand, 0)} km</div>
            {a.automatisch && <div className="alert small">🚗 Automatisch gestart{a.via ? ` (${a.via})` : ""}: deze rit stopt en wordt opgeslagen zodra de auto stilstaat. Handmatig stoppen kan ook.</div>}
            {a.stops?.map((x: any, i: number) => <div key={i} className="small">↳ {fmtTime(x.tijd)} {x.adres}</div>)}
            {a.automatisch ? null : a.gps ? (
              <div className={`alert small ${gps.on ? "" : "amber"}`} role="status">📍 GPS staat AAN voor deze zakelijke rit{gps.on ? ` · laatst ${fmtTime(new Date(gps.last!).toISOString())}` : ` · ${gps.error || "zoekt signaal…"}`}.
                Na het stoppen van de rit wordt geen locatie meer gevolgd. Houd de app open; op de achtergrond kan de telefoon GPS pauzeren.</div>
            ) : <div className="small muted">📍 GPS uit — er wordt geen locatie geregistreerd.</div>}
            <Warnings list={a.waarschuwingen} />
          </div>
          <button className="big-btn red" onClick={() => setMode("stop")}>⏹ STOP RIT</button>
          <div className="row"><button style={{ flex: 1, justifyContent: "center" }} onClick={addStop} disabled={!navigator.onLine}>➕ Tussenstop</button>
            {mins <= 15 && s.data?.actief && <button style={{ flex: 1, justifyContent: "center" }} onClick={cancel}>✖ Annuleren</button>}</div>
        </>
      ) : (
        <button className="big-btn green" onClick={() => setMode("start")}>▶ START RIT</button>
      )}
      {!d.ocr && <div className="alert amber small">Fotoherkenning (OCR) is niet geïnstalleerd op de server. U kunt wel een foto maken; vul de km-stand dan zelf in.</div>}
      {mode === "start" && <StartTrip status={d} onClose={() => setMode("")} onDone={() => { setMode(""); s.reload(); onQueued(); }} />}
      {mode === "stop" && a && <StopTrip status={d} trip={a} onClose={() => setMode("")} onDone={(r) => { setMode(""); s.reload(); onQueued(); if (r && d.tijd_koppeling) setAfter(r); }} />}
    </div>
  );
}

/** Foto van het dashboard → OCR-voorstel. De chauffeur ziet het voorstel en bevestigt of corrigeert het getal. */
function KmPhoto({ vehicleId, value, onChange, onPhoto }: { vehicleId: number; value: string; onChange: (v: string) => void; onPhoto: (id: number | null) => void }) {
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string>("");
  const toast = useToast();
  const upload = async (f: File) => {
    setPreview(URL.createObjectURL(f));
    if (!navigator.onLine) { toast("Offline: de foto kan nu niet worden verzonden. Vul de km-stand zelf in.", "info"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("vehicle_id", String(vehicleId));
      fd.append("photo", f);
      const r = await api("/api/me/odometer-photo", { form: fd });
      setRes(r);
      onPhoto(r.file_id);
      if (r.km_totaal != null) onChange(String(r.km_totaal));
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <div className="row"><PhotoButton label={busy ? "Bezig met lezen…" : "Foto km-teller"} onFile={upload} />{preview && <img src={preview} alt="Foto km-teller" style={{ height: 56, borderRadius: 6 }} />}</div>
      {res && (
        <div className="card small stack" style={{ padding: 10 }}>
          {res.km_totaal != null ? <div>Voorstel totale km-stand: <b>{fmtNum(res.km_totaal, 0)}</b> (zekerheid {Math.round(res.zekerheid * 100)}%) — <b>controleer dit getal</b>.</div>
            : <div>Geen totale km-stand herkend. Vul het getal zelf in.</div>}
          {(res.dagteller != null || res.snelheid != null || res.actieradius != null) && <div className="muted">Niet gebruikt: {res.dagteller != null && `dagteller ${res.dagteller} · `}{res.snelheid != null && `snelheid ${res.snelheid} km/h · `}{res.actieradius != null && `actieradius ${res.actieradius} km`}</div>}
          {res.kandidaten?.length > 1 && <div className="row">{res.kandidaten.filter((k: any) => k.soort === "totaal" || k.soort === "onbekend").slice(0, 4).map((k: any) => <button key={k.waarde} className="small" onClick={() => onChange(String(Math.round(k.waarde)))}>{fmtNum(k.waarde, 0)}</button>)}</div>}
          {res.laatste_km != null && <div className="muted">Laatst bekende stand: {fmtNum(res.laatste_km, 0)} km</div>}
          <Warnings list={res.waarschuwingen} />
        </div>
      )}
      <Field label="Km-stand (totaal, hele km)"><input inputMode="numeric" pattern="[0-9]*" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} required /></Field>
    </div>
  );
}

function AddressInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const favs = useApi(() => (navigator.onLine ? api<any[]>("/api/me/favorites") : Promise.resolve(JSON.parse(localStorage.getItem("clean_favs") || "[]"))));
  useEffect(() => { if (favs.data?.length) localStorage.setItem("clean_favs", JSON.stringify(favs.data)); }, [favs.data]);
  return (
    <Field label={label}>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Straat, huisnummer, plaats" required />
      {favs.data?.length > 0 && <div className="row" style={{ marginTop: 6 }}>{favs.data.slice(0, 8).map((f: any) => <button type="button" key={f.id} className="small ghost" onClick={() => onChange(f.address)}>⭐ {f.name}</button>)}</div>}
    </Field>
  );
}

function StartTrip({ status, onClose, onDone }: { status: any; onClose: () => void; onDone: () => void }) {
  const vs = status.voertuigen;
  const [vid, setVid] = useState<number>(vs[0]?.id);
  const v = vs.find((x: any) => x.id === vid);
  const [kind, setKind] = useState("zakelijk");
  const [km, setKm] = useState("");
  const [photo, setPhoto] = useState<number | null>(null);
  const [addr, setAddr] = useState("");
  const [purpose, setPurpose] = useState("");
  const [customer, setCustomer] = useState("");
  const [gps, setGps] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const ttype = status.ritsoorten.find((x: any) => x.code === kind) || {};
  useEffect(() => { if (v?.laatste_km != null && !km) setKm(String(v.laatste_km)); }, [vid]);
  useEffect(() => { if (!ttype.gps_mogelijk) setGps(false); }, [kind]);
  if (!vs.length) return <Modal title="Rit starten" onClose={onClose}><div className="alert amber">Er zijn geen actieve voertuigen. Vraag kantoor een voertuig toe te voegen.</div></Modal>;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { vehicle_id: vid, kind, km: Number(km), address: addr, purpose, customer, gps, photo_id: photo };
    const id = uid(); // zelfde id bij opnieuw verzenden: de server herkent dubbele starts
    setBusy(true);
    try {
      if (!navigator.onLine) throw Object.assign(new Error("offline"), { status: 0 });
      await api("/api/me/trips/start", { body: { ...body, client_id: id } });
      toast("Rit gestart", "ok");
      onDone();
    } catch (err: any) {
      if (err?.status === 0) {
        const at = new Date().toISOString();
        await queueAdd({ id, kind: "start", at, body: { ...body, gps: false, photo_id: null } });
        localStorage.setItem(LOCAL_ACTIVE, JSON.stringify({ start: at, voertuig: { kenteken: v.kenteken, naam: v.naam }, soort: kind, van: addr, beginstand: Number(km), gps: false }));
        toast("Offline opgeslagen; de rit wordt verzonden zodra er verbinding is (zonder GPS)", "info");
        onDone();
      } else toast(errMsg(err), "error");
    } finally { setBusy(false); }
  };
  return (
    <Modal title="Rit starten" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Voertuig"><select value={vid} onChange={(e) => { setVid(Number(e.target.value)); setKm(""); }}>{vs.map((x: any) => <option key={x.id} value={x.id}>{x.kenteken} · {x.naam}{x.vast ? " (vast)" : ""}</option>)}</select></Field>
        <Field label="Soort rit"><select value={kind} onChange={(e) => setKind(e.target.value)}>{status.ritsoorten.filter((x: any) => !(x.fiscaal === "prive" && v?.geen_prive)).map((x: any) => <option key={x.code} value={x.code}>{x.naam}</option>)}</select></Field>
        <KmPhoto vehicleId={vid} value={km} onChange={setKm} onPhoto={setPhoto} />
        <AddressInput label="Vertrekadres" value={addr} onChange={setAddr} />
        {ttype.fiscaal === "zakelijk" && <><Field label="Doel / klant"><input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="bv. schoonmaak kantoor" /></Field>
          <Field label="Klant (optioneel)"><input value={customer} onChange={(e) => setCustomer(e.target.value)} /></Field></>}
        {ttype.gps_mogelijk ? (
          <label className="row" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={gps} onChange={(e) => setGps(e.target.checked)} style={{ width: "auto", marginTop: 4 }} />
            <span className="small">GPS-route vastleggen voor deze zakelijke rit. Alleen tijdens deze rit; stopt automatisch bij STOP. De route wordt na {status.gps.bewaar_dagen} dagen automatisch verwijderd.</span></label>
        ) : <div className="small muted">Bij deze ritsoort wordt geen GPS gebruikt.</div>}
        {v?.laatste_km != null && km && Number(km) < v.laatste_km && <div className="alert red small">De stand is lager dan de laatst bekende stand ({fmtNum(v.laatste_km, 0)} km).</div>}
        <button className="primary" disabled={busy || !km || !addr}>▶ Start rit</button>
      </form>
    </Modal>
  );
}

function StopTrip({ status, trip, onClose, onDone }: { status: any; trip: any; onClose: () => void; onDone: (r: any) => void }) {
  const [km, setKm] = useState("");
  const [photo, setPhoto] = useState<number | null>(null);
  const [addr, setAddr] = useState("");
  const [detour, setDetour] = useState("0");
  const [deviation, setDeviation] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [warn, setWarn] = useState<any[]>([]);
  const toast = useToast();
  const vid = trip.voertuig?.id || status.voertuigen.find((x: any) => x.kenteken === trip.voertuig?.kenteken)?.id;
  const dist = km ? Number(km) - trip.beginstand : null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { km: Number(km), address: addr, private_detour_km: Number(detour || 0), route_deviation: deviation, note, photo_id: photo };
    const id = uid();
    setBusy(true);
    try {
      if (!navigator.onLine) throw Object.assign(new Error("offline"), { status: 0 });
      const r = await api("/api/me/trips/stop", { body: { ...body, client_id: id } });
      setWarn(r.waarschuwingen || []);
      toast(`Rit beëindigd: ${r.km} km`, "ok");
      onDone(r);
    } catch (err: any) {
      if (err?.status === 0) {
        await queueAdd({ id, kind: "stop", at: new Date().toISOString(), body: { ...body, photo_id: null } });
        toast("Offline opgeslagen; wordt verzonden zodra er verbinding is", "info");
        onDone(null);
      } else toast(errMsg(err), "error");
    } finally { setBusy(false); }
  };
  return (
    <Modal title="Rit stoppen" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="small muted">Beginstand {fmtNum(trip.beginstand, 0)} km · {trip.voertuig?.kenteken}</div>
        {vid ? <KmPhoto vehicleId={vid} value={km} onChange={setKm} onPhoto={setPhoto} /> : <Field label="Eindstand"><input inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))} /></Field>}
        {dist != null && (dist < 0 ? <div className="alert red small">Eindstand is lager dan de beginstand.</div> : <div className="small">Afstand: <b>{fmtNum(dist, 0)} km</b></div>)}
        <AddressInput label="Aankomstadres" value={addr} onChange={setAddr} />
        {trip.fiscal !== "prive" && trip.fiscaal !== "prive" && <>
          <Field label="Privé omrijkilometers in deze rit"><input inputMode="numeric" value={detour} onChange={(e) => setDetour(e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Afwijkende route (reden, optioneel)"><input value={deviation} onChange={(e) => setDeviation(e.target.value)} placeholder="bv. omleiding A28" /></Field></>}
        <Field label="Opmerking"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Warnings list={warn} />
        <button className="danger" disabled={busy || !km || !addr || (dist != null && dist < 0)}>⏹ Stop rit</button>
      </form>
    </Modal>
  );
}

/** Na een rit: direct inklokken bij de klant via CLEAN TIJDREGISTRATIE PRO (reistijd en werktijd blijven gescheiden). */
function AfterTrip({ trip, onClose }: { trip: any; onClose: () => void }) {
  return (
    <div className="card stack">
      <b>Rit {trip.ritnummer} afgerond ({trip.km} km).</b>
      <div className="small">Bent u aangekomen bij een klant? Klok dan nu in voor uw werktijd.</div>
      <div className="row"><button className="success" onClick={() => { onClose(); navigate("/app/werk"); }}>⏱ Inklokken</button><button onClick={onClose}>Later</button></div>
    </div>
  );
}

function Work() {
  const s = useApi(() => api("/api/me/tijd/status"));
  const [loc, setLoc] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const act = async (path: string, body?: any) => {
    setBusy(true);
    try { await api(path, { body: body || {} }); toast("Opgeslagen in Tijdregistratie", "ok"); s.reload(); } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  if (s.loading) return <Loading />;
  if (s.error) return <ErrorBox error={s.error} />;
  if (!s.data.gekoppeld) return <div className="card">De koppeling met CLEAN TIJDREGISTRATIE PRO is niet ingesteld, of uw personeelsnummer ontbreekt. Gebruik de Tijdregistratie-app of vraag kantoor.</div>;
  const d = s.data;
  return (
    <div className="stack">
      <h2>Werktijd</h2>
      <div className="small muted">Reistijd (ritten) en werktijd (inklokken) worden apart vastgelegd. Inklokken kan pas als er geen rit loopt.</div>
      {d.ingeklokt ? (
        <div className="card stack"><div>Ingeklokt sinds <b>{fmtTime(d.sinds)}</b>{(() => { const l = d.locaties.find((x: any) => x.id === d.location_id); return l ? ` bij ${l.klant} · ${l.naam}` : ""; })()}.</div>
          <button className="big-btn red" disabled={busy} onClick={() => act("/api/me/tijd/clock-out")}>⏹ {t("clock_out")}</button></div>
      ) : (
        <div className="card stack">
          <Field label="Locatie"><select value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">Kies…</option>{d.locaties.map((l: any) => <option key={l.id} value={l.id}>{l.klant} · {l.naam}</option>)}</select></Field>
          <button className="big-btn green" disabled={busy || !loc} onClick={() => act("/api/me/tijd/clock-in", { location_id: Number(loc) })}>▶ {t("clock_in")}</button>
        </div>
      )}
    </div>
  );
}

function MyTrips() {
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());
  const r = useApi(() => api(`/api/me/trips?d_from=${from}&d_to=${to}`), [from, to]);
  return (
    <div className="stack">
      <h2>Mijn ritten</h2>
      <div className="row"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: "auto" }} /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: "auto" }} /></div>
      {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <>
        <div className="card small"><b>{r.data.aantal_ritten}</b> ritten · <b>{fmtNum(r.data.km, 0)}</b> km (zakelijk {fmtNum(r.data.zakelijk_km, 0)}, privé {fmtNum(r.data.prive_km, 0)}){r.data.vergoeding > 0 && <> · vergoeding <b>{fmtMoney(r.data.vergoeding)}</b></>}</div>
        {r.data.ritten.map((x: any) => (
          <div key={x.id} className="card small">
            <div className="row between"><b>{fmtDate(x.datum)} {x.start}–{x.eind}</b><span>{x.soort}</span></div>
            <div>{x.van} → {x.naar}</div>
            <div className="muted">{x.voertuig} · {fmtNum(x.beginstand, 0)} → {fmtNum(x.eindstand, 0)} = <b>{x.km} km</b>{x.omrij_km ? ` (privé omrij ${x.omrij_km})` : ""}{x.waarschuwingen ? " · ⚠" : ""}</div>
          </div>
        ))}
      </>}
    </div>
  );
}

const CATS = [["brandstof", "Brandstof"], ["laden", "Laden (kWh)"], ["parkeren", "Parkeren"], ["tol", "Tol"], ["wassen", "Wassen"], ["onderhoud", "Onderhoud"], ["reparatie", "Reparatie"], ["banden", "Banden"], ["overig", "Overig"]];

function Costs() {
  const list = useApi(() => api<any[]>("/api/me/expenses"));
  const st = useApi(() => api("/api/me/status"));
  const [f, setF] = useState<any>({ expense_date: today(), category: "brandstof", amount: "", vat: "", liters: "", odometer: "", supplier: "", payment: "tankpas", note: "" });
  const [file, setFile] = useState<number | null>(null);
  const [scan, setScan] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const doScan = async (ph: File) => {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("photo", ph);
      const r = await api("/api/me/receipt-scan", { form: fd });
      setFile(r.file_id); setScan(r);
      const v = r.velden || {};
      setF((x: any) => ({ ...x, expense_date: v.datum || x.expense_date, category: v.categorie || x.category, amount: v.totaal ?? x.amount, vat: v.btw ?? x.vat, liters: v.liters ?? x.liters, supplier: v.leverancier || x.supplier }));
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const num = (v: any) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));
      await api("/api/me/expenses", { body: { ...f, vehicle_id: f.vehicle_id ? Number(f.vehicle_id) : null, amount: num(f.amount), vat: num(f.vat) || 0, liters: num(f.liters), odometer: num(f.odometer), file_id: file } });
      toast("Kosten ingediend", "ok");
      setF({ ...f, amount: "", vat: "", liters: "", odometer: "", supplier: "", note: "" }); setFile(null); setScan(null);
      list.reload();
    } catch (err) { toast(errMsg(err), "error"); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <h2>Kosten en bonnen</h2>
      <form className="card stack" onSubmit={submit}>
        <PhotoButton label={busy ? "Bezig…" : "Foto van de bon"} onFile={doScan} />
        {scan && <div className="small muted">Velden uit de bon zijn ingevuld — controleer ze. {scan.waarschuwingen?.map((w: any) => w.tekst).join(" ")}</div>}
        <Field label="Voertuig"><select value={f.vehicle_id || ""} onChange={(e) => set("vehicle_id", e.target.value)}><option value="">—</option>{st.data?.voertuigen.map((v: any) => <option key={v.id} value={v.id}>{v.kenteken}</option>)}</select></Field>
        <div className="g2">
          <Field label="Datum"><input type="date" value={f.expense_date} onChange={(e) => set("expense_date", e.target.value)} /></Field>
          <Field label="Soort"><select value={f.category} onChange={(e) => set("category", e.target.value)}>{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Bedrag incl. btw (€)"><input inputMode="decimal" value={f.amount} onChange={(e) => set("amount", e.target.value)} required /></Field>
          <Field label="Btw (€)"><input inputMode="decimal" value={f.vat} onChange={(e) => set("vat", e.target.value)} /></Field>
          {f.category === "brandstof" && <Field label="Liters"><input inputMode="decimal" value={f.liters} onChange={(e) => set("liters", e.target.value)} /></Field>}
          <Field label="Km-stand"><input inputMode="numeric" value={f.odometer} onChange={(e) => set("odometer", e.target.value)} /></Field>
          <Field label="Leverancier"><input value={f.supplier} onChange={(e) => set("supplier", e.target.value)} /></Field>
          <Field label="Betaald met"><select value={f.payment} onChange={(e) => set("payment", e.target.value)}><option value="tankpas">Tankpas</option><option value="zelf_betaald">Zelf betaald (declaratie)</option><option value="factuur">Factuur</option></select></Field>
        </div>
        <button className="primary" disabled={busy || !f.amount}>Indienen</button>
      </form>
      {list.data?.map((e: any) => <div key={e.id} className="card small row between"><span>{fmtDate(e.expense_date)} · {e.category} · {fmtMoney(e.amount)}</span><StatusBadge s={e.status} /></div>)}
    </div>
  );
}

function Documents() {
  const st = useApi(() => api("/api/me/status"));
  const vs = (st.data?.voertuigen || []).filter((v: any) => v.vast || st.data?.actief?.voertuig?.id === v.id);
  const [vid, setVid] = useState<number | null>(null);
  const cur = vid ?? vs[0]?.id;
  const docs = useApi(() => (cur ? api<any[]>(`/api/me/vehicles/${cur}/documents`) : Promise.resolve([])), [cur]);
  const toast = useToast();
  const open = async (d: any) => { try { window.open(await blobUrl(`/api/me/vehicles/${cur}/documents/${d.id}/file`), "_blank"); } catch (e) { toast(errMsg(e), "error"); } };
  if (st.loading) return <Loading />;
  return (
    <div className="stack">
      <h2>Documenten</h2>
      <div className="small muted">Bijvoorbeeld het verzekeringsbewijs of schadeformulier, voor uw vaste voertuig of het voertuig van uw actieve rit.</div>
      {vs.length === 0 ? <div className="card">Geen voertuig aan u toegewezen.</div> : <>
        <select value={cur} onChange={(e) => setVid(Number(e.target.value))}>{vs.map((v: any) => <option key={v.id} value={v.id}>{v.kenteken} · {v.naam}</option>)}</select>
        {docs.data?.map((d: any) => <div key={d.id} className="card small row between"><span><b>{d.title}</b> · {d.kind}{d.expires && ` · geldig tot ${fmtDate(d.expires)}`}</span>{d.file_id && <button className="small" onClick={() => open(d)}>Openen</button>}</div>)}
        {docs.data?.length === 0 && <p className="muted">Geen documenten.</p>}
      </>}
    </div>
  );
}

function Favorites() {
  const r = useApi(() => api<any[]>("/api/me/favorites"));
  const [name, setName] = useState(""); const [addr, setAddr] = useState("");
  const toast = useToast();
  const add = async (e: React.FormEvent) => { e.preventDefault(); try { await api("/api/me/favorites", { body: { name, address: addr } }); setName(""); setAddr(""); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  const del = async (id: number) => { try { await api(`/api/me/favorites/${id}`, { method: "DELETE" }); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  return (
    <div className="stack">
      <h2>Favoriete adressen</h2>
      <form className="card stack" onSubmit={add}><Field label="Naam"><input value={name} onChange={(e) => setName(e.target.value)} required /></Field><Field label="Adres"><input value={addr} onChange={(e) => setAddr(e.target.value)} required /></Field><button className="primary">Toevoegen</button></form>
      {r.data?.map((f: any) => <div key={f.id} className="card small row between"><span><b>{f.name}</b> · {f.address}{f.driver_id == null && <span className="muted"> (kantoor)</span>}</span>{f.driver_id != null && <button className="small danger" onClick={() => del(f.id)}>Verwijderen</button>}</div>)}
    </div>
  );
}

function Notifications() {
  const r = useApi(() => api<any[]>("/api/me/notifications"));
  useEffect(() => { api("/api/me/notifications/read", { method: "POST" }).catch(() => {}); }, []);
  return <div className="stack"><h2>{t("notifications")}</h2>{r.data?.map((n) => <div key={n.id} className="card"><b>{n.title}</b><div className="small">{n.body}</div><div className="small muted">{fmtDateTime(n.created_at)}</div></div>)}{r.data?.length === 0 && <p className="muted">Geen meldingen.</p>}</div>;
}

function More({ onLogout }: { onLogout: () => void }) {
  const lang = useLang();
  const changeLang = async (l: Lang) => { setLang(l); try { await api("/api/auth/language", { method: "PUT", body: { language: l } }); } catch { /* offline: alleen lokaal */ } };
  return (
    <div className="stack">
      <Field label={t("language")}><select value={lang} onChange={(e) => changeLang(e.target.value as Lang)}>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Link to="/app/documenten" className="btn">📁 Documenten voertuig</Link>
      <Link to="/app/favorieten" className="btn">⭐ Favoriete adressen</Link>
      <Link to="/app/meldingen" className="btn">🔔 {t("notifications")}</Link>
      <Link to="/app/account" className="btn">🔐 Account, pincode en 2FA</Link>
      <div className="card small">Privacy: bij handmatige ritten volgt deze app uw locatie <b>alleen</b> tijdens een zakelijke rit waarbij u GPS zelf aanzet. Zet u <b>automatische rittenregistratie</b> aan, dan gebruikt de app locatie, beweging en auto-Bluetooth alleen binnen de registratietijden van uw werkgever, met een zichtbare melding; in privé-modus worden geen adressen, route of positie bewaard. Uitzetten kan altijd op het startscherm. U kunt uw gegevens opvragen via Account.</div>
      <button onClick={onLogout}>{t("logout")}</button>
      <p className="small muted">Clean Schoonmaakbedrijf B.V. · Laan van Vollenhove 2081, 3706 GS Zeist · 030-2378037</p>
    </div>
  );
}
