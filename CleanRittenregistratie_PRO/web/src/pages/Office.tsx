// Kantoor: dashboard, ritten (inzien, kaart, handmatig, corrigeren met reden, goedkeuren), kosten en rapportages.
// Alle getallen komen van de server; dezelfde berekening wordt gebruikt voor dashboard, PDF en Excel.
import React, { useState } from "react";
import { api, blobUrl, download } from "../common/api";
import { useAuth } from "../common/auth";
import { fmtDate, fmtDateTime, fmtMoney, fmtNum, fmtTime, today } from "../common/format";
import { t } from "../common/i18n";
import { Badge, BarChart, Confirm, DataTable, ErrorBox, Field, Loading, Modal, PeriodPicker, PeriodValue, Stat, StatusBadge, Tabs, errMsg, navigate, periodBounds, periodQuery, sum, useApi, useToast } from "../common/ui";
import { MapView } from "./MapView";

export function usePeriod(kind = "maand"): [PeriodValue, (p: PeriodValue) => void, string, string] {
  const [p, setP] = useState<PeriodValue>({ kind, ref: today() });
  const [a, b] = periodBounds(p);
  return [p, setP, a, b];
}

export function Dashboard() {
  const [p, setP, from, to] = usePeriod();
  const d = useApi(() => api(`/api/dashboard?d_from=${from}&d_to=${to}`), [from, to]);
  return (
    <div className="stack">
      <div className="page-head"><h1>{t("dashboard")}</h1><PeriodPicker value={p} onChange={setP} /></div>
      {d.loading && !d.data ? <Loading /> : d.error ? <ErrorBox error={d.error} /> : <>
        <div className="stats">
          <Stat icon="🚗" label="Ritten" value={d.data.aantal_ritten} sub={`${d.data.voertuigen} actieve voertuigen`} />
          <Stat icon="📏" label="Totaal km" value={fmtNum(d.data.km, 0)} sub={`zakelijk ${fmtNum(d.data.zakelijk_km, 0)} · privé ${fmtNum(d.data.prive_km, 0)}`} />
          <Stat icon="⛽" label="Kosten" value={fmtMoney(d.data.kosten)} sub={d.data.kosten_per_km != null ? `${fmtMoney(d.data.kosten_per_km)} per km` : "geen km"} />
          <Stat icon="💶" label="Km-vergoeding" value={fmtMoney(d.data.vergoeding)} sub={`onbelast ${fmtMoney(d.data.onbelast)}`} />
          <Stat icon="⚠" label="Ritten met waarschuwing" value={d.data.waarschuwingen} sub={`${d.data.open_kosten} kostenposten te beoordelen`} />
        </div>
        <div className="grid g2">
          <div className="card">
            {d.data.per_dag.length ? <BarChart title="Kilometers per dag" labels={d.data.per_dag.map((x: any) => fmtDate(x.datum).slice(0, 5))}
              series={[{ name: "Zakelijk", values: d.data.per_dag.map((x: any) => x.zakelijk_km) }, { name: "Privé", values: d.data.per_dag.map((x: any) => x.prive_km) }]} format={(v) => `${fmtNum(v, 0)} km`} />
              : <div className="muted">Geen ritten in deze periode.</div>}
          </div>
          <div className="card stack">
            <h3>Nu onderweg</h3>
            {d.data.actieve_ritten.length === 0 && <div className="muted small">Geen actieve ritten.</div>}
            {d.data.actieve_ritten.map((r: any) => <div key={r.id} className="row between small"><span><b>{r.voertuig}</b> {r.bestuurder} · sinds {fmtTime(r.sinds)} · {r.van}</span>{r.gps ? <Badge color="blue">GPS</Badge> : <Badge>geen GPS</Badge>}</div>)}
            <h3>Herinneringen</h3>
            {d.data.herinneringen.length === 0 && <div className="muted small">Geen herinneringen.</div>}
            {d.data.herinneringen.map((r: any, i: number) => <div key={i} className={`alert small ${r.ernst === "hoog" ? "red" : "amber"}`} style={{ cursor: r.link ? "pointer" : undefined }} onClick={() => r.link && navigate(r.link)}>{r.tekst}</div>)}
          </div>
        </div>
        <div className="card"><h3>Per voertuig</h3>
          <DataTable search={false} rows={d.data.per_voertuig} rowKey={(r) => r.voertuig} cols={[
            { key: "voertuig", label: "Kenteken" }, { key: "merk_type", label: "Merk/type" }, { key: "ritten", label: "Ritten", num: true, total: (rs) => sum(rs, (r) => r.ritten) },
            { key: "km", label: "Km", num: true, total: (rs) => fmtNum(sum(rs, (r) => r.km), 0) }, { key: "zakelijk_km", label: "Zakelijk", num: true, total: (rs) => fmtNum(sum(rs, (r) => r.zakelijk_km), 0) },
            { key: "prive_km", label: "Privé", num: true, total: (rs) => fmtNum(sum(rs, (r) => r.prive_km), 0) },
            { key: "kosten", label: "Kosten", num: true, render: (r) => fmtMoney(r.kosten), total: (rs) => fmtMoney(sum(rs, (r) => r.kosten)) }]} />
        </div>
      </>}
    </div>
  );
}

export function Trips() {
  const { can } = useAuth();
  const [p, setP, from, to] = usePeriod();
  const [vehicle, setVehicle] = useState("");
  const [driver, setDriver] = useState("");
  const [sel, setSel] = useState<number[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [manual, setManual] = useState(false);
  const toast = useToast();
  const vs = useApi(() => api<any[]>("/api/vehicles"));
  const ds = useApi(() => api<any[]>("/api/drivers"));
  const r = useApi(() => api<any[]>(`/api/trips?d_from=${from}&d_to=${to}${vehicle ? `&vehicle_id=${vehicle}` : ""}${driver ? `&driver_id=${driver}` : ""}`), [from, to, vehicle, driver]);
  const approve = async () => {
    try { const x = await api("/api/trips/approve", { body: { ids: sel } }); toast(`${x.goedgekeurd} rit(ten) goedgekeurd`, "ok"); setSel([]); r.reload(); } catch (e) { toast(errMsg(e), "error"); }
  };
  const rows = r.data || [];
  return (
    <div className="stack">
      <div className="page-head"><h1>Ritten</h1><div className="row">
        {can("ritten") && <button className="primary" onClick={() => setManual(true)}>+ Rit handmatig</button>}
        {can("goedkeuren") && sel.length > 0 && <button className="success" onClick={approve}>✓ {sel.length} goedkeuren</button>}</div></div>
      <div className="row"><PeriodPicker value={p} onChange={setP} />
        <select value={vehicle} onChange={(e) => setVehicle(e.target.value)} style={{ width: "auto" }}><option value="">Alle voertuigen</option>{vs.data?.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}</select>
        <select value={driver} onChange={(e) => setDriver(e.target.value)} style={{ width: "auto" }}><option value="">Alle bestuurders</option>{ds.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
      {r.loading && !r.data ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : (
        <div className="card"><DataTable rows={rows} onRow={(x) => setOpen(x.id)} cols={[
          ...(can("goedkeuren") ? [{ key: "sel", label: "✓", render: (x: any) => x.status === "afgerond" && !x.goedgekeurd ? <input type="checkbox" checked={sel.includes(x.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setSel(e.target.checked ? [...sel, x.id] : sel.filter((i) => i !== x.id))} /> : x.goedgekeurd ? "✔" : "" }] : []),
          { key: "datum", label: "Datum", render: (x) => fmtDate(x.datum), sortValue: (x) => x.datum + x.start },
          { key: "ritnummer", label: "Rit" }, { key: "start", label: "Tijd", render: (x) => `${x.start}–${x.eind}` },
          { key: "voertuig", label: "Voertuig" }, { key: "bestuurder", label: "Bestuurder" }, { key: "soort", label: "Soort" },
          { key: "van", label: "Van → naar", render: (x) => <span className="small">{x.van} → {x.naar}</span> },
          { key: "beginstand", label: "Begin", num: true }, { key: "eindstand", label: "Eind", num: true },
          { key: "km", label: "Km", num: true, total: (rs) => fmtNum(sum(rs, (x) => x.km), 0) },
          { key: "zakelijk_km", label: "Zakelijk", num: true, total: (rs) => fmtNum(sum(rs, (x) => x.zakelijk_km), 0) },
          { key: "prive_km", label: "Privé", num: true, total: (rs) => fmtNum(sum(rs, (x) => x.prive_km), 0) },
          { key: "status", label: "Status", render: (x) => <>{x.status === "actief" ? <Badge color="green">actief</Badge> : <StatusBadge s={x.status} />}{x.waarschuwingen ? <Badge color="amber">⚠ {x.waarschuwingen}</Badge> : null}</> },
        ]} /></div>
      )}
      {open && <TripDetail id={open} onClose={() => { setOpen(null); r.reload(); }} />}
      {manual && <TripForm vehicles={vs.data || []} drivers={ds.data || []} onClose={() => setManual(false)} onSaved={() => { setManual(false); r.reload(); }} />}
    </div>
  );
}

function TripDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { can } = useAuth();
  const r = useApi(() => api(`/api/trips/${id}`), [id]);
  const [edit, setEdit] = useState(false);
  const [cancel, setCancel] = useState(false);
  const toast = useToast();
  const vs = useApi(() => (edit ? api<any[]>("/api/vehicles") : Promise.resolve([])), [edit]);
  const ds = useApi(() => (edit ? api<any[]>("/api/drivers") : Promise.resolve([])), [edit]);
  const photo = async (rid: number) => { try { window.open(await blobUrl(`/api/readings/${rid}/photo`), "_blank"); } catch (e) { toast(errMsg(e), "error"); } };
  const doCancel = async () => {
    const reason = prompt("Reden van annuleren (verplicht)");
    setCancel(false);
    if (!reason) return;
    try { await api(`/api/trips/${id}/cancel?reason=${encodeURIComponent(reason)}`, { method: "POST" }); toast("Rit geannuleerd", "ok"); onClose(); } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <Modal title={r.data ? `Rit ${r.data.number}` : "Rit"} onClose={onClose} wide>
      {r.loading ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : (() => {
        const t = r.data, x = t.regel;
        return (
          <div className="stack">
            <div className="grid g2">
              <div className="stack small">
                <div><b>{fmtDate(x.datum)} {x.start}–{x.eind}</b> · {x.soort} ({x.fiscaal}) · <StatusBadge s={t.status} />{t.approved && <Badge color="green">goedgekeurd door {t.approved_by}</Badge>}</div>
                <div>{t.voertuig} · {x.merk_type} · bestuurder {t.bestuurder}</div>
                <div>Van <b>{x.van}</b> naar <b>{x.naar}</b></div>
                <div>Km-stand {fmtNum(x.beginstand, 0)} → {t.status === "actief" ? "onderweg" : <>{fmtNum(x.eindstand, 0)} = <b>{x.km} km</b></>}{t.status !== "actief" && <> (zakelijk {x.zakelijk_km}, privé {x.prive_km})</>}{t.gps_km != null && ` · GPS ${fmtNum(t.gps_km, 1)} km`}</div>
                {x.doel && <div>Doel/klant: {x.doel}</div>}
                {x.afwijkende_route && <div>Afwijkende route: {x.afwijkende_route}</div>}
                {x.vergoeding > 0 && <div>Vergoeding {fmtMoney(x.vergoeding)} (onbelast {fmtMoney(x.onbelast)}, belast {fmtMoney(x.belast)})</div>}
                <div className="muted">Bron: {t.source}{t.time_entry_ref && ` · gekoppeld aan werktijd #${t.time_entry_ref}`}{t.note && ` · ${t.note}`}</div>
                {(t.warnings || []).map((w: any, i: number) => <div key={i} className={`alert small ${w.niveau === "fout" ? "red" : "amber"}`}>⚠ {w.tekst}</div>)}
                {t.stops.length > 0 && <div><b>Tussenstops</b>{t.stops.map((s: any) => <div key={s.id}>{fmtTime(s.at)} {s.address}</div>)}</div>}
                <div><b>Km-standen</b>{t.km_standen.map((k: any) => <div key={k.id}>{k.kind}: {fmtNum(k.km, 0)}{k.ocr_value != null && ` (OCR ${fmtNum(k.ocr_value, 0)}${k.corrected ? ", gecorrigeerd" : ""})`} {k.file_id && <button className="small ghost" onClick={() => photo(k.id)}>📷 foto</button>}</div>)}</div>
                {t.kosten.length > 0 && <div><b>Kosten tijdens rit</b>{t.kosten.map((e: any) => <div key={e.id}>{e.category} {fmtMoney(e.amount)}</div>)}</div>}
              </div>
              <div><MapView points={t.punten} tiles={t.kaart?.tegels} attribution={t.kaart?.bron} /><div className="small muted">{t.punten_aantal} GPS-punten</div></div>
            </div>
            {t.status === "afgerond" && can("ritten") && <div className="row"><button onClick={() => setEdit(true)}>✎ Corrigeren</button><button className="danger" onClick={() => setCancel(true)}>Annuleren</button></div>}
            {cancel && <Confirm danger text="Deze rit annuleren? De rit blijft in het logboek bewaard." onYes={doCancel} onNo={() => setCancel(false)} />}
            {edit && <TripForm trip={t} vehicles={vs.data || []} drivers={ds.data || []} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); r.reload(); }} />}
          </div>
        );
      })()}
    </Modal>
  );
}

const toLocal = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

function TripForm({ trip, vehicles, drivers, onClose, onSaved }: { trip?: any; vehicles: any[]; drivers: any[]; onClose: () => void; onSaved: () => void }) {
  const types = useApi(() => api("/api/trip-types"));
  const [f, setF] = useState<any>(trip ? {
    vehicle_id: trip.vehicle_id, driver_id: trip.driver_id, kind: trip.kind, start_at: toLocal(trip.start_at), end_at: toLocal(trip.end_at),
    start_km: trip.start_km, end_km: trip.end_km, start_address: trip.start_address, end_address: trip.end_address, purpose: trip.purpose, customer: trip.customer,
    private_detour_km: trip.private_detour_km, route_deviation: trip.route_deviation, reason: "",
  } : { vehicle_id: vehicles[0]?.id, driver_id: drivers[0]?.id, kind: "zakelijk", start_at: "", end_at: "", start_km: "", end_km: "", start_address: "", end_address: "", purpose: "", customer: "", private_detour_km: 0, route_deviation: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const body = { ...f, vehicle_id: Number(f.vehicle_id), driver_id: Number(f.driver_id), start_at: fromLocal(f.start_at), end_at: fromLocal(f.end_at),
      start_km: Number(f.start_km), end_km: Number(f.end_km), private_detour_km: Number(f.private_detour_km || 0) };
    try {
      if (trip) await api(`/api/trips/${trip.id}`, { method: "PATCH", body });
      else await api("/api/trips", { body });
      toast("Opgeslagen; de wijziging staat in het logboek", "ok");
      onSaved();
    } catch (err) { toast(errMsg(err), "error"); } finally { setBusy(false); }
  };
  return (
    <Modal title={trip ? "Rit corrigeren" : "Rit handmatig toevoegen"} onClose={onClose} wide>
      <form className="stack" onSubmit={save}>
        <div className="form">
          <Field label="Voertuig"><select value={f.vehicle_id} onChange={(e) => set("vehicle_id", e.target.value)}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate} {v.brand} {v.model}</option>)}</select></Field>
          <Field label="Bestuurder"><select value={f.driver_id} onChange={(e) => set("driver_id", e.target.value)}>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
          <Field label="Soort rit"><select value={f.kind} onChange={(e) => set("kind", e.target.value)}>{(types.data || []).map((x: any) => <option key={x.code} value={x.code}>{x.naam}</option>)}</select></Field>
          <Field label="Start"><input type="datetime-local" value={f.start_at} onChange={(e) => set("start_at", e.target.value)} required /></Field>
          <Field label="Einde"><input type="datetime-local" value={f.end_at} onChange={(e) => set("end_at", e.target.value)} required /></Field>
          <Field label="Beginstand km"><input type="number" value={f.start_km} onChange={(e) => set("start_km", e.target.value)} required /></Field>
          <Field label="Eindstand km"><input type="number" value={f.end_km} onChange={(e) => set("end_km", e.target.value)} required /></Field>
          <Field label="Vertrekadres"><input value={f.start_address} onChange={(e) => set("start_address", e.target.value)} required /></Field>
          <Field label="Aankomstadres"><input value={f.end_address} onChange={(e) => set("end_address", e.target.value)} required /></Field>
          <Field label="Doel"><input value={f.purpose} onChange={(e) => set("purpose", e.target.value)} /></Field>
          <Field label="Klant"><input value={f.customer} onChange={(e) => set("customer", e.target.value)} /></Field>
          <Field label="Privé omrijkm"><input type="number" min={0} value={f.private_detour_km} onChange={(e) => set("private_detour_km", e.target.value)} /></Field>
          <Field label="Afwijkende route"><input value={f.route_deviation} onChange={(e) => set("route_deviation", e.target.value)} /></Field>
          <Field label="Reden (verplicht, komt in het logboek)" full><input value={f.reason} onChange={(e) => set("reason", e.target.value)} minLength={3} required /></Field>
        </div>
        {f.start_km !== "" && f.end_km !== "" && <div className="small">Afstand: <b>{Number(f.end_km) - Number(f.start_km)} km</b></div>}
        <div><button className="primary" disabled={busy}>Opslaan</button></div>
      </form>
    </Modal>
  );
}

const CATEGORIES = ["brandstof", "laden", "parkeren", "tol", "wassen", "onderhoud", "reparatie", "banden", "verzekering", "lease", "belasting", "overig"];

export function Costs() {
  const { can } = useAuth();
  const [p, setP, from, to] = usePeriod();
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<any>(null);
  const [add, setAdd] = useState(false);
  const r = useApi(() => api<any[]>(`/api/expenses?d_from=${from}&d_to=${to}${status ? `&status=${status}` : ""}`), [from, to, status]);
  return (
    <div className="stack">
      <div className="page-head"><h1>Kosten</h1>{can("kosten") && <button className="primary" onClick={() => setAdd(true)}>+ Kosten (factuur)</button>}</div>
      <div className="row"><PeriodPicker value={p} onChange={setP} /><select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: "auto" }}><option value="">Alle</option><option value="ingediend">Te beoordelen</option><option value="goedgekeurd">Goedgekeurd</option><option value="afgewezen">Afgewezen</option></select></div>
      {r.loading && !r.data ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <div className="card"><DataTable rows={r.data || []} onRow={setOpen} cols={[
        { key: "expense_date", label: "Datum", render: (x) => fmtDate(x.expense_date) }, { key: "voertuig", label: "Voertuig" }, { key: "bestuurder", label: "Bestuurder" },
        { key: "category", label: "Soort" }, { key: "supplier", label: "Leverancier" },
        { key: "liters", label: "Liters", num: true, render: (x) => (x.liters != null ? fmtNum(x.liters) : ""), total: (rs) => fmtNum(sum(rs, (x) => x.liters || 0)) },
        { key: "vat", label: "Btw", num: true, render: (x) => fmtMoney(x.vat), total: (rs) => fmtMoney(sum(rs, (x) => x.vat)) },
        { key: "amount", label: "Bedrag", num: true, render: (x) => fmtMoney(x.amount), total: (rs) => fmtMoney(sum(rs, (x) => x.amount)) },
        { key: "payment", label: "Betaald" }, { key: "status", label: "Status", render: (x) => <StatusBadge s={x.status} /> },
        { key: "file_id", label: "Bon", render: (x) => (x.file_id ? "📎" : "") }]} /></div>}
      {open && <ExpenseDecide e={open} onClose={() => { setOpen(null); r.reload(); }} />}
      {add && <ExpenseAdd onClose={() => setAdd(false)} onSaved={() => { setAdd(false); r.reload(); }} />}
    </div>
  );
}

function ExpenseDecide({ e, onClose }: { e: any; onClose: () => void }) {
  const { can } = useAuth();
  const [note, setNote] = useState("");
  const [img, setImg] = useState("");
  const toast = useToast();
  const decide = async (status: string) => {
    try { await api(`/api/expenses/${e.id}/decide`, { body: { status, note } }); toast(`Kosten ${status}`, "ok"); onClose(); } catch (err) { toast(errMsg(err), "error"); }
  };
  return (
    <Modal title={`Kosten ${fmtDate(e.expense_date)} · ${fmtMoney(e.amount)}`} onClose={onClose}>
      <div className="stack small">
        <div>{e.category} · {e.supplier} · {e.voertuig} · {e.bestuurder} · <StatusBadge s={e.status} /></div>
        {e.liters != null && <div>{fmtNum(e.liters)} liter{e.odometer && ` · km-stand ${e.odometer}`}</div>}
        {e.ocr && Object.keys(e.ocr).length > 0 && <div className="muted">Herkend op de bon: {Object.entries(e.ocr).filter(([, v]) => v != null).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>}
        {e.note && <div style={{ whiteSpace: "pre-wrap" }}>{e.note}</div>}
        {e.file_id && (img ? <img src={img} alt="Bon" style={{ maxWidth: "100%", borderRadius: 8 }} /> : <button onClick={async () => { try { setImg(await blobUrl(`/api/expenses/${e.id}/file`)); } catch (err) { toast(errMsg(err), "error"); } }}>📎 Bon tonen</button>)}
        {e.status === "ingediend" && can("kosten") && <>
          <Field label="Toelichting (verplicht bij afwijzen)"><input value={note} onChange={(x) => setNote(x.target.value)} /></Field>
          <div className="row"><button className="success" onClick={() => decide("goedgekeurd")}>✓ Goedkeuren</button><button className="danger" onClick={() => decide("afgewezen")}>✖ Afwijzen</button></div></>}
      </div>
    </Modal>
  );
}

function ExpenseAdd({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const vs = useApi(() => api<any[]>("/api/vehicles"));
  const [f, setF] = useState<any>({ vehicle_id: "", expense_date: today(), category: "onderhoud", amount: "", vat: "", supplier: "", payment: "factuur", note: "" });
  const toast = useToast();
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api("/api/expenses", { body: { ...f, vehicle_id: f.vehicle_id ? Number(f.vehicle_id) : null, amount: Number(String(f.amount).replace(",", ".")), vat: Number(String(f.vat || 0).replace(",", ".")) } }); toast("Opgeslagen", "ok"); onSaved(); } catch (err) { toast(errMsg(err), "error"); }
  };
  return (
    <Modal title="Kosten toevoegen" onClose={onClose}>
      <form className="stack" onSubmit={save}><div className="form">
        <Field label="Voertuig"><select value={f.vehicle_id} onChange={(e) => set("vehicle_id", e.target.value)}><option value="">— (algemeen)</option>{vs.data?.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}</select></Field>
        <Field label="Datum"><input type="date" value={f.expense_date} onChange={(e) => set("expense_date", e.target.value)} /></Field>
        <Field label="Soort"><select value={f.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Bedrag incl. btw"><input inputMode="decimal" value={f.amount} onChange={(e) => set("amount", e.target.value)} required /></Field>
        <Field label="Btw"><input inputMode="decimal" value={f.vat} onChange={(e) => set("vat", e.target.value)} /></Field>
        <Field label="Leverancier"><input value={f.supplier} onChange={(e) => set("supplier", e.target.value)} /></Field>
        <Field label="Opmerking" full><input value={f.note} onChange={(e) => set("note", e.target.value)} /></Field>
      </div><div><button className="primary">Opslaan</button></div></form>
    </Modal>
  );
}

export function Reports() {
  const [p, setP] = useState<PeriodValue>({ kind: "maand", ref: today() });
  const [vehicle, setVehicle] = useState("");
  const [driver, setDriver] = useState("");
  const [merge, setMerge] = useState(false);
  const [tab, setTab] = useState("trips");
  const vs = useApi(() => api<any[]>("/api/vehicles"));
  const ds = useApi(() => api<any[]>("/api/drivers"));
  const toast = useToast();
  const q = () => {
    let s = periodQuery(p);
    if (vehicle && (tab === "trips" || tab === "costs" || tab === "customers")) s += `&vehicle_id=${vehicle}`;
    if (driver && (tab === "trips" || tab === "customers")) s += `&driver_id=${driver}`;
    if (merge && tab === "trips") s += "&merge_private_trips=true";
    return s;
  };
  const get = async (fmt: "pdf" | "xlsx", open = false) => {
    try { await download(`/api/reports/${tab}?${q()}&format=${fmt}`, `${tab}-${p.ref}.${fmt}`, open); } catch (e) { toast(errMsg(e), "error"); }
  };
  const info: Record<string, string> = {
    trips: "Sluitende rittenregistratie volgens de Belastingdienst: per voertuig merk/type/kenteken en de periode van beschikbaarheid; per rit datum, begin- en eindstand, vertrek- en aankomstadres, soort rit, afwijkende route en privé-omrijkilometers. Opeenvolgende privéritten mogen worden samengevoegd.",
    allowance: "Kilometervergoeding voor zakelijke ritten met een eigen auto, met het onbelaste maximum per kilometer per periode (instelbaar).",
    costs: "Alle voertuigkosten (niet-afgewezen), kosten per soort, kosten per km en verbruik.",
    fleet: "Vlootoverzicht: kilometers en kosten per voertuig en bestuurder.",
    customers: "Klantbezoeken: zakelijke ritten die bij een klant eindigden (automatisch herkend of ingevuld), met bezoeken, km en reistijd per klant en de losse ritten. Totalen gelijk aan de rittenregistratie.",
  };
  return (
    <div className="stack">
      <h1>{t("reports")}</h1>
      <Tabs tabs={[["trips", "Rittenregistratie"], ["customers", "Klantbezoeken"], ["allowance", "Kilometervergoeding"], ["costs", "Kosten"], ["fleet", "Vloot"]]} value={tab} onChange={setTab} />
      <div className="card stack">
        <p className="small muted">{info[tab]}</p>
        <div className="row"><PeriodPicker value={p} onChange={setP} />
          {(tab === "trips" || tab === "costs" || tab === "customers") && <select value={vehicle} onChange={(e) => setVehicle(e.target.value)} style={{ width: "auto" }}><option value="">Alle voertuigen</option>{vs.data?.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}</select>}
          {(tab === "trips" || tab === "customers") && <select value={driver} onChange={(e) => setDriver(e.target.value)} style={{ width: "auto" }}><option value="">Alle bestuurders</option>{ds.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
          {tab === "trips" && <label className="row small"><input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} style={{ width: "auto" }} />Privéritten samenvoegen</label>}</div>
        <div className="row"><button className="primary" onClick={() => get("pdf", true)}>📄 PDF openen</button><button onClick={() => get("pdf")}>PDF downloaden</button><button onClick={() => get("xlsx")}>📊 Excel (XLSX)</button></div>
      </div>
    </div>
  );
}

export function Notifications() {
  const r = useApi(() => api<any[]>("/api/notifications"));
  return <div className="stack"><h1>{t("notifications")}</h1>{r.data?.map((n) => <div key={n.id} className="card"><b>{n.title}</b><div className="small">{n.body}</div><div className="small muted">{fmtDateTime(n.created_at)}</div></div>)}{r.data?.length === 0 && <p className="muted">Geen meldingen.</p>}</div>;
}
