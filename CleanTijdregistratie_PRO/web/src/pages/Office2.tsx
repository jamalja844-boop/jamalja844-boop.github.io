// Kantoor: planning (slepen en neerzetten), medewerkers, klanten/locaties met QR, loon, rapportages.
import React, { useRef, useState } from "react";
import { api, download } from "../common/api";
import { useAuth } from "../common/auth";
import { addDays, fmtDate, fmtHours, fmtMoney, isoDate, isoWeek, mondayOf, today } from "../common/format";
import { Badge, Confirm, DataTable, ErrorBox, Field, Loading, Modal, PeriodPicker, PeriodValue, StatusBadge, Tabs, errMsg, periodQuery, sum, useApi, useToast } from "../common/ui";
import { QrScanner } from "../common/qr";
import { canWriteNfc, parseCode, useNfc, writeNfc } from "../nfc";
import { STANDARD_WORK } from "../work";

const DAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"];

export function Planning() {
  const { can } = useAuth();
  const edit = can("planning");
  const [view, setView] = useState<"week" | "dag" | "maand">("week");
  const [ref, setRef] = useState(new Date());
  const mon = mondayOf(ref);
  const start = view === "maand" ? new Date(ref.getFullYear(), ref.getMonth(), 1) : view === "dag" ? ref : mon;
  const end = view === "maand" ? new Date(ref.getFullYear(), ref.getMonth() + 1, 0) : view === "dag" ? ref : addDays(mon, 6);
  const s = isoDate(start), e = isoDate(end);
  const sh = useApi(() => api<any[]>(`/api/shifts?start=${s}&end=${e}`), [s, e]);
  const emps = useApi(() => api<any[]>("/api/employees?active=true"));
  const toast = useToast();
  const [form, setForm] = useState<any>(null);
  const [over, setOver] = useState("");
  const [pub, setPub] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const move = async (shift: any, empId: number | null, date: string) => {
    if (!edit) return;
    try {
      const r = await api(`/api/shifts/${shift.id}`, { method: "PUT", body: { ...shift, employee_id: empId, date } });
      if (r.was_gepubliceerd) toast("Dienst verplaatst. Publiceer opnieuw om het rooster definitief te maken.", "info");
      sh.reload();
    } catch (er) { toast(errMsg(er), "error"); }
  };
  const step = (n: number) => setRef(view === "maand" ? new Date(ref.getFullYear(), ref.getMonth() + n, 1) : addDays(ref, view === "dag" ? n : 7 * n));
  const concept = (sh.data || []).filter((x) => x.status === "concept").length;
  const rows: { id: number | null; name: string }[] = [{ id: null, name: "Open diensten" }, ...(emps.data || []).map((x) => ({ id: x.id, name: x.name }))];
  const cell = (empId: number | null, d: string) => (sh.data || []).filter((x) => x.employee_id === empId && x.date === d);
  const ShiftCard = ({ x }: { x: any }) => (
    <div className={`shift ${x.status === "concept" ? "concept" : ""}`} draggable={edit} onDragStart={(ev) => ev.dataTransfer.setData("text/plain", String(x.id))} onClick={() => edit && setForm({ ...x })} title={x.task}>
      <b>{x.start}–{x.end}</b><div>{x.locatie}</div><div className="muted">{x.klant}</div>
    </div>
  );
  return (
    <div>
      <div className="page-head"><h1>Planning</h1>
        <div className="row">
          <select style={{ width: "auto" }} value={view} onChange={(ev) => setView(ev.target.value as any)}><option value="dag">Dag</option><option value="week">Week</option><option value="maand">Maand</option></select>
          <button onClick={() => step(-1)}>‹</button><b>{view === "week" ? `Week ${isoWeek(mon)[1]}` : view === "maand" ? ref.toLocaleDateString("nl-NL", { month: "long", year: "numeric" }) : fmtDate(s)}</b><button onClick={() => step(1)}>›</button>
          {edit && <><button onClick={() => setForm({ employee_id: null, location_id: "", date: s, start: "08:00", end: "12:00", pause_min: 0, task: "" })}>+ Dienst</button>
            {view === "week" && <button onClick={async () => { const r = await api(`/api/shifts/copy-week?src_monday=${isoDate(addDays(mon, -7))}&dst_monday=${isoDate(mon)}`, { method: "POST" }); toast(`${r.aangemaakt} diensten gekopieerd als concept`, "ok"); sh.reload(); }}>Vorige week kopiëren</button>}
            <button className="primary" disabled={!concept} onClick={() => setPub(true)}>Publiceren ({concept})</button></>}
        </div>
      </div>
      <div className="legend" style={{ marginBottom: 8 }}><span><i style={{ background: "var(--amber)" }} />concept (alleen zichtbaar voor planners)</span><span><i style={{ background: "var(--blue)" }} />gepubliceerd</span>{edit && <span>Sleep een dienst naar een andere medewerker of dag.</span>}</div>
      <ErrorBox error={sh.error} />
      {view === "week" && <div className="card table-wrap" style={{ maxHeight: "none" }}>
        <div className="cal">
          <div className="h">Medewerker</div>{days.map((d, i) => <div key={i} className="h">{DAYS[i]} {fmtDate(isoDate(d)).slice(0, 5)}</div>)}
          {rows.map((r) => (
            <React.Fragment key={String(r.id)}>
              <div style={{ fontWeight: 600 }}>{r.name}<div className="small muted">{fmtHours(sum((sh.data || []).filter((x) => x.employee_id === r.id), (x) => x.gepland_uren))}</div></div>
              {days.map((d) => { const ds = isoDate(d); const k = `${r.id}-${ds}`; return (
                <div key={k} className={`drop ${over === k ? "over" : ""}`} onDragOver={(ev) => { ev.preventDefault(); setOver(k); }} onDragLeave={() => setOver("")}
                  onDrop={(ev) => { ev.preventDefault(); setOver(""); const x = sh.data?.find((y) => y.id === Number(ev.dataTransfer.getData("text/plain"))); if (x) move(x, r.id, ds); }}
                  onDoubleClick={() => edit && setForm({ employee_id: r.id, location_id: "", date: ds, start: "08:00", end: "12:00", pause_min: 0, task: "" })}>
                  {cell(r.id, ds).map((x) => <ShiftCard key={x.id} x={x} />)}
                </div>); })}
            </React.Fragment>
          ))}
        </div>
      </div>}
      {view === "dag" && <div className="card"><DataTable rows={sh.data || []} onRow={(x) => edit && setForm({ ...x })} cols={[
        { key: "start", label: "Tijd", render: (x) => `${x.start}–${x.end}` }, { key: "medewerker", label: "Medewerker", render: (x) => x.medewerker || <Badge color="amber">open</Badge> },
        { key: "klant", label: "Klant" }, { key: "locatie", label: "Locatie" }, { key: "task", label: "Taak" }, { key: "status", label: "Status", render: (x) => <StatusBadge s={x.status} /> }]} /></div>}
      {view === "maand" && <div className="card"><div className="grid" style={{ gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {DAYS.map((d) => <div key={d} className="small muted" style={{ textAlign: "center" }}>{d}</div>)}
        {Array.from({ length: (start.getDay() + 6) % 7 }, (_, i) => <div key={"e" + i} />)}
        {Array.from({ length: end.getDate() }, (_, i) => { const ds = isoDate(new Date(ref.getFullYear(), ref.getMonth(), i + 1)); const items = (sh.data || []).filter((x) => x.date === ds); return (
          <div key={ds} className="card" style={{ padding: 6, minHeight: 70, cursor: "pointer" }} onClick={() => { setRef(new Date(ds + "T12:00")); setView("dag"); }}>
            <b>{i + 1}</b><div className="small">{items.length} diensten</div>{items.some((x) => !x.employee_id) && <Badge color="amber">open</Badge>}<div className="small muted">{fmtHours(sum(items, (x) => x.gepland_uren))}</div></div>); })}
      </div></div>}
      {form && <ShiftForm init={form} emps={emps.data || []} onClose={() => { setForm(null); sh.reload(); }} />}
      {pub && <Confirm text={`${concept} conceptdienst(en) van ${fmtDate(s)} t/m ${fmtDate(e)} definitief publiceren? Medewerkers krijgen een melding in de app.`} onNo={() => setPub(false)}
        onYes={async () => { setPub(false); const r = await api("/api/shifts/publish", { body: { start: s, end: e } }); toast(`${r.gepubliceerd} diensten gepubliceerd`, "ok"); sh.reload(); }} />}
    </div>
  );
}

function ShiftForm({ init, emps, onClose }: { init: any; emps: any[]; onClose: () => void }) {
  const locs = useApi(() => api<any[]>("/api/locations"));
  const [f, setF] = useState<any>(init);
  const toast = useToast();
  const [conflict, setConflict] = useState("");
  const save = async (force = false) => {
    const body = { ...f, employee_id: f.employee_id ? Number(f.employee_id) : null, location_id: Number(f.location_id) };
    try {
      if (f.id) await api(`/api/shifts/${f.id}${force ? "?force=true" : ""}`, { method: "PUT", body });
      else await api(`/api/shifts${force ? "?force=true" : ""}`, { body });
      onClose();
    } catch (e: any) { if (e.status === 409) setConflict(e.message); else toast(errMsg(e), "error"); }
  };
  return (
    <Modal title={f.id ? "Dienst wijzigen" : "Nieuwe dienst (concept)"} onClose={onClose}>
      <div className="form">
        <Field label="Medewerker"><select value={f.employee_id || ""} onChange={(e) => setF({ ...f, employee_id: e.target.value || null })}><option value="">— open dienst —</option>{emps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label="Locatie"><select value={f.location_id} onChange={(e) => setF({ ...f, location_id: e.target.value })}><option value="">Kies…</option>{locs.data?.map((x) => <option key={x.id} value={x.id}>{x.klant} · {x.name}</option>)}</select></Field>
        <Field label="Datum"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Begin"><input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
        <Field label="Eind"><input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
        <Field label="Pauze (min)"><input type="number" value={f.pause_min} onChange={(e) => setF({ ...f, pause_min: Number(e.target.value) })} /></Field>
        <Field label="Taak / instructie" full><input value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} /></Field>
      </div>
      {conflict && <div className="alert amber">{conflict} <button className="small" onClick={() => save(true)}>Toch opslaan</button></div>}
      <div className="row" style={{ justifyContent: "space-between", marginTop: 10 }}>
        {f.id ? <button className="danger" onClick={async () => { await api(`/api/shifts/${f.id}`, { method: "DELETE" }); onClose(); }}>Annuleren dienst</button> : <span />}
        <button className="primary" disabled={!f.location_id} onClick={() => save()}>Opslaan als concept</button>
      </div>
    </Modal>
  );
}

export function Employees() {
  const { can } = useAuth();
  const r = useApi(() => api<any[]>("/api/employees"));
  const [f, setF] = useState<any>(null);
  const toast = useToast();
  const pay = can("loon:lezen") || can("medewerkers");
  return (
    <div>
      <div className="page-head"><h1>Medewerkers</h1>{can("medewerkers") && <button className="primary" onClick={() => setF({ personnel_number: "", name: "", email: "", phone: "", function: "Schoonmaakmedewerker", contract_hours_week: 0, hourly_wage: 0, travel_km_single: 0, travel_allowance: false, active: true, note: "" })}>+ Medewerker</button>}</div>
      <div className="alert small" style={{ marginBottom: 12 }}>Een medewerker logt in met een gebruikersaccount (Beheer › Gebruikers, rol Medewerker, gekoppeld aan deze medewerker).</div>
      <div className="card">{r.loading ? <Loading /> : <DataTable rows={r.data || []} onRow={(x) => can("medewerkers") && setF({ ...x })} cols={[
        { key: "personnel_number", label: "Pers.nr" }, { key: "name", label: "Naam" }, { key: "function", label: "Functie" },
        { key: "contract_hours_week", label: "Contracturen", num: true }, ...(pay ? [{ key: "hourly_wage", label: "Uurloon", num: true, render: (x: any) => fmtMoney(x.hourly_wage) }] : []),
        { key: "travel_allowance", label: "Reiskosten", render: (x) => x.travel_allowance ? `${x.travel_km_single} km enkel` : "—" },
        { key: "active", label: "Status", render: (x) => x.active ? <Badge color="green">actief</Badge> : <Badge>inactief</Badge> }]} />}</div>
      {f && <Modal title={f.id ? "Medewerker wijzigen" : "Nieuwe medewerker"} onClose={() => setF(null)}>
        <div className="form">
          <Field label="Personeelsnummer"><input value={f.personnel_number} onChange={(e) => setF({ ...f, personnel_number: e.target.value })} /></Field>
          <Field label="Naam"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="E-mail"><input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Telefoon"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Functie"><input value={f.function} onChange={(e) => setF({ ...f, function: e.target.value })} /></Field>
          <Field label="Contracturen per week"><input type="number" value={f.contract_hours_week} onChange={(e) => setF({ ...f, contract_hours_week: Number(e.target.value) })} /></Field>
          <Field label="Uurloon (€)"><input type="number" step="0.01" value={f.hourly_wage} onChange={(e) => setF({ ...f, hourly_wage: Number(e.target.value) })} /></Field>
          {f.id && <Field label="Nieuw uurloon geldig vanaf"><input type="date" value={f.wage_from || today()} onChange={(e) => setF({ ...f, wage_from: e.target.value })} /></Field>}
          <Field label="Woon-werk enkele reis (km)"><input type="number" step="0.1" value={f.travel_km_single} onChange={(e) => setF({ ...f, travel_km_single: Number(e.target.value) })} /></Field>
          <label className="row"><input type="checkbox" checked={f.travel_allowance} onChange={(e) => setF({ ...f, travel_allowance: e.target.checked })} />Reiskostenvergoeding</label>
          <Field label="In dienst sinds"><input type="date" value={f.start_date || ""} onChange={(e) => setF({ ...f, start_date: e.target.value || null })} /></Field>
          <label className="row"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Actief</label>
          <Field label="Notitie (geen gevoelige gegevens)" full><textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <button className="primary" onClick={async () => { try { const { wage_from, id, created_at, ...body } = f; if (id) await api(`/api/employees/${id}${wage_from ? `?wage_from=${wage_from}` : ""}`, { method: "PUT", body }); else await api("/api/employees", { body }); setF(null); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button>
      </Modal>}
    </div>
  );
}

export function Customers() {
  const { can } = useAuth();
  const r = useApi(() => api<any[]>("/api/customers"));
  const [c, setC] = useState<any>(null);
  const [l, setL] = useState<any>(null);
  const toast = useToast();
  const edit = can("klanten");
  return (
    <div>
      <div className="page-head"><h1>Klanten en locaties</h1>{edit && <button className="primary" onClick={() => setC({ name: "", contact: "", phone: "", email: "", external_ref: "", active: true })}>+ Klant</button>}</div>
      {r.loading ? <Loading /> : <div className="grid g2">{r.data!.map((k) => (
        <div key={k.id} className="card stack">
          <div className="row between"><h2 style={{ margin: 0 }}>{k.name}</h2>{edit && <div className="row"><button className="small" onClick={() => setC({ ...k })}>Wijzigen</button><button className="small primary" onClick={() => setL({ customer_id: k.id, name: "", address: "", postal_code: "", city: "", lat: null, lon: null, radius_m: null, instructions: "", checklist: [], budget_hours_week: 0, active: true })}>+ Locatie</button></div>}</div>
          <div className="small muted">{k.contact} {k.phone} {k.email}</div>
          {k.locaties.map((x: any) => <div key={x.id} className="row between" style={{ borderTop: "1px solid var(--grid)", paddingTop: 8 }}>
            <div><b>{x.name}</b> {!x.active && <Badge>inactief</Badge>}<div className="small muted">{x.address} {x.city} {x.checklist.length > 0 && `· werklijst ${x.checklist.length} taken`}</div></div>
            <div className="row"><button className="small" onClick={() => download(`/api/locations/${x.id}/qr.pdf`, `QR-${x.name}.pdf`, true)}>QR-code (PDF)</button>{edit && <button className="small" onClick={() => setL({ ...x })}>Wijzigen</button>}</div></div>)}
        </div>))}</div>}
      {c && <Modal title="Klant" onClose={() => setC(null)}><div className="form">
        <Field label="Naam"><input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
        <Field label="Contactpersoon"><input value={c.contact} onChange={(e) => setC({ ...c, contact: e.target.value })} /></Field>
        <Field label="Telefoon"><input value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></Field>
        <Field label="E-mail"><input value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Field>
        <Field label="Klantnummer CLEAN BUSINESS PRO"><input value={c.external_ref} onChange={(e) => setC({ ...c, external_ref: e.target.value })} /></Field>
        <label className="row"><input type="checkbox" checked={c.active} onChange={(e) => setC({ ...c, active: e.target.checked })} />Actief</label></div>
        <button className="primary" onClick={async () => { try { const { id, locaties, ...b } = c; if (id) await api(`/api/customers/${id}`, { method: "PUT", body: b }); else await api("/api/customers", { body: b }); setC(null); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button></Modal>}
      {l && <Modal title="Locatie / object" onClose={() => setL(null)}><div className="form">
        <Field label="Naam object"><input value={l.name} onChange={(e) => setL({ ...l, name: e.target.value })} /></Field>
        <Field label="Adres"><input value={l.address} onChange={(e) => setL({ ...l, address: e.target.value })} /></Field>
        <Field label="Postcode"><input value={l.postal_code} onChange={(e) => setL({ ...l, postal_code: e.target.value })} /></Field>
        <Field label="Plaats"><input value={l.city} onChange={(e) => setL({ ...l, city: e.target.value })} /></Field>
        <Field label="Breedtegraad (voor optionele locatiecontrole)"><input type="number" step="any" value={l.lat ?? ""} onChange={(e) => setL({ ...l, lat: e.target.value ? Number(e.target.value) : null })} /></Field>
        <Field label="Lengtegraad"><input type="number" step="any" value={l.lon ?? ""} onChange={(e) => setL({ ...l, lon: e.target.value ? Number(e.target.value) : null })} /></Field>
        <Field label="Straal (m)"><input type="number" value={l.radius_m ?? ""} onChange={(e) => setL({ ...l, radius_m: e.target.value ? Number(e.target.value) : null })} /></Field>
        <Field label="Budget uren per week"><input type="number" value={l.budget_hours_week} onChange={(e) => setL({ ...l, budget_hours_week: Number(e.target.value) })} /></Field>
        <Field label="Instructies voor medewerkers" full><textarea value={l.instructions} onChange={(e) => setL({ ...l, instructions: e.target.value })} /></Field>
        <div className="full stack"><Field label="Werklijst: één taak per regel, met de ruimte ervoor (bijv. Sanitair: Toiletten reinigen)"><textarea style={{ minHeight: 170 }} value={l.checklist.join("\n")} onChange={(e) => setL({ ...l, checklist: e.target.value.split("\n") })} /></Field>
          <div><button className="small" onClick={() => setL({ ...l, checklist: [...new Set([...l.checklist.filter((x: string) => x.trim()), ...STANDARD_WORK])] })}>Standaard werklijst toevoegen</button></div></div>
        {l.id && <Stickers id={l.id} />}
        <label className="row"><input type="checkbox" checked={l.active} onChange={(e) => setL({ ...l, active: e.target.checked })} />Actief</label></div>
        <div className="row" style={{ justifyContent: "space-between" }}>{l.id ? <button onClick={async () => { await api(`/api/locations/${l.id}/new-qr`, { method: "POST" }); toast("Nieuwe QR-code aangemaakt; druk deze opnieuw af", "ok"); }}>QR-code vernieuwen</button> : <span />}
          <button className="primary" onClick={async () => { try { const { id, klant, ...b } = l; b.checklist = b.checklist.filter((x: string) => x.trim()); if (id) await api(`/api/locations/${id}`, { method: "PUT", body: b }); else await api("/api/locations", { body: b }); setL(null); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button></div></Modal>}
    </div>
  );
}

/** Bestaande stickers koppelen en NFC-stickers beschrijven (op een telefoon). */
function Stickers({ id }: { id: number }) {
  const r = useApi(() => api(`/api/locations/${id}/codes`), [id]);
  const toast = useToast();
  const [scan, setScan] = useState(false);
  const writing = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const link = async (code: string) => {
    setScan(false);
    try { await api(`/api/locations/${id}/codes`, { body: { code, kind: code.startsWith("nfc-") ? "nfc" : "qr" } }); toast("Sticker gekoppeld", "ok"); r.reload(); } catch (e) { toast(errMsg(e), "error"); }
  };
  const nfc = useNfc((code) => { if (scan) link(code); });
  const write = async () => {
    if (busy) { writing.current?.abort(); return; }
    if (!confirm("De inhoud van de NFC-sticker wordt vervangen door deze locatie. Een sticker die nu voor een ander systeem wordt gebruikt, werkt daar daarna niet meer. Doorgaan?")) return;
    writing.current = new AbortController();
    setBusy(true);
    try { await writeNfc(r.data.url, writing.current.signal); toast("NFC-sticker beschreven", "ok"); } catch (e: any) { if (e?.name !== "AbortError") toast(`Beschrijven mislukt: ${errMsg(e)}`, "error"); } finally { setBusy(false); }
  };
  return (
    <div className="full stack card">
      <h3>QR- en NFC-stickers</h3>
      <ErrorBox error={r.error} />
      {r.data?.codes.map((c: any) => <div key={c.id} className="row between"><span><Badge color="blue">{c.kind.toUpperCase()}</Badge> sticker …{c.eind}</span>
        <button className="small" onClick={async () => { if (!confirm("Deze sticker loskoppelen? Inklokken met deze sticker werkt dan niet meer.")) return; try { await api(`/api/locations/${id}/codes/${c.id}`, { method: "DELETE" }); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Loskoppelen</button></div>)}
      <div className="row"><button onClick={() => { setScan(true); nfc.start(); }}>Bestaande sticker koppelen</button>
        {canWriteNfc() && <button disabled={!r.data} onClick={write}>{busy ? "Houd de sticker tegen de telefoon… (annuleren)" : "NFC-sticker beschrijven"}</button>}</div>
      {r.data && <Field label="Adres voor een NFC-sticker (te gebruiken in elke NFC-schrijfapp, ook op iPhone)"><input readOnly value={r.data.url} onFocus={(e) => e.target.select()} /></Field>}
      {scan && <Modal title="Sticker koppelen" onClose={() => setScan(false)}><div className="stack">
        {nfc.state === "aan" && <div className="alert">Houd uw telefoon tegen de NFC-sticker, of scan de QR-code.</div>}
        <QrScanner onCancel={() => setScan(false)} onResult={(txt) => { const c = parseCode(txt); if (!c) { toast("Deze QR-code wordt niet herkend", "error"); return false; } link(c); }} /></div></Modal>}
    </div>
  );
}

export function Payroll() {
  const { can } = useAuth();
  const [tab, setTab] = useState("export");
  const [p, setP] = useState<PeriodValue>({ kind: "4weken", ref: today() });
  const r = useApi(() => api(`/api/reports/payroll?${periodQuery(p)}`), [p]);
  const rates = useApi(() => api<any[]>("/api/rates"));
  const runs = useApi(() => api<any[]>("/api/reports/payroll/runs"));
  const toast = useToast();
  const [rf, setRf] = useState<any>(null);
  const [close, setClose] = useState(false);
  return (
    <div>
      <div className="page-head"><h1>Loon</h1></div>
      <Tabs tabs={[["export", "Looneexport"], ["rates", "Toeslagen en vergoedingen"], ["runs", "Vastgestelde perioden"]]} value={tab} onChange={setTab} />
      {tab === "export" && <div className="card stack">
        <div className="row between"><PeriodPicker value={p} onChange={setP} kinds={["4weken", "maand", "aangepast"]} />
          <div className="row"><button onClick={() => download(`/api/reports/payroll?${periodQuery(p)}&format=xlsx`, `looneexport.xlsx`)}>Excel</button>
            <button onClick={() => download(`/api/reports/payroll?${periodQuery(p)}&format=csv`, `looneexport.csv`)}>CSV</button>
            <button onClick={() => download(`/api/reports/payroll?${periodQuery(p)}&format=pdf`, `looneexport.pdf`, true)}>PDF</button>
            {can("loon") && p.kind !== "aangepast" && <button className="primary" onClick={() => setClose(true)}>Periode vaststellen</button>}</div></div>
        {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <>
          <div className="row"><b>{r.data.periode}</b>{r.data.vastgesteld ? <Badge color="green">vastgesteld</Badge> : <Badge color="amber">voorlopig</Badge>}{r.data.niet_goedgekeurd > 0 && <Badge color="red">{r.data.niet_goedgekeurd} niet goedgekeurd</Badge>}</div>
          <DataTable rows={r.data.regels} rowKey={(x) => x.employee_id} cols={[
            { key: "personeelsnummer", label: "Pers.nr" }, { key: "medewerker", label: "Medewerker" },
            ...["uren", "uren_normaal", "uren_zaterdag", "uren_zondag", "uren_feestdag", "uren_nacht", "overuren"].map((k) => ({ key: k, label: k.replace("uren_", "").replace("uren", "Uren"), num: true, render: (x: any) => fmtHours(x[k]), total: (rs: any[]) => fmtHours(sum(rs, (x) => x[k])) })),
            ...["loon_basis", "toeslagen", "reiskosten", "kosten_totaal"].map((k) => ({ key: k, label: k.replace("_", " "), num: true, render: (x: any) => fmtMoney(x[k]), total: (rs: any[]) => fmtMoney(sum(rs, (x) => x[k])) })),
          ]} /></>}
      </div>}
      {tab === "rates" && <div className="card stack">
        <div className="alert amber small">Vul de toeslagen en vergoedingen in volgens uw cao (bijv. de cao Schoonmaak- en Glazenwassersbranche) en de fiscale regels. Deze applicatie bevat bewust geen vaste percentages. Wijzigingen gelden vanaf de ingevulde datum; oudere perioden blijven met de oude tarieven rekenen.</div>
        {can("loon") && <div><button className="primary" onClick={() => setRf({ ...(rates.data?.[0] || { saturday_pct: 0, sunday_pct: 0, holiday_pct: 0, night_pct: 0, night_start: "22:00", night_end: "06:00", overtime_pct: 0, overtime_after_week: 40, overtime_basis: "contract", travel_per_km: 0, travel_max_km_day: 0, note: "" }), id: undefined, valid_from: today() })}>Nieuwe tarieven</button></div>}
        <DataTable search={false} rows={rates.data || []} cols={[
          { key: "valid_from", label: "Geldig vanaf", render: (x) => fmtDate(x.valid_from) }, { key: "saturday_pct", label: "Zaterdag %", num: true }, { key: "sunday_pct", label: "Zondag %", num: true },
          { key: "holiday_pct", label: "Feestdag %", num: true }, { key: "night_pct", label: "Nacht %", num: true, render: (x) => `${x.night_pct} (${x.night_start}-${x.night_end})` },
          { key: "overtime_pct", label: "Overuren %", num: true, render: (x) => `${x.overtime_pct} na ${x.overtime_basis === "contract" ? "contracturen" : x.overtime_after_week + " u"}` },
          { key: "travel_per_km", label: "Reis €/km", num: true }, { key: "note", label: "Notitie" }]} />
      </div>}
      {tab === "runs" && <div className="card"><DataTable rows={runs.data || []} cols={[{ key: "label", label: "Periode" }, { key: "date_from", label: "Van", render: (x) => fmtDate(x.date_from) }, { key: "date_to", label: "Tot", render: (x) => fmtDate(x.date_to) },
        { key: "status", label: "Status", render: (x) => <StatusBadge s={x.status} /> }, { key: "uren", label: "Uren", num: true, render: (x) => fmtHours(x.totals.uren) }, { key: "kosten", label: "Kosten", num: true, render: (x) => fmtMoney(x.totals.kosten_totaal) }, { key: "created_by", label: "Door" }]} /></div>}
      {rf && <Modal title="Toeslagen en vergoedingen" onClose={() => setRf(null)}><div className="form">
        <Field label="Geldig vanaf"><input type="date" value={rf.valid_from} onChange={(e) => setRf({ ...rf, valid_from: e.target.value })} /></Field>
        {[["saturday_pct", "Zaterdagtoeslag %"], ["sunday_pct", "Zondagtoeslag %"], ["holiday_pct", "Feestdagtoeslag %"], ["night_pct", "Nachttoeslag %"], ["overtime_pct", "Overurentoeslag %"], ["overtime_after_week", "Overuren na (uur/week, als geen contracturen)"], ["travel_per_km", "Reiskosten € per km"], ["travel_max_km_day", "Max. km per dag (0 = geen)"]].map(([k, lbl]) =>
          <Field key={k} label={lbl}><input type="number" step="any" value={rf[k]} onChange={(e) => setRf({ ...rf, [k]: Number(e.target.value) })} /></Field>)}
        <Field label="Nacht van"><input type="time" value={rf.night_start} onChange={(e) => setRf({ ...rf, night_start: e.target.value })} /></Field>
        <Field label="Nacht tot"><input type="time" value={rf.night_end} onChange={(e) => setRf({ ...rf, night_end: e.target.value })} /></Field>
        <Field label="Overuren gerekend boven"><select value={rf.overtime_basis} onChange={(e) => setRf({ ...rf, overtime_basis: e.target.value })}><option value="contract">contracturen van de medewerker</option><option value="vast">vast aantal uur per week</option></select></Field>
        <Field label="Notitie (bijv. cao-artikel)" full><input value={rf.note} onChange={(e) => setRf({ ...rf, note: e.target.value })} /></Field></div>
        <button className="primary" onClick={async () => { try { const { id, changed_by, ...b } = rf; await api("/api/rates", { body: b }); setRf(null); rates.reload(); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button></Modal>}
      {close && <Confirm text="Periode vaststellen? Daarna kunnen registraties in deze periode niet meer worden gewijzigd (alleen na heropenen door eigenaar/administrator)." onNo={() => setClose(false)}
        onYes={async () => { setClose(false); try { await api("/api/reports/payroll/close", { body: { kind: p.kind, ref: p.ref } }); toast("Vastgesteld", "ok"); r.reload(); runs.reload(); } catch (e) { toast(errMsg(e), "error"); } }} />}
    </div>
  );
}

export function Reports() {
  const [p, setP] = useState<PeriodValue>({ kind: "maand", ref: today() });
  const emps = useApi(() => api<any[]>("/api/employees"));
  const cust = useApi(() => api<any[]>("/api/customers"));
  const [emp, setEmp] = useState("");
  const [c, setC] = useState("");
  const toast = useToast();
  const q = `${periodQuery(p)}${emp ? `&employee_id=${emp}` : ""}${c ? `&customer_id=${c}` : ""}`;
  const go = (fmt: string) => download(`/api/reports/hours?${q}&format=${fmt}`, `urenrapportage.${fmt}`, fmt === "pdf").catch((e) => toast(errMsg(e), "error"));
  return (
    <div>
      <div className="page-head"><h1>Rapportages</h1></div>
      <div className="card stack">
        <h2>Urenrapportage</h2>
        <PeriodPicker value={p} onChange={setP} />
        <div className="form">
          <Field label="Medewerker"><select value={emp} onChange={(e) => setEmp(e.target.value)}><option value="">Alle</option>{emps.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Klant"><select value={c} onChange={(e) => setC(e.target.value)}><option value="">Alle</option>{cust.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        </div>
        <div className="row"><button className="primary" onClick={() => go("pdf")}>PDF (A4)</button><button onClick={() => go("xlsx")}>Excel</button></div>
        <p className="small muted">PDF: logo, bedrijfsgegevens, periode, samenvatting, grafiek, tabellen per medewerker/klant/registratie, totalen, paginanummers en ruimte voor handtekening. Excel: aparte tabbladen, filters, vastgezette kopregel en SUBTOTAAL-formules. Alleen afgeronde en goedgekeurde registraties.</p>
      </div>
    </div>
  );
}
