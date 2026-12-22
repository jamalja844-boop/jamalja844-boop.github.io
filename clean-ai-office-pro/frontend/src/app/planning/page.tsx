"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Badge, Field, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { addDays, api, d, DAGEN, iso, num, useApi, weekStart } from "@/lib/api";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false, loading: () => <div className="empty">Kaart laden…</div> });

export default function Planning() {
  const [ws, setWs] = useState(weekStart());
  const [tab, setTab] = useState("week");
  const start = iso(ws), end = iso(addDays(ws, 6));
  const { data: shifts, reload } = useApi<any[]>(`/planning/shifts?start=${start}&end=${end}`, 10000);
  const { data: conflicts, reload: reloadC } = useApi<any[]>(`/planning/conflicts?start=${start}&end=${end}`, 15000);
  const { data: emps } = useApi<any[]>("/employees");
  const { data: locs } = useApi<any[]>("/locations");
  const { data: map } = useApi<any>(tab === "kaart" ? "/map" : null);
  const { data: wa } = useApi<any[]>(tab === "whatsapp" ? `/planning/whatsapp?start=${start}` : null);
  const [sel, setSel] = useState<any>(null);
  const [cands, setCands] = useState<any[] | null>(null);
  const [sick, setSick] = useState<{ employee_id: string; start: string; end: string } | null>(null);
  const [newShift, setNewShift] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const refresh = () => { reload(); reloadC(); };

  const generate = async () => {
    setBusy(true);
    try {
      const r = await api("/planning/generate", { method: "POST", json: { start, days: 7, request_approval: true } });
      toast(`${r.created} dienst(en) gepland, ${r.unassigned.length} zonder medewerker${r.approval_id ? ". Ter goedkeuring aangeboden." : ""}`);
    } catch (e: any) { toast(e.message); }
    setBusy(false);
    refresh();
  };
  const finalize = async () => {
    try { await api("/planning/finalize", { method: "POST", json: { start, end } }); toast("Rooster ter goedkeuring aangeboden"); }
    catch (e: any) { toast(e.message); }
  };
  const requestWa = async () => {
    const a = await api("/planning/whatsapp/request", { method: "POST", json: { start, end } });
    toast(`WhatsApp-berichten klaargezet in het Goedkeuringscentrum (#${a.id})`);
  };
  const openShift = async (s: any) => {
    setSel(s);
    setCands(null);
    setCands(await api(`/planning/shifts/${s.id}/candidates`));
  };
  const assign = async (empId: number | null) => {
    try {
      const r = await api(`/planning/shifts/${sel.id}`, { method: "PATCH", json: empId ? { employee_id: empId } : { unassign: true } });
      toast(r.approval_id ? "Dienst is definitief: wijziging ter goedkeuring aangeboden" : "Dienst bijgewerkt");
      setSel(null);
      refresh();
    } catch (e: any) { toast(e.message); }
  };
  const submitSick = async () => {
    if (!sick?.employee_id) return;
    const r = await api("/planning/sick", { method: "POST", json: { employee_id: Number(sick.employee_id), start: sick.start, end: sick.end || null } });
    toast(`${r.affected} dienst(en) geraakt, ${r.changes.length} vervanging(en) voorgesteld, ${r.unresolved.length} open`);
    setSick(null);
    refresh();
  };
  const addShift = async () => {
    try {
      await api("/planning/shifts", { method: "POST", json: { ...newShift, location_id: Number(newShift.location_id), employee_id: newShift.employee_id ? Number(newShift.employee_id) : null } });
      setNewShift(null);
      refresh();
    } catch (e: any) { toast(e.message); }
  };

  const totalHours = (shifts || []).filter((s) => s.status !== "geannuleerd").reduce((a, s) => a + s.hours, 0);
  return (
    <>
      <PageHead title="Personeelsplanning" sub={`Week ${d(start)} t/m ${d(end)} · ${num(totalHours)} uur · ${(shifts || []).length} diensten`}>
        <button className="btn" onClick={() => setWs(addDays(ws, -7))}>‹ Vorige</button>
        <button className="btn" onClick={() => setWs(weekStart())}>Deze week</button>
        <button className="btn" onClick={() => setWs(addDays(ws, 7))}>Volgende ›</button>
        <button className="btn primary" onClick={generate} disabled={busy}>⚡ Automatisch plannen</button>
        <button className="btn" onClick={finalize}>Ter goedkeuring</button>
        <button className="btn" onClick={() => setSick({ employee_id: "", start: iso(new Date()), end: "" })}>🤒 Ziekmelding</button>
        <button className="btn" onClick={() => setNewShift({ date: start, start_time: "18:00", end_time: "20:00", location_id: "", employee_id: "" })}>+ Dienst</button>
      </PageHead>

      {conflicts && conflicts.length > 0 && (
        <div className="alert warn">
          <b>{conflicts.length} aandachtspunt(en):</b>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{conflicts.slice(0, 8).map((c, i) => <li key={i} className="small">{c.tekst}</li>)}</ul>
        </div>
      )}
      {conflicts && conflicts.length === 0 && <div className="alert ok small">Geen dubbele afspraken, reistijdproblemen of overschrijdingen van contracturen deze week. ✅</div>}

      <Tabs tabs={[["week", "Weekrooster"], ["medewerkers", "Per medewerker"], ["kaart", "Kaart"], ["whatsapp", "WhatsApp-berichten"]]} value={tab} onChange={setTab} />

      {tab === "week" && (!shifts ? <Loading /> : (
        <div className="week">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const day = iso(addDays(ws, i));
            const list = shifts.filter((s) => s.date === day && s.status !== "geannuleerd");
            return (
              <div key={day} className="day">
                <h4>{DAGEN[i]} {addDays(ws, i).getDate()}-{addDays(ws, i).getMonth() + 1} · {list.length}</h4>
                {list.map((s) => (
                  <div key={s.id} className={`shift ${s.status} ${s.employee_id ? "" : "none"}`} onClick={() => openShift(s)}>
                    <div className="t">{s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}</div>
                    <div>{s.location}</div>
                    <div className="muted">{s.employee || "⚠️ geen medewerker"}</div>
                    {s.proposed_employee && <div style={{ color: "var(--warn)" }}>→ voorstel: {s.proposed_employee}</div>}
                    {s.status === "concept" && <Badge s="concept" />}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ))}

      {tab === "medewerkers" && emps && shifts && (
        <div className="card table-wrap"><table>
          <thead><tr><th>Medewerker</th>{[0, 1, 2, 3, 4, 5, 6].map((i) => <th key={i}>{DAGEN[i]}</th>)}<th>Uren</th><th>Contract</th></tr></thead>
          <tbody>{emps.filter((e) => e.active).map((e) => {
            const mine = shifts.filter((s) => s.employee_id === e.id && s.status !== "geannuleerd");
            const h = mine.reduce((a, s) => a + s.hours, 0);
            return (
              <tr key={e.id}>
                <td>{e.name}{e.afwezig && <> <Badge s="afgewezen">afwezig</Badge></>}</td>
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <td key={i} className="small">{mine.filter((s) => s.date === iso(addDays(ws, i))).map((s) => <div key={s.id}>{s.start_time.slice(0, 5)} {s.location}</div>)}</td>
                ))}
                <td><b>{num(h)}</b></td>
                <td>{h > e.contract_hours_week + 0.01 ? <Badge s="vervallen">{e.contract_hours_week}</Badge> : e.contract_hours_week}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}

      {tab === "kaart" && (map ? <div className="card"><MapView data={map} /></div> : <Loading />)}

      {tab === "whatsapp" && (
        <div>
          <div className="row" style={{ marginBottom: 10 }}>
            <button className="btn primary" onClick={requestWa}>📲 Alle berichten ter goedkeuring aanbieden</button>
            <span className="small muted">Alleen medewerkers met WhatsApp-toestemming ontvangen een bericht.</span>
          </div>
          <div className="grid g3">
            {(wa || []).map((m) => (
              <div key={m.employee_id} className="card">
                <div className="row"><b>{m.name}</b>{m.consent ? <Badge s="ok">toestemming</Badge> : <Badge s="afgemeld">geen toestemming</Badge>}</div>
                <div className="small muted">{m.phone}</div>
                <pre className="wrap small" style={{ marginTop: 6 }}>{m.text}</pre>
              </div>
            ))}
          </div>
        </div>
      )}

      {sel && (
        <Modal title={`${sel.location} · ${d(sel.date)} ${sel.start_time.slice(0, 5)}–${sel.end_time.slice(0, 5)}`} onClose={() => setSel(null)}>
          <p>Huidige medewerker: <b>{sel.employee || "geen"}</b> · status <Badge s={sel.status} /> {sel.travel_minutes ? `· reistijd ca. ${sel.travel_minutes} min` : ""}</p>
          {sel.status === "definitief" && <div className="alert warn small">Dit is een definitieve dienst. Een wijziging wordt eerst ter goedkeuring aangeboden.</div>}
          <h3>Geschikte medewerkers (beschikbaar, binnen contracturen, zonder overlap incl. reistijd)</h3>
          {!cands ? <Loading /> : cands.length === 0 ? <p className="muted">Geen geschikte medewerker gevonden.</p> : (
            <table><thead><tr><th>Naam</th><th>Reistijd</th><th>Uren week</th><th>Kent locatie</th><th></th></tr></thead><tbody>
              {cands.map((c) => <tr key={c.employee_id}><td>{c.name}</td><td>{c.travel_minutes} min</td><td>{c.week_hours}/{c.contract_hours}</td><td>{c.known_location ? "ja" : "nee"}</td><td><button className="btn sm primary" onClick={() => assign(c.employee_id)}>Inplannen</button></td></tr>)}
            </tbody></table>
          )}
          {sel.status !== "definitief" && sel.employee_id && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => assign(null)}>Medewerker loskoppelen</button>}
        </Modal>
      )}

      {sick && (
        <Modal title="Ziekmelding registreren" onClose={() => setSick(null)}>
          <div className="alert small">Er worden <b>geen medische details</b> opgeslagen, alleen dat de medewerker ziek is en de periode (AVG).</div>
          <Field label="Medewerker"><select value={sick.employee_id} onChange={(e) => setSick({ ...sick, employee_id: e.target.value })}><option value="">Kies…</option>{(emps || []).filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
          <div className="form-grid">
            <Field label="Ziek vanaf"><input type="date" value={sick.start} onChange={(e) => setSick({ ...sick, start: e.target.value })} /></Field>
            <Field label="Verwacht tot (optioneel)"><input type="date" value={sick.end} onChange={(e) => setSick({ ...sick, end: e.target.value })} /></Field>
          </div>
          <button className="btn primary" onClick={submitSick}>Registreren en vervanging zoeken</button>
        </Modal>
      )}

      {newShift && (
        <Modal title="Dienst toevoegen" onClose={() => setNewShift(null)}>
          <Field label="Locatie"><select value={newShift.location_id} onChange={(e) => setNewShift({ ...newShift, location_id: e.target.value })}><option value="">Kies…</option>{(locs || []).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.customer})</option>)}</select></Field>
          <div className="form-grid">
            <Field label="Datum"><input type="date" value={newShift.date} onChange={(e) => setNewShift({ ...newShift, date: e.target.value })} /></Field>
            <Field label="Van"><input type="time" value={newShift.start_time} onChange={(e) => setNewShift({ ...newShift, start_time: e.target.value })} /></Field>
            <Field label="Tot"><input type="time" value={newShift.end_time} onChange={(e) => setNewShift({ ...newShift, end_time: e.target.value })} /></Field>
          </div>
          <Field label="Medewerker (optioneel)"><select value={newShift.employee_id} onChange={(e) => setNewShift({ ...newShift, employee_id: e.target.value })}><option value="">Later kiezen</option>{(emps || []).filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
          <button className="btn primary" onClick={addShift} disabled={!newShift.location_id}>Opslaan als concept</button>
        </Modal>
      )}
    </>
  );
}
