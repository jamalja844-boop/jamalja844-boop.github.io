"use client";
import { useState } from "react";
import { Badge, Field, Kpi, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { api, d, DAGEN, eur, iso, num, useApi } from "@/lib/api";
import { TALEN } from "@/lib/portaal-i18n";

const EMPTY_EMP = { name: "", phone: "", email: "", home_city: "", language: "nl", contract_hours_week: 20, hourly_wage: 15, contract_start: "", contract_end: "", has_car: false, whatsapp_consent: false, skills: [] as string[] };
const LANGS: Record<string, string> = { nl: "Nederlands", en: "Engels", pl: "Pools", tr: "Turks", ar: "Arabisch" };

export default function Personeel() {
  const [tab, setTab] = useState("medewerkers");
  const { data: emps, error, reload } = useApi<any[]>("/employees");
  const { data: ov } = useApi<any>(tab === "overzicht" ? "/hr/overview" : null);
  const [dossierId, setDossierId] = useState<number | null>(null);
  const { data: dossier, error: dErr, reload: reloadD } = useApi<any>(dossierId ? `/hr/dossier/${dossierId}` : null);
  const [edit, setEdit] = useState<any>(null);
  const [avail, setAvail] = useState<any>(null);
  const [note, setNote] = useState({ category: "algemeen", content: "" });
  const [abs, setAbs] = useState<any>(null);
  const [instr, setInstr] = useState<any>({ topic: "kantoor", languages: ["nl", "en", "pl", "tr", "ar"], custom_text: "" });
  const [instrOut, setInstrOut] = useState<any>(null);
  const toast = useToast();

  const saveEmp = async () => {
    const body: any = {}; for (const k of Object.keys(EMPTY_EMP)) body[k] = (edit as any)[k] ?? (EMPTY_EMP as any)[k];
    body.contract_start = body.contract_start || null; body.contract_end = body.contract_end || null;
    body.contract_hours_week = Number(body.contract_hours_week); body.hourly_wage = Number(body.hourly_wage);
    if (typeof body.skills === "string") body.skills = body.skills.split(",").map((s: string) => s.trim()).filter(Boolean);
    try {
      await api(edit.id ? `/employees/${edit.id}` : "/employees", { method: edit.id ? "PUT" : "POST", json: body });
      setEdit(null); reload(); reloadD(); toast("Medewerker opgeslagen");
    } catch (e: any) { toast(e.message); }
  };
  const saveAvail = async () => {
    await api(`/employees/${avail.id}/availability`, { method: "PUT", json: { slots: avail.slots.filter((s: any) => s.on).map((s: any) => ({ weekday: s.weekday, start_time: s.start_time.slice(0, 5), end_time: s.end_time.slice(0, 5) })) } });
    setAvail(null); reload(); toast("Beschikbaarheid opgeslagen");
  };
  const addNote = async () => {
    try { await api(`/hr/dossier/${dossierId}/notes`, { method: "POST", json: note }); setNote({ ...note, content: "" }); reloadD(); }
    catch (e: any) { toast(e.message); }
  };
  const saveAbs = async () => {
    const r = await api("/hr/absences", { method: "POST", json: { ...abs, employee_id: Number(abs.employee_id), end_date: abs.end_date || null } });
    toast(abs.type === "ziek" ? `Ziekmelding: ${r.changes?.length ?? 0} vervanging(en) voorgesteld, ter goedkeuring` : "Afwezigheid geregistreerd");
    setAbs(null); reload(); reloadD();
  };
  const openAvail = (e: any) => setAvail({ id: e.id, name: e.name, slots: [0, 1, 2, 3, 4, 5, 6].map((w) => {
    const a = e.availability.find((x: any) => x.weekday === w);
    return { weekday: w, on: !!a, start_time: a?.start_time || "08:00", end_time: a?.end_time || "22:00" };
  }) });

  return (
    <>
      <PageHead title="Personeel & HR" sub="Medewerkers, beschikbaarheid, dossiers, verlof en verzuim (zonder medische gegevens)">
        <button className="btn" onClick={() => setAbs({ employee_id: "", type: "verlof", start_date: iso(new Date()), end_date: "" })}>Verlof / verzuim</button>
        <button className="btn primary" onClick={() => setEdit({ ...EMPTY_EMP })}>+ Medewerker</button>
      </PageHead>
      <Tabs tabs={[["medewerkers", "Medewerkers"], ["overzicht", "HR-overzicht"], ["instructies", "Werkinstructies"]]} value={tab} onChange={setTab} />

      {tab === "medewerkers" && (!emps ? <Loading error={error} /> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Naam</th><th>Woonplaats</th><th>Taal</th><th>Contract</th><th>Deze week</th><th>Beschikbaar</th><th>WhatsApp</th><th>Contracteinde</th><th></th></tr></thead>
          <tbody>{emps.map((e) => (
            <tr key={e.id}>
              <td><b>{e.name}</b>{e.afwezig && <> <Badge s="afgewezen">afwezig</Badge></>}{!e.active && <> <Badge s="inactief" /></>}<div className="small muted">{(e.skills || []).join(", ")}</div></td>
              <td>{e.home_city}{e.has_car ? " 🚗" : ""}</td><td>{e.language}</td><td>{num(e.contract_hours_week)} u</td>
              <td>{e.week_uren > e.contract_hours_week ? <Badge s="vervallen">{num(e.week_uren)} u</Badge> : `${num(e.week_uren)} u`}</td>
              <td className="small">{e.availability.map((a: any) => DAGEN[a.weekday]).join(" ") || "–"}</td>
              <td>{e.whatsapp_consent ? "✅" : "—"}</td><td>{d(e.contract_end)}</td>
              <td className="row" style={{ flexWrap: "nowrap" }}>
                <button className="btn sm" onClick={() => openAvail(e)}>Beschikbaarheid</button>
                <button className="btn sm" onClick={() => setDossierId(e.id)}>🔒 Dossier</button>
              </td>
            </tr>))}</tbody></table></div>
      ))}

      {tab === "overzicht" && (!ov ? <Loading /> : (
        <>
          <div className="kpis">
            <Kpi v={ov.contracten.length} l="Contracten aflopend (90 dagen)" />
            <Kpi v={ov.afwezigheid.length} l="Lopend/gepland verlof & verzuim" />
            <Kpi v={ov.ontbrekende_uren.length} l="Ontbrekende urenregistraties (14 dagen)" />
          </div>
          <div className="grid g2">
            <div className="card"><h3>Aflopende contracten</h3><table><tbody>{ov.contracten.map((c: any) => <tr key={c.employee_id}><td>{c.name}</td><td>{d(c.contract_end)}</td><td>{c.dagen_resterend} dagen</td><td><Badge s={c.dagen_resterend < 30 ? "spoed" : "waarschuwing"}>{c.status}</Badge></td></tr>)}</tbody></table></div>
            <div className="card"><h3>Verlof & verzuim</h3><p className="small muted">Alleen type en periode; geen medische details (AVG).</p><table><tbody>{ov.afwezigheid.map((a: any) => <tr key={a.id}><td>{a.name}</td><td><Badge s={a.type === "ziek" ? "klacht" : "info"}>{a.type}</Badge></td><td>{d(a.start_date)} – {a.end_date ? d(a.end_date) : "onbekend"}</td>
              <td>{!a.end_date && <button className="btn sm" onClick={async () => { await api(`/hr/absences/${a.id}/end`, { method: "POST" }); toast("Hersteld gemeld"); reload(); }}>Hersteld melden</button>}</td></tr>)}</tbody></table></div>
            <div className="card"><h3>Gewerkte uren vorige week</h3><table><thead><tr><th>Naam</th><th>Gewerkt</th><th>Gepland</th><th>Contract</th></tr></thead><tbody>{ov.uren_vorige_week.map((u: any) => <tr key={u.employee_id}><td>{u.name}</td><td>{num(u.gewerkt)}</td><td>{num(u.gepland)}</td><td>{num(u.contract)}</td></tr>)}</tbody></table></div>
            <div className="card"><h3>Ontbrekende urenregistraties</h3><table><tbody>{ov.ontbrekende_uren.map((m: any) => <tr key={m.shift_id}><td>{m.name}</td><td>{d(m.date)}</td></tr>)}</tbody></table></div>
          </div>
        </>
      ))}

      {tab === "instructies" && (
        <div className="grid g2">
          <div className="card">
            <h3>Meertalige werkinstructie</h3>
            <Field label="Onderwerp"><select value={instr.topic} onChange={(e) => setInstr({ ...instr, topic: e.target.value })}><option value="kantoor">Kantoorschoonmaak</option><option value="sanitair">Sanitair</option><option value="veiligheid">Veiligheid & middelen</option></select></Field>
            <Field label="Talen"><div className="row">{Object.entries(LANGS).map(([k, l]) => <label key={k} className="row small" style={{ gap: 4 }}><input type="checkbox" checked={instr.languages.includes(k)} onChange={(e) => setInstr({ ...instr, languages: e.target.checked ? [...instr.languages, k] : instr.languages.filter((x: string) => x !== k) })} />{l}</label>)}</div></Field>
            <Field label="Of eigen tekst (vertaling vereist een AI-sleutel)"><textarea rows={4} value={instr.custom_text} onChange={(e) => setInstr({ ...instr, custom_text: e.target.value })} /></Field>
            <button className="btn primary" onClick={async () => setInstrOut(await api("/hr/instructions", { method: "POST", json: { ...instr, custom_text: instr.custom_text || null } }))}>Genereren</button>
          </div>
          <div>{instrOut && Object.entries(instrOut.instructies).map(([l, t]: any) => (
            <div key={l} className="card" style={{ marginBottom: 10 }} dir={l === "ar" ? "rtl" : "ltr"}><b>{LANGS[l] || l}</b><pre className="wrap small" style={{ marginTop: 6 }}>{t}</pre></div>))}</div>
        </div>
      )}

      {dossierId && (
        <Modal title="🔒 Personeelsdossier" onClose={() => setDossierId(null)}>
          {!dossier ? <Loading error={dErr} /> : <>
            <div className="alert small">Inzage wordt gelogd. Leg <b>geen medische informatie</b> vast: het systeem blokkeert dat automatisch.</div>
            <div className="row"><h3 style={{ margin: 0 }}>{dossier.employee.name}</h3><button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setEdit({ ...dossier.employee, skills: (dossier.employee.skills || []).join(", ") })}>Gegevens bewerken</button></div>
            <div className="small muted" style={{ margin: "6px 0" }}>{dossier.employee.phone} · {dossier.employee.email} · {dossier.employee.home_city} · uurloon {eur(dossier.employee.hourly_wage)} · contract {d(dossier.employee.contract_start)} – {d(dossier.employee.contract_end)}</div>
            <h3>Afwezigheid</h3>
            <table><tbody>{dossier.absences.map((a: any) => <tr key={a.id}><td>{a.type}</td><td>{d(a.start_date)} – {a.end_date ? d(a.end_date) : "…"}</td><td><Badge s={a.status} /></td></tr>)}</tbody></table>
            <h3>Notities</h3>
            {dossier.notes.map((n: any) => <div key={n.id} className="alert small"><Badge>{n.category}</Badge> {n.content} <span className="muted">· {n.created_by} {d(n.created_at)}</span></div>)}
            <div className="row">
              <select value={note.category} onChange={(e) => setNote({ ...note, category: e.target.value })} style={{ width: 140 }}><option>algemeen</option><option>contract</option><option>functioneren</option><option>afspraak</option></select>
              <input style={{ flex: 1 }} placeholder="Nieuwe notitie…" value={note.content} onChange={(e) => setNote({ ...note, content: e.target.value })} />
              <button className="btn primary" disabled={!note.content} onClick={addNote}>Toevoegen</button>
            </div>
          </>}
        </Modal>
      )}

      {edit && (
        <Modal title={edit.id ? "Medewerker bewerken" : "Nieuwe medewerker"} onClose={() => setEdit(null)}>
          <div className="form-grid">
            <Field label="Naam *"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Telefoon"><input value={edit.phone || ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label="E-mail"><input value={edit.email || ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Woonplaats"><input value={edit.home_city || ""} onChange={(e) => setEdit({ ...edit, home_city: e.target.value })} /></Field>
            <Field label="Taal"><select value={edit.language} onChange={(e) => setEdit({ ...edit, language: e.target.value })}>{Object.entries(TALEN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Contracturen/week"><input type="number" value={edit.contract_hours_week} onChange={(e) => setEdit({ ...edit, contract_hours_week: e.target.value })} /></Field>
            <Field label="Uurloon (€)"><input type="number" step="0.01" value={edit.hourly_wage} onChange={(e) => setEdit({ ...edit, hourly_wage: e.target.value })} /></Field>
            <Field label="Contract start"><input type="date" value={edit.contract_start || ""} onChange={(e) => setEdit({ ...edit, contract_start: e.target.value })} /></Field>
            <Field label="Contract einde"><input type="date" value={edit.contract_end || ""} onChange={(e) => setEdit({ ...edit, contract_end: e.target.value })} /></Field>
            <Field label="Vaardigheden (komma's)"><input value={Array.isArray(edit.skills) ? edit.skills.join(", ") : edit.skills} onChange={(e) => setEdit({ ...edit, skills: e.target.value })} /></Field>
          </div>
          <div className="row" style={{ margin: "8px 0 12px" }}>
            <label className="row small"><input type="checkbox" checked={edit.has_car} onChange={(e) => setEdit({ ...edit, has_car: e.target.checked })} /> Eigen auto</label>
            <label className="row small"><input type="checkbox" checked={edit.whatsapp_consent} onChange={(e) => setEdit({ ...edit, whatsapp_consent: e.target.checked })} /> Toestemming voor WhatsApp-berichten</label>
          </div>
          <button className="btn primary" disabled={!edit.name} onClick={saveEmp}>Opslaan</button>
        </Modal>
      )}

      {avail && (
        <Modal title={`Beschikbaarheid ${avail.name}`} onClose={() => setAvail(null)}>
          <table><tbody>{avail.slots.map((s: any, i: number) => (
            <tr key={i}><td><label className="row"><input type="checkbox" checked={s.on} onChange={(e) => { const sl = [...avail.slots]; sl[i] = { ...s, on: e.target.checked }; setAvail({ ...avail, slots: sl }); }} />{DAGEN[s.weekday]}</label></td>
              <td><input type="time" disabled={!s.on} value={s.start_time.slice(0, 5)} onChange={(e) => { const sl = [...avail.slots]; sl[i] = { ...s, start_time: e.target.value }; setAvail({ ...avail, slots: sl }); }} /></td>
              <td><input type="time" disabled={!s.on} value={s.end_time.slice(0, 5)} onChange={(e) => { const sl = [...avail.slots]; sl[i] = { ...s, end_time: e.target.value }; setAvail({ ...avail, slots: sl }); }} /></td></tr>))}</tbody></table>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={saveAvail}>Opslaan</button>
        </Modal>
      )}

      {abs && (
        <Modal title="Verlof of verzuim registreren" onClose={() => setAbs(null)}>
          <Field label="Medewerker"><select value={abs.employee_id} onChange={(e) => setAbs({ ...abs, employee_id: e.target.value })}><option value="">Kies…</option>{(emps || []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
          <div className="form-grid">
            <Field label="Type"><select value={abs.type} onChange={(e) => setAbs({ ...abs, type: e.target.value })}><option value="verlof">Verlof</option><option value="ziek">Ziek</option><option value="bijzonder_verlof">Bijzonder verlof</option></select></Field>
            <Field label="Van"><input type="date" value={abs.start_date} onChange={(e) => setAbs({ ...abs, start_date: e.target.value })} /></Field>
            <Field label="Tot"><input type="date" value={abs.end_date} onChange={(e) => setAbs({ ...abs, end_date: e.target.value })} /></Field>
          </div>
          {abs.type === "ziek" && <div className="alert small">De Personeelsplanner zoekt automatisch vervanging en zet het voorstel klaar voor goedkeuring. Geen medische details invullen.</div>}
          <button className="btn primary" disabled={!abs.employee_id} onClick={saveAbs}>Registreren</button>
        </Modal>
      )}
    </>
  );
}
