// Kantoor: realtime dashboard, registraties, weekbriefjes, verlof.
import React, { useEffect, useState } from "react";
import { api, blobUrl, download, liveSocket } from "../common/api";
import { useAuth } from "../common/auth";
import { addDays, fmtDate, fmtDateTime, fmtHours, fmtMoney, fmtTime, isoDate, isoWeek, mondayOf, today } from "../common/format";
import { Badge, BarChart, Confirm, DataTable, ErrorBox, Field, Loading, Modal, PeriodPicker, PeriodValue, SignaturePad, Stat, StatusBadge, errMsg, periodBounds, sum, useApi, useToast } from "../common/ui";
import { WorkBadge, WorkList } from "../work";

const STATUS_LABEL: Record<string, string> = { aan_het_werk: "Aan het werk", pauze: "Pauze", uitgeklokt: "Uitgeklokt", te_laat: "Te laat", nog_niet_ingeklokt: "Nog niet ingeklokt" };

export function Dashboard() {
  const { can } = useAuth();
  const live = useApi(() => api("/api/dashboard/live"));
  const [p, setP] = useState<PeriodValue>({ kind: "week", ref: today() });
  const [s, e] = periodBounds(p);
  const sum_ = useApi(() => api(`/api/dashboard/summary?start=${s}&end=${e}`), [s, e]);
  useEffect(() => liveSocket((ev) => { if (ev.event === "registratie" || ev.event === "planning") { live.reload(); sum_.reload(); } }), []);
  useEffect(() => { const i = setInterval(live.reload, 60000); return () => clearInterval(i); }, []);
  const L = live.data, S = sum_.data;
  return (
    <div>
      <div className="page-head"><div><h1>Dashboard</h1><div className="muted small">Realtime op basis van in- en uitklokken · {fmtDate(L?.datum)}</div></div></div>
      <ErrorBox error={live.error} />
      {L && <div className="stats">
        <Stat icon="🟢" label="Aan het werk" value={L.telling.aan_het_werk + L.telling.pauze} sub={`${L.telling.pauze} met pauze`} />
        <Stat icon="⏳" label="Nog niet ingeklokt" value={L.telling.nog_niet_ingeklokt} />
        <Stat icon="⚠️" label="Te laat" value={L.telling.te_laat} />
        <Stat icon="✔️" label="Uitgeklokt" value={L.telling.uitgeklokt} />
        <Stat icon="📌" label="Open diensten (14 dagen)" value={L.open_diensten.length} />
      </div>}
      <div className="grid g2">
        <div className="card">
          <h2>Vandaag</h2>
          {live.loading && !L ? <Loading /> : <DataTable search={false} rows={L?.personen || []} rowKey={(r) => r.employee_id} cols={[
            { key: "naam", label: "Medewerker" }, { key: "status", label: "Status", render: (r) => <StatusBadge s={r.status} />, sortValue: (r) => STATUS_LABEL[r.status] },
            { key: "locatie", label: "Locatie", render: (r) => <>{r.klant} · {r.locatie}</> }, { key: "sinds", label: "Sinds", render: (r) => fmtTime(r.sinds) },
            { key: "werk_gedaan", label: "Werk", render: (r) => <WorkBadge done={r.werk_gedaan} total={r.werk_totaal} /> },
            { key: "gepland", label: "Gepland", render: (r) => <span className="small">{r.gepland.join(", ")}</span> },
          ]} />}
        </div>
        <div className="card">
          <h2>Open diensten</h2>
          <DataTable search={false} rows={L?.open_diensten || []} cols={[{ key: "datum", label: "Datum", render: (r) => fmtDate(r.datum) }, { key: "tijd", label: "Tijd" }, { key: "klant", label: "Klant" }, { key: "locatie", label: "Locatie" }]} empty="Alle diensten zijn ingevuld" />
        </div>
      </div>
      <div className="page-head" style={{ marginTop: 20 }}><h2 style={{ margin: 0 }}>Periode</h2><PeriodPicker value={p} onChange={setP} /></div>
      {sum_.loading && !S ? <Loading /> : S && <>
        <div className="stats">
          <Stat label="Gewerkte uren" value={fmtHours(S.totaal.uren)} sub={`${S.totaal.registraties} registraties`} />
          <Stat label="Geplande uren" value={fmtHours(S.gepland_uren)} sub={`verschil ${fmtHours(S.totaal.uren - S.gepland_uren)}`} />
          <Stat label="Overuren" value={fmtHours(S.totaal.overuren)} />
          <Stat label="Weekend / feestdag" value={fmtHours(S.totaal.uren_zaterdag + S.totaal.uren_zondag + S.totaal.uren_feestdag)} />
          {can("loon:lezen") && <Stat label="Personeelskosten" value={fmtMoney(S.totaal.kosten_totaal)} sub="loon + toeslagen + reiskosten" />}
        </div>
        <div className="grid g2">
          <div className="card"><BarChart title="Uren per dag" labels={S.per_dag.map((d: any) => fmtDate(d.datum).slice(0, 5))} series={[{ name: "Uren", values: S.per_dag.map((d: any) => d.uren) }]} format={fmtHours} /></div>
          <div className="card"><BarChart title="Gepland en werkelijk per medewerker" labels={S.per_medewerker.map((d: any) => d.naam)} series={[{ name: "Werkelijk", values: S.per_medewerker.map((d: any) => d.uren) }, { name: "Gepland", values: S.per_medewerker.map((d: any) => d.gepland) }]} format={fmtHours} /></div>
          <div className="card"><h2>Per klant</h2><DataTable search={false} rows={S.per_klant} rowKey={(r) => r.naam} cols={[
            { key: "naam", label: "Klant" }, { key: "uren", label: "Uren", num: true, render: (r) => fmtHours(r.uren), total: (rs) => fmtHours(sum(rs, (r) => r.uren)) },
            ...(can("loon:lezen") ? [{ key: "kosten_totaal", label: "Kosten", num: true, render: (r: any) => fmtMoney(r.kosten_totaal), total: (rs: any[]) => fmtMoney(sum(rs, (r) => r.kosten_totaal)) }] : []),
          ]} /></div>
          <div className="card"><h2>Afwijkingen</h2><DataTable search={false} rows={S.afwijkingen} rowKey={(r) => r.soort + r.entry_id} empty="Geen afwijkingen" cols={[
            { key: "ernst", label: "", render: (r) => <Badge color={r.ernst === "hoog" ? "red" : r.ernst === "middel" ? "amber" : "blue"}>{r.ernst}</Badge> },
            { key: "medewerker", label: "Medewerker" }, { key: "tekst", label: "Omschrijving" },
          ]} /></div>
        </div>
      </>}
    </div>
  );
}

export function Entries() {
  const { can } = useAuth();
  const [p, setP] = useState<PeriodValue>({ kind: "week", ref: today() });
  const [s, e] = periodBounds(p);
  const [status, setStatus] = useState("");
  const [emp, setEmp] = useState("");
  const emps = useApi(() => api<any[]>("/api/employees"));
  const r = useApi(() => api(`/api/entries?start=${s}&end=${e}${status ? `&status=${status}` : ""}${emp ? `&employee_id=${emp}` : ""}`), [s, e, status, emp]);
  const [sel, setSel] = useState<number | null>(null);
  const [add, setAdd] = useState(false);
  return (
    <div>
      <div className="page-head"><h1>Registraties</h1><div className="row"><PeriodPicker value={p} onChange={setP} />{can("registraties") && <button className="primary" onClick={() => setAdd(true)}>+ Registratie</button>}</div></div>
      <div className="card">
        {r.loading && !r.data ? <Loading /> : <DataTable rows={r.data?.regels || []} onRow={(x) => setSel(x.id)} filters={<>
          <select style={{ width: "auto" }} value={status} onChange={(ev) => setStatus(ev.target.value)}><option value="">Alle statussen</option>{["actief", "afgerond", "ingediend", "goedgekeurd", "afgekeurd"].map((x) => <option key={x}>{x}</option>)}</select>
          <select style={{ width: "auto" }} value={emp} onChange={(ev) => setEmp(ev.target.value)}><option value="">Alle medewerkers</option>{emps.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></>}
          cols={[
            { key: "datum", label: "Datum", render: (x) => fmtDate(x.datum) }, { key: "week", label: "Wk", num: true },
            { key: "medewerker", label: "Medewerker" }, { key: "personeelsnummer", label: "Pers.nr" }, { key: "klant", label: "Klant" }, { key: "object", label: "Object" },
            { key: "gepland_start", label: "Gepland", render: (x) => x.gepland_start ? `${x.gepland_start}-${x.gepland_eind}` : "" },
            { key: "start", label: "Begin", render: (x) => fmtTime(x.start) }, { key: "eind", label: "Eind", render: (x) => x.eind ? fmtTime(x.eind) : <Badge color="blue">lopend</Badge> },
            { key: "pauze_min", label: "Pauze", num: true, total: (rs) => sum(rs, (x) => x.pauze_min) },
            { key: "uren", label: "Uren", num: true, render: (x) => fmtHours(x.uren), total: (rs) => fmtHours(sum(rs, (x) => x.uren)) },
            { key: "overuren", label: "Overuren", num: true, render: (x) => fmtHours(x.overuren), total: (rs) => fmtHours(sum(rs, (x) => x.overuren)) },
            ...(can("loon:lezen") ? [{ key: "toeslagen", label: "Toeslagen", num: true, render: (x: any) => fmtMoney(x.toeslagen), total: (rs: any[]) => fmtMoney(sum(rs, (x) => x.toeslagen)) },
              { key: "kosten_totaal", label: "Kosten", num: true, render: (x: any) => fmtMoney(x.kosten_totaal), total: (rs: any[]) => fmtMoney(sum(rs, (x) => x.kosten_totaal)) }] : []),
            { key: "werk_gedaan", label: "Werk gedaan", render: (x) => <WorkBadge done={x.werk_gedaan} total={x.werk_totaal} /> }, { key: "bron", label: "Bron" }, { key: "status", label: "Status", render: (x) => <StatusBadge s={x.status} /> },
          ]} />}
      </div>
      {sel && <EntryDetail id={sel} onClose={() => { setSel(null); r.reload(); }} />}
      {add && <NewEntry onClose={() => { setAdd(false); r.reload(); }} />}
    </div>
  );
}

function EntryDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { can } = useAuth();
  const d = useApi(() => api(`/api/entries/${id}`), [id]);
  const toast = useToast();
  const [f, setF] = useState<any>(null);
  const [photos, setPhotos] = useState<Record<number, string>>({});
  const load = async (p: any) => { try { const u = await blobUrl(`/api/files/${p.id}`); setPhotos((x) => ({ ...x, [p.id]: u })); } catch (e) { toast(errMsg(e), "error"); } };
  useEffect(() => {
    d.data?.fotos?.filter((p: any) => !p.mime.startsWith("video/")).forEach(load);
  }, [d.data]);
  if (!d.data) return <Modal title="Registratie" onClose={onClose}><Loading /></Modal>;
  const x = d.data;
  const work = Object.keys(x.checklist || {});
  return (
    <Modal title={`${x.medewerker} · ${fmtDate(x.work_date)}`} onClose={onClose} wide>
      <div className="grid g2">
        <div className="stack small">
          <div><b>{x.klant} · {x.locatie}</b></div>
          <div>{fmtDateTime(x.start_at)} – {x.end_at ? fmtDateTime(x.end_at) : "lopend"} · pauze {x.pause_min} min + {x.pauzes.length} geregistreerde pauze(s)</div>
          <div>Bron: {x.source} · Status: <StatusBadge s={x.status} /> {x.location_check && <>· Locatiecontrole: <Badge color={x.location_check === "binnen" ? "green" : "amber"}>{x.location_check}</Badge> {x.start_distance_m != null && `${x.start_distance_m} m`}</>}</div>
          {x.manual_reason && <div>Reden handmatig: {x.manual_reason}</div>}
          {x.remarks && <div className="alert">{x.remarks}</div>}
          {work.length > 0 && <><div className="row between"><h3 style={{ margin: 0 }}>Uitgevoerd werk</h3><WorkBadge done={work.filter((k) => x.checklist[k]).length} total={work.length} /></div><WorkList items={work} done={x.checklist} /></>}
          <div className="row">{x.fotos.map((p: any) => p.mime.startsWith("video/") ? (photos[p.id] ? <video key={p.id} src={photos[p.id]} controls playsInline style={{ maxWidth: "100%", height: 200, borderRadius: 8 }} />
            : <button key={p.id} className="small" onClick={() => load(p)}>▶ Video bekijken ({Math.max(1, Math.round(p.size / 1e6))} MB)</button>) : photos[p.id] && <a key={p.id} href={photos[p.id]} target="_blank" rel="noreferrer"><img src={photos[p.id]} alt={p.filename} style={{ height: 90, borderRadius: 8 }} /></a>)}</div>
          {x.status === "ingediend" && can("goedkeuren") && <div className="row">
            <button className="success" onClick={async () => { await api(`/api/entries/${id}/decide`, { body: { approve: true } }); toast("Goedgekeurd", "ok"); onClose(); }}>Goedkeuren</button>
            <button className="danger" onClick={async () => { const reason = prompt("Reden van afkeuren?") || ""; await api(`/api/entries/${id}/decide`, { body: { approve: false, reason } }); onClose(); }}>Afkeuren</button></div>}
          <h3>Correctiegeschiedenis</h3>
          {x.wijzigingen.length === 0 ? <div className="muted">Geen correcties</div> : x.wijzigingen.map((c: any) => <div key={c.id} className="card small"><b>{fmtDateTime(c.ts)}</b> · {c.actor}<div>{c.reason}</div>
            <div className="muted">{c.before.start_at && `${fmtTime(c.before.start_at)}–${fmtTime(c.before.end_at)} → `}{c.after.start_at && `${fmtTime(c.after.start_at)}–${fmtTime(c.after.end_at)}`}</div></div>)}
        </div>
        {can("registraties") && (
          <div className="stack">
            <h3>Corrigeren</h3>
            {!f ? <button onClick={() => setF({ date: x.work_date, start: fmtTime(x.start_at), end: x.end_at ? fmtTime(x.end_at) : "", pause_min: x.pause_min, remarks: x.remarks, reason: "", clear_breaks: false })}>Registratie corrigeren</button> : <>
              <div className="form">
                <Field label="Datum"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
                <Field label="Begin"><input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
                <Field label="Eind"><input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
                <Field label="Extra pauze (min)"><input type="number" value={f.pause_min} onChange={(e) => setF({ ...f, pause_min: Number(e.target.value) })} /></Field>
                <label className="row full small"><input type="checkbox" checked={f.clear_breaks} onChange={(e) => setF({ ...f, clear_breaks: e.target.checked })} />Geregistreerde pauzes wissen (en pauze in minuten opgeven)</label>
                <Field label="Opmerkingen" full><textarea value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
                <Field label="Reden van correctie (verplicht)" full><input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
              </div>
              <button className="primary" disabled={f.reason.length < 3} onClick={async () => { try { await api(`/api/entries/${id}`, { method: "PATCH", body: { ...f, end: f.end || undefined } }); toast("Gecorrigeerd", "ok"); setF(null); d.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Correctie opslaan</button>
            </>}
          </div>
        )}
      </div>
    </Modal>
  );
}

function NewEntry({ onClose }: { onClose: () => void }) {
  const emps = useApi(() => api<any[]>("/api/employees?active=true"));
  const locs = useApi(() => api<any[]>("/api/locations"));
  const toast = useToast();
  const [f, setF] = useState({ employee_id: "", location_id: "", date: today(), start: "08:00", end: "12:00", pause_min: 0, reason: "", remarks: "" });
  return (
    <Modal title="Registratie toevoegen" onClose={onClose}>
      <div className="form">
        <Field label="Medewerker"><select value={f.employee_id} onChange={(e) => setF({ ...f, employee_id: e.target.value })}><option value="">Kies…</option>{emps.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label="Locatie"><select value={f.location_id} onChange={(e) => setF({ ...f, location_id: e.target.value })}><option value="">Kies…</option>{locs.data?.map((x) => <option key={x.id} value={x.id}>{x.klant} · {x.name}</option>)}</select></Field>
        <Field label="Datum"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Begin"><input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
        <Field label="Eind"><input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
        <Field label="Pauze (min)"><input type="number" value={f.pause_min} onChange={(e) => setF({ ...f, pause_min: Number(e.target.value) })} /></Field>
        <Field label="Reden (verplicht)" full><input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      </div>
      <button className="primary" disabled={!f.employee_id || !f.location_id || f.reason.length < 3} onClick={async () => { try { await api("/api/entries", { body: { ...f, employee_id: Number(f.employee_id), location_id: Number(f.location_id) } }); toast("Toegevoegd", "ok"); onClose(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button>
    </Modal>
  );
}

export function Weeks() {
  const { can } = useAuth();
  const [mon, setMon] = useState(mondayOf(new Date()));
  const [y, w] = isoWeek(mon);
  const r = useApi(() => api<any[]>(`/api/weeks?year=${y}&week=${w}`), [y, w]);
  const [sel, setSel] = useState<any>(null);
  return (
    <div>
      <div className="page-head"><h1>Weekbriefjes</h1><div className="row"><button onClick={() => setMon(addDays(mon, -7))}>‹</button><b>Week {w} - {y}</b><button onClick={() => setMon(addDays(mon, 7))}>›</button></div></div>
      <div className="card">{r.loading ? <Loading /> : <DataTable rows={r.data || []} rowKey={(x) => x.employee_id} onRow={setSel} cols={[
        { key: "naam", label: "Medewerker" }, { key: "personeelsnummer", label: "Pers.nr" },
        { key: "uren", label: "Uren", num: true, render: (x) => fmtHours(x.uren), total: (rs) => fmtHours(sum(rs, (x) => x.uren)) },
        { key: "overuren", label: "Overuren", num: true, render: (x) => fmtHours(x.overuren) },
        { key: "status", label: "Status", render: (x) => <StatusBadge s={x.status} /> },
        { key: "mail_id", label: "E-mail", render: (x) => x.mail_id ? <Badge color="blue">klaargezet</Badge> : "" },
      ]} />}</div>
      {sel && <WeekDetail emp={sel.employee_id} y={y} w={w} canApprove={can("goedkeuren")} canMail={can("mail")} onClose={() => { setSel(null); r.reload(); }} />}
    </div>
  );
}

function WeekDetail({ emp, y, w, canApprove, canMail, onClose }: { emp: number; y: number; w: number; canApprove: boolean; canMail: boolean; onClose: () => void }) {
  const d = useApi(() => api(`/api/weeks/${emp}/${y}/${w}`));
  const [sig, setSig] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const toast = useToast();
  if (!d.data) return <Modal title="Weekbriefje" onClose={onClose}><Loading /></Modal>;
  const x = d.data;
  return (
    <Modal title={`Weekbriefje ${x.medewerker.naam} · week ${w}`} onClose={onClose} wide>
      <div className="row" style={{ marginBottom: 10 }}><StatusBadge s={x.status} />
        <button className="small" onClick={() => download(`/api/weeks/${emp}/${y}/${w}/pdf`, `weekbriefje-${w}.pdf`, true)}>PDF</button>
        <button className="small" onClick={() => download(`/api/weeks/${emp}/${y}/${w}/xlsx`, `weekbriefje-${x.medewerker.personeelsnummer}-${y}-${w}.xlsx`)}>Excel</button></div>
      {x.opmerkingen && <div className="alert small">Opmerking medewerker: {x.opmerkingen}</div>}
      <DataTable search={false} rows={x.regels} cols={[
        { key: "dag", label: "Dag" }, { key: "klant", label: "Klant", render: (r) => `${r.klant} · ${r.object}` },
        { key: "start", label: "Begin", render: (r) => fmtTime(r.start) }, { key: "eind", label: "Eind", render: (r) => fmtTime(r.eind) },
        { key: "pauze_min", label: "Pauze", num: true }, { key: "uren", label: "Uren", num: true, render: (r) => fmtHours(r.uren), total: () => fmtHours(x.totaal.uren) },
        { key: "status", label: "Status", render: (r) => <StatusBadge s={r.status} /> },
      ]} />
      {x.totaal.kosten_totaal !== undefined && <p className="small muted">Loonkosten week: {fmtMoney(x.totaal.kosten_totaal)} (basis {fmtMoney(x.totaal.loon_basis)}, toeslagen {fmtMoney(x.totaal.toeslagen)}, reiskosten {fmtMoney(x.totaal.reiskosten)})</p>}
      {canApprove && x.status === "ondertekend" && <div className="stack"><h3>Goedkeuren en ondertekenen</h3><SignaturePad onChange={setSig} />
        <div className="row"><button className="success" disabled={!sig} onClick={async () => { try { await api(`/api/weeks/${emp}/${y}/${w}/decide`, { body: { approve: true, signature_png_b64: sig } }); toast("Goedgekeurd", "ok"); d.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Goedkeuren</button>
          <button className="danger" onClick={async () => { const reason = prompt("Reden van afkeuren?") || ""; await api(`/api/weeks/${emp}/${y}/${w}/decide`, { body: { approve: false, reason } }); d.reload(); }}>Afkeuren</button></div></div>}
      {x.status === "open" && <div className="alert amber small">Wacht op ondertekening door de medewerker in de app.</div>}
      {canMail && x.status === "goedgekeurd" && <button className="primary" onClick={() => setAsk(true)}>E-mail klaarzetten naar urenadministratie</button>}
      {ask && <Confirm text="Er wordt een concept-e-mail met PDF en Excel klaargezet. U verzendt deze daarna zelf via Beheer > E-mail." onNo={() => setAsk(false)}
        onYes={async () => { setAsk(false); try { await api(`/api/weeks/${emp}/${y}/${w}/prepare-mail`, { method: "POST" }); toast("Klaargezet in Uitgaande e-mail", "ok"); } catch (e) { toast(errMsg(e), "error"); } }} />}
    </Modal>
  );
}

export function LeavePage() {
  const [st, setSt] = useState("aangevraagd");
  const r = useApi(() => api<any[]>(`/api/leave${st ? `?status=${st}` : ""}`), [st]);
  const { can } = useAuth();
  return (
    <div>
      <div className="page-head"><h1>Verlof en ziekte</h1><select style={{ width: "auto" }} value={st} onChange={(e) => setSt(e.target.value)}><option value="aangevraagd">Openstaand</option><option value="gemeld">Ziek gemeld</option><option value="">Alles</option></select></div>
      <div className="alert small" style={{ marginBottom: 12 }}>Ziekmeldingen bevatten bewust geen medische gegevens (AVG). Registreer die ook niet in opmerkingen.</div>
      <div className="card"><DataTable rows={r.data || []} cols={[
        { key: "medewerker", label: "Medewerker" }, { key: "kind", label: "Soort" }, { key: "date_from", label: "Van", render: (x) => fmtDate(x.date_from) },
        { key: "date_to", label: "Tot", render: (x) => fmtDate(x.date_to) }, { key: "hours", label: "Uren", num: true }, { key: "note", label: "Opmerking" },
        { key: "status", label: "Status", render: (x) => <StatusBadge s={x.status} /> },
        { key: "x", label: "", render: (x) => x.status === "aangevraagd" && can("verlof") && <div className="row">
          <button className="small success" onClick={async () => { await api(`/api/leave/${x.id}/decide`, { body: { approve: true } }); r.reload(); }}>Goedkeuren</button>
          <button className="small danger" onClick={async () => { await api(`/api/leave/${x.id}/decide`, { body: { approve: false, reason: prompt("Reden?") || "" } }); r.reload(); }}>Afwijzen</button></div> },
      ]} /></div>
    </div>
  );
}

export { isoDate };
