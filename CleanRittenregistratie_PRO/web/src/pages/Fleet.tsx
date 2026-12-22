// Vloot: voertuigen (RDW-opzoeken, kentekenbewijs scannen met controle, documentenvak), bestuurders, favorieten,
// hardwaremodules (GPS-box/OBD-II via OsmAnd-protocol) en instellingen voor ritsoorten en kilometervergoeding.
import React, { useState } from "react";
import { api, blobUrl } from "../common/api";
import { useAuth } from "../common/auth";
import { fmtDate, fmtDateTime, fmtNum } from "../common/format";
import { PhotoButton } from "../common/qr";
import { AutoDeviceFields, VehicleRecognition } from "./Locations";
import { Badge, Confirm, DataTable, ErrorBox, Field, Loading, Modal, errMsg, navigate, useApi, usePath, useToast } from "../common/ui";

const EMPTY = { plate: "", brand: "", model: "", vehicle_type: "Personenauto", fuel: "", color: "", vin: "", first_admission: "", apk_expiry: "",
  catalog_price: "", co2: "", seats: "", mass_empty: "", ownership: "eigendom", lessor: "", contract_number: "", lease_end: "", insurer: "", policy_number: "",
  insurance_expiry: "", fuel_card: "", available_from: "", available_until: "", driver_id: "", start_km: 0, service_due_date: "", service_due_km: "",
  bijtelling_pct: "", no_private_use: false, rdw: {}, active: true, note: "" };
const NUMS = ["catalog_price", "co2", "seats", "mass_empty", "start_km", "service_due_km", "bijtelling_pct", "driver_id"];
const DATES = ["first_admission", "apk_expiry", "lease_end", "insurance_expiry", "available_from", "available_until", "service_due_date"];

function clean(f: any) {
  const o: any = { ...f };
  for (const k of NUMS) o[k] = o[k] === "" || o[k] == null ? (k === "start_km" ? 0 : null) : Number(o[k]);
  for (const k of DATES) o[k] = o[k] || null;
  for (const k of ["id", "created_at", "updated_at", "bestuurder", "laatste_km", "prive_km_dit_jaar", "documenten", "km_standen", "herinneringen", "rdw_checked_at"]) delete o[k];
  return o;
}

export function Vehicles() {
  const path = usePath().split("?")[0];
  const m = path.match(/^\/voertuigen\/(\d+)/);
  const r = useApi(() => api<any[]>("/api/vehicles"));
  const [form, setForm] = useState<any>(null);
  const { can } = useAuth();
  if (m) return <VehicleDetail id={Number(m[1])} />;
  return (
    <div className="stack">
      <div className="page-head"><h1>Voertuigen</h1>{can("voertuigen") && <button className="primary" onClick={() => setForm({ ...EMPTY })}>+ Voertuig</button>}</div>
      {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <div className="card"><DataTable rows={r.data || []} onRow={(v) => navigate(`/voertuigen/${v.id}`)} cols={[
        { key: "plate", label: "Kenteken", render: (v) => <b>{v.plate}</b> }, { key: "brand", label: "Merk/type", render: (v) => `${v.brand} ${v.model}` },
        { key: "fuel", label: "Brandstof" }, { key: "ownership", label: "Eigendom" }, { key: "bestuurder", label: "Vaste bestuurder" },
        { key: "laatste_km", label: "Km-stand", num: true, render: (v) => fmtNum(v.laatste_km, 0) },
        { key: "apk_expiry", label: "APK tot", render: (v) => fmtDate(v.apk_expiry) },
        { key: "prive_km_dit_jaar", label: "Privé km dit jaar", num: true },
        { key: "active", label: "Status", render: (v) => (v.active ? <Badge color="green">actief</Badge> : <Badge>inactief</Badge>) }]} /></div>}
      {form && <VehicleForm initial={form} onClose={() => setForm(null)} onSaved={(v) => { setForm(null); r.reload(); navigate(`/voertuigen/${v.id}`); }} />}
    </div>
  );
}

function VehicleDetail({ id }: { id: number }) {
  const r = useApi(() => api(`/api/vehicles/${id}`), [id]);
  const { can } = useAuth();
  const [edit, setEdit] = useState(false);
  const [doc, setDoc] = useState(false);
  const [del, setDel] = useState<any>(null);
  const toast = useToast();
  if (r.loading) return <Loading />;
  if (r.error) return <ErrorBox error={r.error} />;
  const v = r.data;
  const openFile = async (d: any) => { try { window.open(await blobUrl(`/api/vehicles/${id}/documents/${d.id}/file`), "_blank"); } catch (e) { toast(errMsg(e), "error"); } };
  const removeDoc = async () => { try { await api(`/api/vehicles/${id}/documents/${del.id}?bevestig=true`, { method: "DELETE" }); setDel(null); r.reload(); } catch (e) { toast(errMsg(e), "error"); } };
  const kv = (l: string, x: any) => (x == null || x === "" ? null : <div className="row between small"><span className="muted">{l}</span><b>{x}</b></div>);
  return (
    <div className="stack">
      <div className="page-head"><h1>{v.plate} · {v.brand} {v.model}</h1><div className="row"><button onClick={() => navigate("/voertuigen")}>← Terug</button>{can("voertuigen") && <button className="primary" onClick={() => setEdit(true)}>✎ Wijzigen</button>}</div></div>
      {v.herinneringen.map((h: any, i: number) => <div key={i} className={`alert small ${h.ernst === "hoog" ? "red" : "amber"}`}>{h.tekst}</div>)}
      <div className="grid g3">
        <div className="card stack"><h3>Voertuig</h3>
          {kv("Soort", v.vehicle_type)}{kv("Brandstof", v.fuel)}{kv("Kleur", v.color)}{kv("VIN", v.vin)}{kv("1e toelating", fmtDate(v.first_admission))}{kv("APK tot", fmtDate(v.apk_expiry))}
          {kv("Cataloguswaarde", v.catalog_price != null ? `€ ${fmtNum(v.catalog_price, 0)}` : null)}{kv("CO₂", v.co2 != null ? `${v.co2} g/km` : null)}{kv("Zitplaatsen", v.seats)}{kv("Massa leeg", v.mass_empty)}
          {v.rdw_checked_at && <div className="small muted">RDW gecontroleerd: {fmtDateTime(v.rdw_checked_at)}</div>}</div>
        <div className="card stack"><h3>Gebruik</h3>
          {kv("Eigendom", v.ownership)}{kv("Leasemaatschappij", v.lessor)}{kv("Contract", v.contract_number)}{kv("Lease tot", fmtDate(v.lease_end))}
          {kv("Verzekeraar", v.insurer)}{kv("Polis", v.policy_number)}{kv("Verzekerd tot", fmtDate(v.insurance_expiry))}{kv("Tankpas (laatste cijfers)", v.fuel_card)}
          {kv("Beschikbaar", `${fmtDate(v.available_from) || "—"} t/m ${fmtDate(v.available_until) || "—"}`)}{kv("Vaste bestuurder", v.bestuurder)}
          {kv("Bijtelling", v.bijtelling_pct != null ? `${v.bijtelling_pct}%` : null)}{v.no_private_use && <Badge color="blue">Verklaring geen privégebruik</Badge>}</div>
        <div className="card stack"><h3>Kilometers en onderhoud</h3>
          {kv("Laatste km-stand", fmtNum(v.laatste_km, 0))}{kv("Privé km dit jaar", v.prive_km_dit_jaar)}{kv("Onderhoud op datum", fmtDate(v.service_due_date))}{kv("Onderhoud bij km", v.service_due_km)}
          {v.note && <div className="small">{v.note}</div>}</div>
      </div>
      <div className="card stack">
        <div className="row between"><h3>Documentenvak</h3>{can("documenten") && <button onClick={() => setDoc(true)}>+ Document</button>}</div>
        <DataTable search={false} rows={v.documenten} cols={[{ key: "kind", label: "Soort" }, { key: "title", label: "Titel" }, { key: "expires", label: "Geldig tot", render: (d) => fmtDate(d.expires) },
          { key: "note", label: "Opmerking" },
          { key: "file_id", label: "", render: (d) => <div className="row">{d.file_id && <button className="small" onClick={() => openFile(d)}>Openen</button>}{can("documenten") && <button className="small danger" onClick={() => setDel(d)}>Verwijderen</button>}</div> }]} />
      </div>
      <VehicleRecognition vehicleId={id} />
      <div className="card stack"><h3>Laatste km-standen</h3>
        <DataTable search={false} rows={v.km_standen} cols={[{ key: "created_at", label: "Vastgelegd op", render: (k) => fmtDateTime(k.created_at) }, { key: "kind", label: "Soort" }, { key: "km", label: "Km", num: true },
          { key: "ocr_value", label: "OCR", num: true }, { key: "corrected", label: "Gecorrigeerd", render: (k) => (k.corrected ? "ja" : "") },
          { key: "warnings", label: "Waarschuwingen", render: (k) => (k.warnings || []).map((w: any) => w.tekst).join("; ") }]} /></div>
      {edit && <VehicleForm initial={v} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); r.reload(); }} />}
      {doc && <DocForm vid={id} onClose={() => setDoc(false)} onSaved={() => { setDoc(false); r.reload(); }} />}
      {del && <Confirm danger text={`Document "${del.title}" definitief verwijderen?`} onYes={removeDoc} onNo={() => setDel(null)} />}
    </div>
  );
}

function VehicleForm({ initial, onClose, onSaved }: { initial: any; onClose: () => void; onSaved: (v: any) => void }) {
  const ds = useApi(() => api<any[]>("/api/drivers"));
  const [f, setF] = useState<any>(() => { const o: any = { ...EMPTY }; for (const k of Object.keys(EMPTY)) if (initial[k] != null) o[k] = initial[k]; return o; });
  const [busy, setBusy] = useState(false);
  const [scanInfo, setScanInfo] = useState("");
  const toast = useToast();
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const rdw = async () => {
    setBusy(true);
    try {
      const r = await api(`/api/rdw/${encodeURIComponent(f.plate)}`);
      setF((x: any) => ({ ...x, brand: r.merk || x.brand, model: r.model || x.model, vehicle_type: r.voertuigsoort || x.vehicle_type, fuel: r.brandstof || x.fuel,
        color: r.kleur || x.color, first_admission: r.datum_eerste_toelating || x.first_admission, apk_expiry: r.apk_vervaldatum || x.apk_expiry,
        catalog_price: r.catalogusprijs ?? x.catalog_price, co2: r.co2 ?? x.co2, seats: r.zitplaatsen ?? x.seats, mass_empty: r.massa_ledig ?? x.mass_empty, rdw: r }));
      toast("Gegevens van de RDW ingevuld — controleer ze", "ok");
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  const scan = async (file: File) => {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("photo", file);
      const r = await api("/api/vehicles/scan-registration", { form: fd });
      const v = r.velden || {};
      setF((x: any) => ({ ...x, plate: v.kenteken || x.plate, brand: v.merk || x.brand, model: v.handelsbenaming || x.model, vin: v.vin || x.vin, first_admission: v.datum_eerste_toelating || x.first_admission }));
      setScanInfo(`Herkend: ${Object.entries(v).map(([k, val]) => `${k} ${val}`).join(", ") || "niets"}. De foto is niet opgeslagen; naam, adres en tenaamstellingscode worden niet gelezen of bewaard. Controleer alle velden.`);
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const v = initial.id ? await api(`/api/vehicles/${initial.id}`, { method: "PUT", body: clean(f) }) : await api("/api/vehicles", { body: clean(f) });
      toast("Opgeslagen", "ok");
      onSaved(v);
    } catch (err) { toast(errMsg(err), "error"); } finally { setBusy(false); }
  };
  const inp = (k: string, l: string, type = "text") => <Field label={l}><input type={type} value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></Field>;
  return (
    <Modal title={initial.id ? `Voertuig ${initial.plate}` : "Nieuw voertuig"} onClose={onClose} wide>
      <form className="stack" onSubmit={save}>
        <div className="row"><PhotoButton label="Kentekenbewijs scannen" onFile={scan} /><button type="button" onClick={rdw} disabled={busy || f.plate.replace(/[^A-Za-z0-9]/g, "").length !== 6}>🔎 RDW opzoeken</button></div>
        {scanInfo && <div className="alert small">{scanInfo}</div>}
        <div className="form">
          <Field label="Kenteken"><input value={f.plate} onChange={(e) => set("plate", e.target.value.toUpperCase())} required /></Field>
          {inp("brand", "Merk")}{inp("model", "Model / handelsbenaming")}{inp("vehicle_type", "Voertuigsoort")}{inp("fuel", "Brandstof")}{inp("color", "Kleur")}{inp("vin", "VIN (chassisnummer)")}
          {inp("first_admission", "Datum eerste toelating", "date")}{inp("apk_expiry", "APK vervaldatum", "date")}{inp("catalog_price", "Cataloguswaarde (€)", "number")}{inp("co2", "CO₂ (g/km)", "number")}
          {inp("seats", "Zitplaatsen", "number")}{inp("mass_empty", "Massa leeg (kg)", "number")}
          <Field label="Eigendom"><select value={f.ownership} onChange={(e) => set("ownership", e.target.value)}><option value="eigendom">Eigendom zaak</option><option value="lease">Lease</option><option value="huur">Huur</option><option value="prive">Privéauto bestuurder</option></select></Field>
          {inp("lessor", "Leasemaatschappij")}{inp("contract_number", "Contractnummer")}{inp("lease_end", "Einde lease", "date")}{inp("insurer", "Verzekeraar")}{inp("policy_number", "Polisnummer")}{inp("insurance_expiry", "Verzekerd tot", "date")}
          <Field label="Tankpas — alleen laatste 4 cijfers"><input value={f.fuel_card} maxLength={8} onChange={(e) => set("fuel_card", e.target.value.replace(/\D/g, ""))} /></Field>
          {inp("available_from", "Beschikbaar vanaf", "date")}{inp("available_until", "Beschikbaar tot", "date")}
          <Field label="Vaste bestuurder"><select value={f.driver_id ?? ""} onChange={(e) => set("driver_id", e.target.value)}><option value="">—</option>{ds.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
          {inp("start_km", "Km-stand bij registratie", "number")}{inp("service_due_date", "Onderhoud op datum", "date")}{inp("service_due_km", "Onderhoud bij km-stand", "number")}{inp("bijtelling_pct", "Bijtelling (%)", "number")}
          <label className="row small"><input type="checkbox" checked={f.no_private_use} onChange={(e) => set("no_private_use", e.target.checked)} style={{ width: "auto" }} />Verklaring geen privégebruik (privéritten worden geweigerd)</label>
          <label className="row small"><input type="checkbox" checked={f.active} onChange={(e) => set("active", e.target.checked)} style={{ width: "auto" }} />Actief</label>
          <Field label="Opmerking (geen tenaamstellingscode)" full><input value={f.note} onChange={(e) => set("note", e.target.value)} /></Field>
        </div>
        <div><button className="primary" disabled={busy}>Opslaan</button></div>
      </form>
    </Modal>
  );
}

function DocForm({ vid, onClose, onSaved }: { vid: number; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState("verzekering");
  const [title, setTitle] = useState("");
  const [expires, setExpires] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const toast = useToast();
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append("kind", kind); fd.append("title", title); fd.append("note", note);
    if (expires) fd.append("expires", expires);
    if (file) fd.append("file", file);
    try { await api(`/api/vehicles/${vid}/documents`, { form: fd }); toast("Document opgeslagen (versleuteld)", "ok"); onSaved(); } catch (err) { toast(errMsg(err), "error"); }
  };
  return (
    <Modal title="Document toevoegen" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Soort"><select value={kind} onChange={(e) => setKind(e.target.value)}>{["kentekenbewijs", "verzekering", "lease", "apk", "onderhoud", "schade", "boete", "overig"].map((k) => <option key={k}>{k}</option>)}</select></Field>
        <Field label="Titel"><input value={title} onChange={(e) => setTitle(e.target.value)} required /></Field>
        <Field label="Geldig tot (herinnering)"><input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></Field>
        <Field label="Opmerking"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Field label="Bestand (PDF of foto)"><input type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>
        {kind === "kentekenbewijs" && <div className="alert amber small">Maak de tenaamstellingscode onleesbaar voordat u een kopie van het kentekenbewijs opslaat.</div>}
        <div><button className="primary">Opslaan</button></div>
      </form>
    </Modal>
  );
}

export function Drivers() {
  const r = useApi(() => api<any[]>("/api/drivers"));
  const [form, setForm] = useState<any>(null);
  const { can } = useAuth();
  return (
    <div className="stack">
      <div className="page-head"><h1>Bestuurders</h1>{can("bestuurders") && <button className="primary" onClick={() => setForm({ name: "", email: "", phone: "", personnel_number: "", license_expiry: "", reimburse_own_car: false, active: true, note: "" })}>+ Bestuurder</button>}</div>
      <p className="small muted">Een bestuurder logt in met een account (Beheer → Accounts bestuurders). Het personeelsnummer koppelt aan CLEAN TIJDREGISTRATIE PRO.</p>
      {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <div className="card"><DataTable rows={r.data || []} onRow={can("bestuurders") ? setForm : undefined} cols={[
        { key: "name", label: "Naam" }, { key: "personnel_number", label: "Personeelsnr." }, { key: "email", label: "E-mail" }, { key: "phone", label: "Telefoon" },
        { key: "license_expiry", label: "Rijbewijs tot", render: (d) => fmtDate(d.license_expiry) }, { key: "reimburse_own_car", label: "Km-vergoeding eigen auto", render: (d) => (d.reimburse_own_car ? "ja" : "") },
        { key: "account", label: "Account", render: (d) => (d.account ? "✔" : "") }, { key: "actieve_rit", label: "Onderweg", render: (d) => (d.actieve_rit ? <Badge color="green">onderweg</Badge> : "") },
        { key: "active", label: "Status", render: (d) => (d.active ? "actief" : "inactief") }]} /></div>}
      {form && <DriverForm initial={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); r.reload(); }} />}
    </div>
  );
}

function DriverForm({ initial, onClose, onSaved }: { initial: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>({ name: initial.name, email: initial.email || "", phone: initial.phone || "", personnel_number: initial.personnel_number || "", license_expiry: initial.license_expiry || "", reimburse_own_car: !!initial.reimburse_own_car, active: initial.active !== false, note: initial.note || "" });
  const toast = useToast();
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...f, license_expiry: f.license_expiry || null };
    try { initial.id ? await api(`/api/drivers/${initial.id}`, { method: "PUT", body }) : await api("/api/drivers", { body }); toast("Opgeslagen", "ok"); onSaved(); } catch (err) { toast(errMsg(err), "error"); }
  };
  return (
    <Modal title={initial.id ? initial.name : "Nieuwe bestuurder"} onClose={onClose}>
      <form className="stack" onSubmit={save}><div className="form">
        <Field label="Naam"><input value={f.name} onChange={(e) => set("name", e.target.value)} required /></Field>
        <Field label="Personeelsnummer"><input value={f.personnel_number} onChange={(e) => set("personnel_number", e.target.value)} /></Field>
        <Field label="E-mail"><input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <Field label="Telefoon"><input value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
        <Field label="Rijbewijs geldig tot"><input type="date" value={f.license_expiry} onChange={(e) => set("license_expiry", e.target.value)} /></Field>
        <label className="row small"><input type="checkbox" checked={f.reimburse_own_car} onChange={(e) => set("reimburse_own_car", e.target.checked)} style={{ width: "auto" }} />Km-vergoeding voor eigen auto</label>
        <label className="row small"><input type="checkbox" checked={f.active} onChange={(e) => set("active", e.target.checked)} style={{ width: "auto" }} />Actief</label>
        <Field label="Opmerking" full><input value={f.note} onChange={(e) => set("note", e.target.value)} /></Field>
      </div><div><button className="primary">Opslaan</button></div></form>
    </Modal>
  );
}

export function Hardware() {
  const r = useApi(() => api<any[]>("/api/hardware"));
  const vs = useApi(() => api<any[]>("/api/vehicles"));
  const ds = useApi(() => api<any[]>("/api/drivers"));
  const [f, setF] = useState({ name: "", kind: "gps-box", device_ident: "", vehicle_id: "" });
  const [created, setCreated] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const toast = useToast();
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try { setCreated(await api("/api/hardware", { body: { ...f, vehicle_id: f.vehicle_id ? Number(f.vehicle_id) : null } })); setF({ name: "", kind: "gps-box", device_ident: "", vehicle_id: "" }); r.reload(); } catch (err) { toast(errMsg(err), "error"); }
  };
  const toggle = async (d: any) => { try { await api(`/api/hardware/${d.id}`, { method: "PUT", body: { name: d.name, kind: d.kind, device_ident: d.device_ident, vehicle_id: d.vehicle_id, active: !d.active, auto_trips: d.auto_trips, driver_id: d.driver_id } }); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  const remove = async () => { try { await api(`/api/hardware/${del.id}?bevestig=true`, { method: "DELETE" }); setDel(null); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  const plate = (id: number) => vs.data?.find((v) => v.id === id)?.plate || "";
  return (
    <div className="stack">
      <h1>Hardwaremodules</h1>
      <div className="alert small">Optionele aparte module voor een vaste GPS-box of OBD-II-tracker met het open <b>OsmAnd-protocol</b> (bijvoorbeeld via Traccar Client of een box die dit ondersteunt). Vereist eigen hardware en een server die vanaf internet bereikbaar is (HTTPS). Posities worden <b>alleen</b> opgeslagen tijdens een actieve zakelijke rit van het gekoppelde voertuig met een ritsoort waarvoor GPS is toegestaan; alle andere posities worden direct weggegooid (geteld als "genegeerd"). Informeer bestuurders en leg de grondslag vast (AVG).<br />Met <b>Automatische ritten</b> start en stopt de server zelf ritten op basis van de posities van de box (dezelfde regels als de app: registratietijden, stilstand, klantherkenning). Stuurt de box <code>odometer</code> (meters) mee, dan zijn de km-standen <b>gemeten</b>; anders berekend. <code>ignition=true/false</code> telt als contact aan/uit.</div>
      <form className="card stack" onSubmit={add}><h3>Apparaat toevoegen</h3><div className="form">
        <Field label="Naam"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="Soort"><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="gps-box">GPS-box</option><option value="obd-ii">OBD-II-tracker</option></select></Field>
        <Field label="Apparaat-id (zoals ingesteld in de box)"><input value={f.device_ident} onChange={(e) => setF({ ...f, device_ident: e.target.value })} required pattern="[A-Za-z0-9_.:\-]{3,64}" /></Field>
        <Field label="Voertuig"><select value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })}><option value="">—</option>{vs.data?.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}</select></Field>
      </div><div><button className="primary">Toevoegen</button></div></form>
      {created && <div className="card stack"><b>Apparaat aangemaakt. Het token wordt maar één keer getoond:</b><code style={{ wordBreak: "break-all" }}>{created.osmand_url}</code><div className="small muted">{created.uitleg}</div><div><button onClick={() => navigator.clipboard?.writeText(created.osmand_url)}>Kopiëren</button> <button onClick={() => setCreated(null)}>Sluiten</button></div></div>}
      {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <div className="card"><DataTable rows={r.data || []} cols={[
        { key: "name", label: "Naam" }, { key: "kind", label: "Soort" }, { key: "device_ident", label: "Apparaat-id" }, { key: "vehicle_id", label: "Voertuig", render: (d) => plate(d.vehicle_id) },
        { key: "last_seen", label: "Laatst gezien", render: (d) => fmtDateTime(d.last_seen) }, { key: "accepted", label: "Opgeslagen", num: true }, { key: "discarded", label: "Genegeerd", num: true },
        { key: "auto_trips", label: "Automatische ritten", render: (d) => <AutoDeviceFields dev={d} drivers={ds.data || []} onSaved={r.reload} /> },
        { key: "active", label: "", render: (d) => <div className="row"><button className="small" onClick={() => toggle(d)}>{d.active ? "Uitzetten" : "Aanzetten"}</button><button className="small danger" onClick={() => setDel(d)}>Verwijderen</button></div> }]} /></div>}
      {del && <Confirm danger text={`Apparaat "${del.name}" verwijderen? Het token werkt daarna niet meer.`} onYes={remove} onNo={() => setDel(null)} />}
    </div>
  );
}

export function SharedFavorites() {
  const r = useApi(() => api<any[]>("/api/favorites"));
  const [f, setF] = useState({ name: "", address: "" });
  const toast = useToast();
  const add = async (e: React.FormEvent) => { e.preventDefault(); try { await api("/api/favorites", { body: f }); setF({ name: "", address: "" }); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  const del = async (id: number) => { try { await api(`/api/favorites/${id}`, { method: "DELETE" }); r.reload(); } catch (err) { toast(errMsg(err), "error"); } };
  return (
    <div className="card stack">
      <h2>Gedeelde favoriete adressen</h2>
      <p className="small muted">Deze adressen ziet iedere chauffeur bij het starten en stoppen van een rit (bijv. kantoor Zeist, vaste klanten).</p>
      <form className="row" onSubmit={add}><input placeholder="Naam" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required style={{ maxWidth: 200 }} /><input placeholder="Adres" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} required /><button className="primary">Toevoegen</button></form>
      <DataTable search={false} rows={r.data || []} cols={[{ key: "name", label: "Naam" }, { key: "address", label: "Adres" }, { key: "id", label: "", render: (x) => <button className="small danger" onClick={() => del(x.id)}>Verwijderen</button> }]} />
    </div>
  );
}

/** Ritsoorten met fiscale behandeling (zakelijk/privé), vergoeding en of GPS is toegestaan. */
export function TripTypesSettings() {
  const s = useApi(() => api("/api/admin/settings"));
  const [list, setList] = useState<any[] | null>(null);
  const toast = useToast();
  const cur = list || s.data?.ritsoorten?.lijst;
  if (!cur) return <div className="card"><Loading /></div>;
  const upd = (i: number, k: string, v: any) => setList(cur.map((x: any, j: number) => (j === i ? { ...x, [k]: v } : x)));
  const save = async () => { try { await api("/api/admin/settings/ritsoorten", { method: "PUT", body: { lijst: cur } }); toast("Opgeslagen", "ok"); setList(null); s.reload(); } catch (e) { toast(errMsg(e), "error"); } };
  return (
    <div className="card stack">
      <h2>Ritsoorten</h2>
      <p className="small muted">Bepaal per ritsoort of deze fiscaal zakelijk of privé is (woon-werkverkeer is volgens de Belastingdienst zakelijk), of er kilometervergoeding geldt en of GPS gebruikt mag worden. Bij privé is GPS nooit mogelijk.</p>
      <div className="table-wrap"><table className="data"><thead><tr><th>Code</th><th>Naam</th><th>Fiscaal</th><th>Vergoeding</th><th>GPS toegestaan</th><th></th></tr></thead><tbody>
        {cur.map((x: any, i: number) => <tr key={i}>
          <td><input value={x.code} onChange={(e) => upd(i, "code", e.target.value.toLowerCase().replace(/[^a-z_]/g, ""))} style={{ width: 120 }} /></td>
          <td><input value={x.naam} onChange={(e) => upd(i, "naam", e.target.value)} /></td>
          <td><select value={x.fiscaal} onChange={(e) => upd(i, "fiscaal", e.target.value)}><option value="zakelijk">zakelijk</option><option value="prive">privé</option></select></td>
          <td><input type="checkbox" checked={!!x.vergoeding} onChange={(e) => upd(i, "vergoeding", e.target.checked)} /></td>
          <td><input type="checkbox" checked={!!x.gps && x.fiscaal === "zakelijk"} disabled={x.fiscaal !== "zakelijk"} onChange={(e) => upd(i, "gps", e.target.checked)} /></td>
          <td><button className="small danger" onClick={() => setList(cur.filter((_: any, j: number) => j !== i))} disabled={["zakelijk", "prive"].includes(x.code)}>×</button></td></tr>)}
      </tbody></table></div>
      <div className="row"><button onClick={() => setList([...cur, { code: "nieuw", naam: "Nieuwe soort", fiscaal: "zakelijk", vergoeding: true, gps: false }])}>+ Ritsoort</button><button className="primary" onClick={save}>Opslaan</button></div>
    </div>
  );
}

/** Kilometervergoeding per periode: niets hardgecodeerd, de administratie legt de tarieven per ingangsdatum vast. */
export function RatesSettings() {
  const s = useApi(() => api("/api/admin/settings"));
  const [list, setList] = useState<any[] | null>(null);
  const toast = useToast();
  const cur = list || s.data?.kilometervergoeding?.perioden;
  if (!cur) return <div className="card"><Loading /></div>;
  const upd = (i: number, k: string, v: any) => setList(cur.map((x: any, j: number) => (j === i ? { ...x, [k]: v } : x)));
  const save = async () => {
    const clean = cur.map((x: any) => ({ ...x, onbelast_max: Number(x.onbelast_max), uitbetaald: Number(x.uitbetaald) })).sort((a: any, b: any) => a.vanaf.localeCompare(b.vanaf));
    try { await api("/api/admin/settings/kilometervergoeding", { method: "PUT", body: { perioden: clean } }); toast("Opgeslagen", "ok"); setList(null); s.reload(); } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <div className="card stack">
      <h2>Kilometervergoeding per periode</h2>
      <p className="small muted">Onbelast maximum volgens de Belastingdienst: € 0,23 per km in 2024 en 2025, € 0,25 per km in 2026 (gecontroleerd op belastingdienst.nl, december 2026). Controleer bij elke jaarwisseling het actuele bedrag en voeg een nieuwe periode toe. "Uitbetaald" is wat Clean vergoedt; boven het onbelaste maximum is het meerdere belast loon.</p>
      <div className="table-wrap"><table className="data"><thead><tr><th>Vanaf</th><th>Onbelast max (€/km)</th><th>Uitbetaald (€/km)</th><th>Bron</th><th></th></tr></thead><tbody>
        {cur.map((x: any, i: number) => <tr key={i}>
          <td><input type="date" value={x.vanaf} onChange={(e) => upd(i, "vanaf", e.target.value)} /></td>
          <td><input type="number" step="0.01" min={0} value={x.onbelast_max} onChange={(e) => upd(i, "onbelast_max", e.target.value)} style={{ width: 100 }} /></td>
          <td><input type="number" step="0.01" min={0} value={x.uitbetaald} onChange={(e) => upd(i, "uitbetaald", e.target.value)} style={{ width: 100 }} /></td>
          <td><input value={x.bron || ""} onChange={(e) => upd(i, "bron", e.target.value)} /></td>
          <td><button className="small danger" onClick={() => setList(cur.filter((_: any, j: number) => j !== i))}>×</button></td></tr>)}
      </tbody></table></div>
      <div className="row"><button onClick={() => setList([...cur, { vanaf: `${new Date().getFullYear() + 1}-01-01`, onbelast_max: 0, uitbetaald: 0, bron: "" }])}>+ Periode</button><button className="primary" onClick={save}>Opslaan</button></div>
    </div>
  );
}
