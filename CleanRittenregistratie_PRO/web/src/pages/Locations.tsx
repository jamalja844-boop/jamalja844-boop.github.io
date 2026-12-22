// Kantoor: locatiedatabase (klanten, kantoor, leveranciers, tank/laad, garages, magazijnen), import, werkplanning,
// live-dashboard met kaart en de herkenning van voertuigen (Bluetooth/CarPlay/Android Auto, toegestane bestuurders).
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import React, { useEffect, useRef, useState } from "react";
import { api, liveSocket } from "../common/api";
import { useAuth } from "../common/auth";
import { fmtDate, fmtDateTime, fmtNum, today } from "../common/format";
import { Badge, Confirm, DataTable, ErrorBox, Field, Loading, Modal, Tabs, errMsg, useApi, useToast } from "../common/ui";

export const CATEGORIES: [string, string][] = [["klant", "Klant"], ["kantoor", "Kantoor"], ["leverancier", "Leverancier"], ["tankstation", "Tankstation"],
  ["laadpaal", "Laadpaal"], ["garage", "Garage"], ["magazijn", "Magazijn"], ["favoriet", "Favoriet"]];
const DAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"];
const COLORS: Record<string, string> = { groen: "#16a34a", oranje: "#ea8a0c", blauw: "#2563eb", grijs: "#6b7280", rood: "#dc2626" };
const LABEL: Record<string, string> = { onderweg: "Onderweg", tijdelijk_gestopt: "Tijdelijk gestopt", bij_klant: "Bij klant", geparkeerd: "Geparkeerd",
  probleem: "Registratieprobleem", prive: "Privé (geen positie)" };

function useTiles() {
  const s = useApi(() => api("/api/live-config").catch(() => ({})));
  return (s.data as any)?.kaart || {};
}

export function Locations() {
  const [tab, setTab] = useState("lijst");
  return (
    <div className="stack">
      <h1>Locaties</h1>
      <Tabs tabs={[["lijst", "Locaties"], ["import", "Importeren"], ["planning", "Werkplanning"]]} value={tab} onChange={setTab} />
      {tab === "lijst" && <PlaceList />}
      {tab === "import" && <PlaceImport />}
      {tab === "planning" && <Planning />}
    </div>
  );
}

function PlaceList() {
  const { can } = useAuth();
  const [cat, setCat] = useState("");
  const r = useApi(() => api<any[]>(`/api/places${cat ? `?category=${cat}` : ""}`), [cat]);
  const [edit, setEdit] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const toast = useToast();
  const remove = async () => { try { await api(`/api/places/${del.id}?bevestig=true`, { method: "DELETE" }); setDel(null); r.reload(); } catch (e) { toast(errMsg(e), "error"); } };
  return (
    <div className="stack">
      <div className="alert small">Bekende locaties worden in de app en bij GPS-boxen herkend binnen de straal (standaard 100 m, instelbaar 20–2000 m). Bij meerdere locaties dicht bij elkaar beslist de werkplanning; anders vraagt de app de bestuurder te kiezen. Privélocaties legt de bestuurder zelf vast en zijn hier niet zichtbaar.</div>
      <div className="row"><select value={cat} onChange={(e) => setCat(e.target.value)} style={{ width: "auto" }}><option value="">Alle soorten</option>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        {can("locaties") && <button className="primary" onClick={() => setEdit({})}>+ Locatie</button>}</div>
      {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <div className="card"><DataTable rows={r.data || []} rowKey={(p) => p.id} cols={[
        { key: "naam", label: "Naam" }, { key: "categorie", label: "Soort", render: (p) => CATEGORIES.find((c) => c[0] === p.categorie)?.[1] || p.categorie },
        { key: "bedrijf", label: "Bedrijf" }, { key: "adres", label: "Adres" }, { key: "objectnummer", label: "Object" },
        { key: "straal", label: "Straal", num: true, render: (p) => (p.straal ? `${p.straal} m` : "standaard") },
        { key: "lat", label: "Coördinaten", render: (p) => (p.lat != null ? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` : <Badge color="amber">ontbreekt</Badge>) },
        { key: "bezoekdagen", label: "Bezoekdagen", render: (p) => (p.bezoekdagen || []).map((d: number) => DAYS[d]).join(", ") },
        { key: "bezoeken", label: "Bezoeken", num: true }, { key: "laatste_bezoek", label: "Laatst", render: (p) => fmtDate(p.laatste_bezoek) },
        { key: "bron", label: "Bron" },
        { key: "id", label: "", render: (p) => can("locaties") ? <div className="row"><button className="small" onClick={() => setEdit(p)}>Wijzigen</button><button className="small danger" onClick={() => setDel(p)}>Verwijderen</button></div> : null },
      ]} /></div>}
      {edit && <PlaceForm initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); r.reload(); }} />}
      {del && <Confirm danger text={`Locatie "${del.naam}" verwijderen? Ritten blijven bewaard.`} onYes={remove} onNo={() => setDel(null)} />}
    </div>
  );
}

function PlaceForm({ initial, onClose, onSaved }: { initial: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>({
    name: initial.naam || "", category: initial.categorie || "klant", company: initial.bedrijf || "", street: initial.straat || "",
    house_number: initial.huisnummer || "", postcode: initial.postcode || "", city: initial.plaats || "", object_number: initial.objectnummer || "",
    location_type: initial.type || "", lat: initial.lat ?? "", lon: initial.lon ?? "", radius_m: initial.straal ?? "",
    visit_days: initial.bezoekdagen || [], visit_start: initial.bezoektijd || "", tijd_location_id: initial.tijd_locatie ?? null, note: initial.opmerking || "",
  });
  const toast = useToast();
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...f, lat: f.lat === "" ? null : Number(f.lat), lon: f.lon === "" ? null : Number(f.lon), radius_m: f.radius_m === "" ? null : Number(f.radius_m) };
    try {
      const r = initial.id ? await api(`/api/places/${initial.id}`, { method: "PUT", body }) : await api("/api/places", { body });
      if (r.lat == null) toast("Opgeslagen zonder coördinaten: vul ze in of controleer het adres; zonder coördinaten wordt de locatie niet herkend.", "info");
      onSaved();
    } catch (err) { toast(errMsg(err), "error"); }
  };
  return (
    <Modal title={initial.id ? "Locatie wijzigen" : "Locatie toevoegen"} onClose={onClose} wide>
      <form className="stack" onSubmit={save}>
        <div className="form">
          <Field label="Naam"><input value={f.name} onChange={(e) => set("name", e.target.value)} required /></Field>
          <Field label="Soort"><select value={f.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Bedrijf / klant"><input value={f.company} onChange={(e) => set("company", e.target.value)} /></Field>
          <Field label="Objectnummer"><input value={f.object_number} onChange={(e) => set("object_number", e.target.value)} /></Field>
          <Field label="Straat"><input value={f.street} onChange={(e) => set("street", e.target.value)} /></Field>
          <Field label="Huisnummer"><input value={f.house_number} onChange={(e) => set("house_number", e.target.value)} /></Field>
          <Field label="Postcode"><input value={f.postcode} onChange={(e) => set("postcode", e.target.value)} /></Field>
          <Field label="Plaats"><input value={f.city} onChange={(e) => set("city", e.target.value)} /></Field>
          <Field label="Soort locatie (bv. kantoorpand)"><input value={f.location_type} onChange={(e) => set("location_type", e.target.value)} /></Field>
          <Field label="Straal (m), leeg = standaard"><select value={String(f.radius_m)} onChange={(e) => set("radius_m", e.target.value)}><option value="">Standaard</option>{[50, 100, 150, 200, 300, 500].map((x) => <option key={x} value={x}>{x} m</option>)}</select></Field>
          <Field label="Breedtegraad (lat)"><input value={f.lat} onChange={(e) => set("lat", e.target.value)} inputMode="decimal" placeholder="leeg = opzoeken via adres" /></Field>
          <Field label="Lengtegraad (lon)"><input value={f.lon} onChange={(e) => set("lon", e.target.value)} inputMode="decimal" /></Field>
          <Field label="Vaste starttijd bezoek"><input type="time" value={f.visit_start} onChange={(e) => set("visit_start", e.target.value)} /></Field>
          <Field label="Tijdregistratie-locatie (id, voor inklokken)"><input value={f.tijd_location_id ?? ""} onChange={(e) => set("tijd_location_id", e.target.value ? Number(e.target.value) : null)} inputMode="numeric" /></Field>
        </div>
        <div className="row small">Vaste bezoekdagen: {DAYS.map((d, i) => <label key={d} className="row"><input type="checkbox" style={{ width: "auto" }} checked={f.visit_days.includes(i)} onChange={(e) => set("visit_days", e.target.checked ? [...f.visit_days, i].sort() : f.visit_days.filter((x: number) => x !== i))} />{d}</label>)}</div>
        <Field label="Opmerking"><input value={f.note} onChange={(e) => set("note", e.target.value)} /></Field>
        <div className="small muted">Zonder coördinaten zoekt de server ze op bij PDOK (gratis overheidsdienst; uit te zetten onder Beheer › Adressen).</div>
        <div><button className="primary">Opslaan</button></div>
      </form>
    </Modal>
  );
}

function PlaceImport() {
  const [file, setFile] = useState<File | null>(null);
  const [cat, setCat] = useState("klant");
  const [pre, setPre] = useState<any>(null);
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const send = async (voorbeeld: boolean) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("category", cat);
    fd.append("voorbeeld", voorbeeld ? "true" : "false");
    setBusy(true);
    try { const r = await api("/api/places/import", { form: fd }); if (voorbeeld) { setPre(r); setRes(null); } else { setRes(r); setPre(null); } } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  const tijd = async () => { setBusy(true); try { setRes(await api("/api/places/import-tijd", { body: {} })); } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); } };
  return (
    <div className="stack">
      <div className="card stack">
        <h3>Uit een bestand (CSV of Excel)</h3>
        <p className="small muted">Kolommen worden herkend aan de naam (bijv. naam, klant, adres, huisnummer, postcode, plaats, objectnummer, soort, lat, lon, straal, bezoekdagen). Uit CLEAN BUSINESS PRO: Klanten › "Locaties exporteren (CSV)". Bestaande locaties (zelfde externe id, of zelfde postcode + huisnummer + naam) worden bijgewerkt, niet dubbel aangemaakt.</p>
        <div className="row"><input type="file" accept=".csv,.txt,.xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} style={{ width: "auto" }} />
          <select value={cat} onChange={(e) => setCat(e.target.value)} style={{ width: "auto" }}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>Standaard: {l}</option>)}</select>
          <button disabled={!file || busy} onClick={() => send(true)}>Voorbeeld</button><button className="primary" disabled={!file || busy} onClick={() => send(false)}>Importeren</button></div>
        {pre && <div className="stack small"><div>{pre.regels} regels · herkende kolommen: {Object.entries(pre.koppeling).map(([k, v]) => `${k} ← ${v}`).join(", ")}</div>
          <div style={{ overflow: "auto" }}><table className="data"><thead><tr>{pre.kolommen.map((c: string) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{pre.voorbeeld.map((r: any, i: number) => <tr key={i}>{pre.kolommen.map((c: string) => <td key={c}>{String(r[c] ?? "")}</td>)}</tr>)}</tbody></table></div></div>}
      </div>
      <div className="card stack"><h3>Uit CLEAN TIJDREGISTRATIE PRO</h3>
        <p className="small muted">Neemt de klantlocaties over en koppelt ze voor inklokken bij aankomst. Vereist de koppeling onder Beheer › Koppelingen.</p>
        <div><button disabled={busy} onClick={tijd}>Locaties ophalen</button></div></div>
      {res && <div className="alert green small">Nieuw: <b>{res.nieuw}</b> · bijgewerkt: <b>{res.bijgewerkt}</b> · overgeslagen: {res.overgeslagen} · zonder coördinaten: {res.zonder_coordinaten}
        {res.fouten?.length > 0 && <ul>{res.fouten.slice(0, 20).map((f: string, i: number) => <li key={i}>{f}</li>)}</ul>}</div>}
    </div>
  );
}

function Planning() {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const r = useApi(() => api<any[]>(`/api/planning?d_from=${from}&d_to=${to}`), [from, to]);
  const ps = useApi(() => api<any[]>("/api/places"));
  const ds = useApi(() => api<any[]>("/api/drivers"));
  const [f, setF] = useState({ place_id: "", driver_id: "", visit_date: today(), start_time: "", end_time: "", note: "" });
  const toast = useToast();
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api("/api/planning", { body: { ...f, place_id: Number(f.place_id), driver_id: f.driver_id ? Number(f.driver_id) : null } }); r.reload(); } catch (err) { toast(errMsg(err), "error"); }
  };
  const del = async (id: number) => { try { await api(`/api/planning/${id}`, { method: "DELETE" }); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  return (
    <div className="stack">
      <div className="alert small">De werkplanning helpt bij het herkennen van de juiste klant als er meerdere locaties dicht bij elkaar liggen (bijv. in dezelfde straat), en toont op het live-dashboard de volgende bestemming.</div>
      <form className="card stack" onSubmit={add}><div className="form">
        <Field label="Locatie"><select value={f.place_id} onChange={(e) => setF({ ...f, place_id: e.target.value })} required><option value="">Kies…</option>{ps.data?.map((p) => <option key={p.id} value={p.id}>{p.naam}{p.adres ? ` · ${p.adres}` : ""}</option>)}</select></Field>
        <Field label="Bestuurder"><select value={f.driver_id} onChange={(e) => setF({ ...f, driver_id: e.target.value })}><option value="">Iedereen</option>{ds.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field label="Datum"><input type="date" value={f.visit_date} onChange={(e) => setF({ ...f, visit_date: e.target.value })} required /></Field>
        <Field label="Van"><input type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></Field>
        <Field label="Tot"><input type="time" value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} /></Field>
        <Field label="Opmerking"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div><div><button className="primary">Inplannen</button></div></form>
      <div className="row"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: "auto" }} /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: "auto" }} /></div>
      {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <div className="card"><DataTable rows={r.data || []} rowKey={(x) => x.id} cols={[
        { key: "visit_date", label: "Datum", render: (x) => fmtDate(x.visit_date) }, { key: "start_time", label: "Van" }, { key: "end_time", label: "Tot" },
        { key: "locatie", label: "Locatie" }, { key: "bestuurder", label: "Bestuurder" }, { key: "note", label: "Opmerking" },
        { key: "id", label: "", render: (x) => <button className="small danger" onClick={() => del(x.id)}>Verwijderen</button> }]} /></div>}
    </div>
  );
}

// ------------------------------------------------------------------ live-dashboard
export function LiveDashboard() {
  const r = useApi(() => api<any[]>("/api/live"));
  const tiles = useTiles();
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => {
    const i = setInterval(() => r.reload(), 20000);
    const stop = liveSocket((e) => { if (e.type === "live" || e.type === "rit") r.reload(); });
    return () => { clearInterval(i); stop(); };
  }, []);
  const rows = r.data || [];
  return (
    <div className="stack">
      <div className="page-head"><h1>Live</h1><div className="row small">{Object.entries({ onderweg: "groen", tijdelijk_gestopt: "oranje", bij_klant: "blauw", geparkeerd: "grijs", probleem: "rood" }).map(([k, c]) =>
        <span key={k} className="row"><span style={{ width: 12, height: 12, borderRadius: 6, background: COLORS[c], display: "inline-block" }} />{LABEL[k]}</span>)}</div></div>
      <div className="alert small">Alleen bestuurders met automatische rittenregistratie aan (eigen toestemming), alleen binnen de registratietijden. Bij privéritten wordt geen positie of route getoond. Alleen de laatste status wordt bewaard (2 dagen).</div>
      {r.loading && !r.data ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <>
        <LiveMap rows={rows} tiles={tiles} onSelect={setSel} />
        <div className="card"><DataTable search={false} rows={rows} rowKey={(x) => x.bestuurder_id} onRow={(x) => setSel(x.bestuurder_id)} empty="Nu niemand actief." cols={[
          { key: "status", label: "Status", render: (x) => <span className="row"><span style={{ width: 12, height: 12, borderRadius: 6, background: COLORS[x.kleur], display: "inline-block" }} />{LABEL[x.status] || x.status}{x.probleem ? ` · ${x.probleem}` : ""}</span> },
          { key: "bestuurder", label: "Bestuurder" }, { key: "voertuig", label: "Kenteken" },
          { key: "vertrek", label: "Vertrek", render: (x) => x.rit ? `${x.rit.vertrek} · ${x.rit.vertrekadres}` : "" },
          { key: "bestemming", label: "Bestemming", render: (x) => x.plaats || x.bestemming || "" },
          { key: "km", label: "Km", num: true, render: (x) => (x.rit?.km != null ? fmtNum(x.rit.km, 1) : "") },
          { key: "reistijd", label: "Reistijd", num: true, render: (x) => (x.rit ? `${x.rit.reistijd_min} min` : "") },
          { key: "stilstand_min", label: "Stilstand", num: true, render: (x) => (x.stilstand_min != null ? `${x.stilstand_min} min` : "") },
          { key: "bezocht", label: "Vandaag bezocht", render: (x) => (x.bezocht || []).map((b: any) => `${b.aankomst} ${b.naam}`).join(", ") },
        ]} /></div>
      </>}
      {sel != null && <DayRoute driverId={sel} name={rows.find((x) => x.bestuurder_id === sel)?.bestuurder || ""} tiles={tiles} onClose={() => setSel(null)} />}
    </div>
  );
}

function LiveMap({ rows, tiles, onSelect }: { rows: any[]; tiles: any; onSelect: (id: number) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    if (!el.current) return;
    map.current = L.map(el.current).setView([52.09, 5.23], 9);
    L.tileLayer(tiles.tegels || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: tiles.bron || "© OpenStreetMap-bijdragers" }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, [tiles.tegels]);
  useEffect(() => {
    if (!layer.current || !map.current) return;
    layer.current.clearLayers();
    const pts: [number, number][] = [];
    for (const x of rows) {
      if (x.lat == null) continue;
      pts.push([x.lat, x.lon]);
      L.circleMarker([x.lat, x.lon], { radius: 10, color: "#fff", weight: 2, fillColor: COLORS[x.kleur] || COLORS.grijs, fillOpacity: 1 })
        .addTo(layer.current).bindTooltip(`${x.bestuurder} · ${x.voertuig} · ${LABEL[x.status] || x.status}`).on("click", () => onSelect(x.bestuurder_id));
      if (x.rit?.laatste && x.status === "onderweg") L.polyline([[x.rit.laatste[0], x.rit.laatste[1]], [x.lat, x.lon]], { color: COLORS.groen }).addTo(layer.current);
    }
    if (pts.length) map.current.fitBounds(L.latLngBounds(pts).pad(0.3), { maxZoom: 14 });
  }, [JSON.stringify(rows)]);
  return <div ref={el} style={{ height: 420, borderRadius: 10, overflow: "hidden" }} role="img" aria-label="Kaart met actieve voertuigen" />;
}

function DayRoute({ driverId, name, tiles, onClose }: { driverId: number; name: string; tiles: any; onClose: () => void }) {
  const [day, setDay] = useState(today());
  const r = useApi(() => api<any[]>(`/api/live/${driverId}/route?day=${day}`), [driverId, day]);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || !r.data) return;
    const m = L.map(el.current);
    L.tileLayer(tiles.tegels || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: tiles.bron || "© OpenStreetMap-bijdragers" }).addTo(m);
    const all: [number, number][] = [];
    r.data.forEach((t, i) => {
      if (!t.punten.length) return;
      all.push(...t.punten);
      L.polyline(t.punten, { color: i % 2 ? "#1f6feb" : "#16a34a", weight: 4 }).addTo(m).bindTooltip(`${t.ritnummer} ${t.vertrek}–${t.aankomst || ""}`);
      L.circleMarker(t.punten[t.punten.length - 1], { radius: 6, color: "#fff", weight: 2, fillColor: "#2563eb", fillOpacity: 1 }).addTo(m).bindTooltip(t.naar || "");
    });
    if (all.length) m.fitBounds(L.latLngBounds(all).pad(0.2)); else m.setView([52.09, 5.23], 9);
    return () => { m.remove(); };
  }, [JSON.stringify(r.data), tiles.tegels]);
  return (
    <Modal title={`Dagroute ${name}`} onClose={onClose} wide>
      <div className="stack">
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: "auto" }} />
        {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <>
          <div ref={el} style={{ height: 360, borderRadius: 10, overflow: "hidden" }} />
          <DataTable search={false} rows={r.data || []} rowKey={(t) => t.ritnummer} empty="Geen zakelijke ritten op deze dag." cols={[
            { key: "ritnummer", label: "Rit" }, { key: "vertrek", label: "Vertrek" }, { key: "aankomst", label: "Aankomst" }, { key: "van", label: "Van" }, { key: "naar", label: "Naar" },
            { key: "km", label: "Km", num: true }]} />
        </>}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ voertuigherkenning (bij een voertuig)
export function VehicleRecognition({ vehicleId }: { vehicleId: number }) {
  const { can } = useAuth();
  const r = useApi(() => api(`/api/vehicles/${vehicleId}/recognition`), [vehicleId]);
  const ds = useApi(() => api<any[]>("/api/drivers"));
  const [f, setF] = useState({ kind: "bluetooth", identifier: "", label: "" });
  const [sel, setSel] = useState<number[] | null>(null);
  const toast = useToast();
  if (r.loading) return <div className="card"><Loading /></div>;
  if (r.error) return <div className="card"><ErrorBox error={r.error} /></div>;
  const chosen = sel ?? r.data.bestuurders;
  const add = async (e: React.FormEvent) => { e.preventDefault(); try { await api(`/api/vehicles/${vehicleId}/links`, { body: f }); setF({ kind: "bluetooth", identifier: "", label: "" }); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  const del = async (id: number) => { try { await api(`/api/vehicles/${vehicleId}/links/${id}`, { method: "DELETE" }); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  const saveDrivers = async () => { try { await api(`/api/vehicles/${vehicleId}/drivers`, { method: "PUT", body: { driver_ids: chosen } }); toast("Opgeslagen", "ok"); setSel(null); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  return (
    <div className="card stack">
      <h3>Automatische herkenning</h3>
      <p className="small muted">Koppel de Bluetooth van de auto (MAC-adres of naam zoals de telefoon hem ziet; op de iPhone de naam van de audioverbinding of CarPlay). Elke koppeling hoort bij precies één voertuig. Een GPS-box koppelt u onder Hardwaremodules.</p>
      <DataTable search={false} rows={r.data.koppelingen} rowKey={(l) => l.id} empty="Nog geen koppeling." cols={[{ key: "kind", label: "Soort" }, { key: "identifier", label: "Id / naam" }, { key: "label", label: "Omschrijving" },
        { key: "id", label: "", render: (l) => can("voertuigen") ? <button className="small danger" onClick={() => del(l.id)}>Verwijderen</button> : null }]} />
      {can("voertuigen") && <form className="row" onSubmit={add}>
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} style={{ width: "auto" }}><option value="bluetooth">Bluetooth</option><option value="carplay">CarPlay</option><option value="android_auto">Android Auto</option></select>
        <input placeholder="bv. 00:1A:7D:DA:71:13 of 'VW Bluetooth'" value={f.identifier} onChange={(e) => setF({ ...f, identifier: e.target.value })} required />
        <input placeholder="Omschrijving" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} style={{ maxWidth: 180 }} />
        <button className="primary">Koppelen</button></form>}
      <h3>Toegestane bestuurders</h3>
      <p className="small muted">Leeg = iedereen mag deze auto gebruiken. Een bestuurder kan meerdere auto's hebben en een auto meerdere bestuurders.</p>
      <div className="row small">{ds.data?.map((d) => <label key={d.id} className="row"><input type="checkbox" style={{ width: "auto" }} disabled={!can("voertuigen")} checked={chosen.includes(d.id)}
        onChange={(e) => setSel(e.target.checked ? [...chosen, d.id] : chosen.filter((x: number) => x !== d.id))} />{d.name}</label>)}</div>
      {sel && <div><button className="primary" onClick={saveDrivers}>Bestuurders opslaan</button></div>}
    </div>
  );
}

export function AutoDeviceFields({ dev, drivers, onSaved }: { dev: any; drivers: any[]; onSaved: () => void }) {
  const toast = useToast();
  const [driver, setDriver] = useState(dev.driver_id ? String(dev.driver_id) : "");
  const save = async (auto: boolean) => {
    try {
      await api(`/api/hardware/${dev.id}`, { method: "PUT", body: { name: dev.name, kind: dev.kind, device_ident: dev.device_ident, vehicle_id: dev.vehicle_id, active: dev.active, auto_trips: auto, driver_id: driver ? Number(driver) : null } });
      onSaved();
    } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <div className="row small">
      <select value={driver} onChange={(e) => setDriver(e.target.value)} style={{ width: "auto" }}><option value="">Bestuurder…</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <button className="small" onClick={() => save(!dev.auto_trips)}>{dev.auto_trips ? "Automatische ritten uit" : "Automatische ritten aan"}</button>
      {dev.auto_trips && <Badge color="green">auto · {dev.auto_status}</Badge>}
    </div>
  );
}

export function fmtWhen(x: string | null) { return x ? fmtDateTime(x) : ""; }
