"use client";
import { useState } from "react";
import { Badge, Empty, Field, Kpi, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { api, d, num, useApi } from "@/lib/api";

export default function Kwaliteit() {
  const [tab, setTab] = useState("klachten");
  const { data, reload } = useApi<any>("/quality/overview");
  const { data: locs } = useApi<any[]>("/locations");
  const [comp, setComp] = useState<any>(null);
  const [chk, setChk] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [cl, setCl] = useState<any>(null);
  const toast = useToast();

  const addComplaint = async () => {
    await api("/quality/complaints", { method: "POST", json: { ...comp, location_id: Number(comp.location_id) } });
    toast("Klacht geregistreerd en hercontrole ingepland"); setComp(null); reload();
  };
  const addCheck = async () => {
    const fd = new FormData();
    fd.append("location_id", chk.location_id); fd.append("score", chk.score); fd.append("findings", chk.findings);
    for (const f of chk.files || []) fd.append("photos", f);
    const r = await api("/quality/checks", { method: "POST", body: fd });
    setChk(null); setResult(r); reload();
  };
  const makeCl = async (lid: number) => { setCl(await api(`/quality/checklists/${lid}`, { method: "POST" })); reload(); };

  if (!data) return <Loading />;
  const r = data.rapport;
  return (
    <>
      <PageHead title="Kwaliteit" sub="Checklists, controles met foto-analyse, klachten, hercontroles en terugkerende problemen">
        <button className="btn" onClick={() => setComp({ location_id: "", description: "", severity: "normaal" })}>+ Klacht</button>
        <button className="btn primary" onClick={() => setChk({ location_id: "", score: 8, findings: "", files: [] })}>+ Kwaliteitscontrole</button>
      </PageHead>
      <div className="kpis">
        <Kpi v={num(r.gemiddelde_score)} l="Gemiddelde score (30 dagen)" /><Kpi v={r.controles} l="Controles" />
        <Kpi v={r.klachten} l="Klachten" /><Kpi v={r.open_klachten} l="Open klachten" /><Kpi v={r.terugkerend.length} l="Terugkerende problemen" />
      </div>
      {r.terugkerend.map((t: any, i: number) => <div key={i} className="alert warn small"><b>🔁 {t.location} · {t.categorie} ({t.aantal}x):</b> {t.advies}</div>)}
      <Tabs tabs={[["klachten", "Klachten"], ["controles", "Controles"], ["checklists", "Checklists"], ["locaties", "Score per locatie"]]} value={tab} onChange={setTab} />

      {tab === "klachten" && (data.klachten.length === 0 ? <Empty>Geen klachten</Empty> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Datum</th><th>Locatie</th><th>Omschrijving</th><th>Categorie</th><th>Ernst</th><th>Hercontrole</th><th>Status</th><th></th></tr></thead>
          <tbody>{data.klachten.map((c: any) => <tr key={c.id}><td>{d(c.created_at)}</td><td>{c.location}</td><td>{c.description}</td><td>{c.category}</td><td><Badge s={c.severity === "hoog" ? "spoed" : ""}>{c.severity}</Badge></td><td>{d(c.recheck_date)}</td><td><Badge s={c.status} /></td>
            <td className="row" style={{ flexWrap: "nowrap" }}>{c.status !== "opgelost" && <>
              <button className="btn sm" onClick={async () => { await api(`/quality/complaints/${c.id}/resolve`, { method: "POST" }); reload(); }}>Opgelost</button>
              <button className="btn sm" onClick={async () => { await api(`/quality/complaints/${c.id}/recheck?days=3`, { method: "POST" }); toast("Hercontrole ingepland"); reload(); }}>Hercontrole</button></>}</td></tr>)}</tbody></table></div>
      ))}

      {tab === "controles" && (
        <div className="card table-wrap"><table>
          <thead><tr><th>Datum</th><th>Locatie</th><th>Inspecteur</th><th>Score</th><th>Bevindingen</th><th>Foto's</th><th>Status</th></tr></thead>
          <tbody>{data.controles.map((c: any) => <tr key={c.id} className="clickable" onClick={() => c.results?.length && setResult(c)}><td>{d(c.date)}</td><td>{c.location}</td><td>{c.inspector}</td><td><Badge s={c.score >= 7.5 ? "ok" : c.score >= 6 ? "waarschuwing" : "fout"}>{num(c.score)}</Badge></td><td>{c.findings}</td><td>{c.photos?.length || 0}</td><td><Badge s={c.status} /></td></tr>)}</tbody></table></div>
      )}

      {tab === "checklists" && (
        <div className="grid g2">
          <div className="card"><h3>Checklist maken per locatie</h3><table><tbody>{(locs || []).map((l) => <tr key={l.id}><td>{l.name}<div className="small muted">{l.building_type}</div></td><td><button className="btn sm" onClick={() => makeCl(l.id)}>Checklist maken</button></td></tr>)}</tbody></table></div>
          <div className="card"><h3>Bestaande checklists</h3>{data.checklists.length === 0 ? <p className="muted small">Nog geen checklists</p> :
            data.checklists.map((c: any) => <div key={c.id} className="row small" style={{ marginBottom: 6 }}><span>📋 {c.name} ({c.items.length} punten)</span><button className="btn sm" onClick={() => setCl(c)}>Bekijken</button></div>)}</div>
        </div>
      )}

      {tab === "locaties" && <div className="card"><table><thead><tr><th>Locatie</th><th>Gemiddelde</th><th>Controles</th></tr></thead><tbody>{r.per_locatie.map((p: any) => <tr key={p.location}><td>{p.location}</td><td>{num(p.gemiddelde)}</td><td>{p.aantal}</td></tr>)}</tbody></table></div>}

      {comp && (
        <Modal title="Klacht registreren" onClose={() => setComp(null)}>
          <Field label="Locatie"><select value={comp.location_id} onChange={(e) => setComp({ ...comp, location_id: e.target.value })}><option value="">Kies…</option>{(locs || []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
          <Field label="Omschrijving"><textarea rows={3} value={comp.description} onChange={(e) => setComp({ ...comp, description: e.target.value })} /></Field>
          <Field label="Ernst"><select value={comp.severity} onChange={(e) => setComp({ ...comp, severity: e.target.value })}><option>laag</option><option>normaal</option><option>hoog</option></select></Field>
          <button className="btn primary" disabled={!comp.location_id || !comp.description} onClick={addComplaint}>Registreren</button>
        </Modal>
      )}

      {chk && (
        <Modal title="Kwaliteitscontrole" onClose={() => setChk(null)}>
          <Field label="Locatie"><select value={chk.location_id} onChange={(e) => setChk({ ...chk, location_id: e.target.value })}><option value="">Kies…</option>{(locs || []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
          <Field label={`Score: ${chk.score}`}><input type="range" min={1} max={10} step={0.1} value={chk.score} onChange={(e) => setChk({ ...chk, score: e.target.value })} /></Field>
          <Field label="Bevindingen"><textarea rows={3} value={chk.findings} onChange={(e) => setChk({ ...chk, findings: e.target.value })} /></Field>
          <Field label="Foto's (worden technisch gecontroleerd; inhoudelijke analyse met AI-sleutel)"><input type="file" accept="image/*" multiple onChange={(e) => setChk({ ...chk, files: Array.from(e.target.files || []) })} /></Field>
          <button className="btn primary" disabled={!chk.location_id} onClick={addCheck}>Opslaan</button>
        </Modal>
      )}

      {result && (
        <Modal title="Resultaat controle" onClose={() => setResult(null)}>
          <p>Score <b>{num(result.score)}</b> · {result.findings}</p>
          {(result.results || []).length === 0 ? <p className="muted">Geen foto's toegevoegd.</p> : result.results.map((a: any, i: number) => (
            <div key={i} className="card" style={{ marginBottom: 8 }}>
              <b>{a.bestand}</b> · {a.afmeting?.join("×")} px · helderheid {a.helderheid} · scherpte {a.scherpte_index}
              <div>{a.technisch_bruikbaar ? <Badge s="ok">technisch bruikbaar</Badge> : <Badge s="waarschuwing">{a.technische_opmerkingen.join("; ")}</Badge>}</div>
              {a.inhoudelijke_analyse ? <pre className="wrap small" style={{ marginTop: 6 }}>{a.inhoudelijke_analyse}</pre> : <p className="small muted">{a.opmerking}</p>}
            </div>))}
        </Modal>
      )}

      {cl && (
        <Modal title={cl.name} onClose={() => setCl(null)}>
          <table><thead><tr><th>Ruimte</th><th>Taak</th><th>Frequentie</th><th>✓</th></tr></thead><tbody>{cl.items.map((it: any, i: number) => <tr key={i}><td>{it.ruimte}</td><td>{it.taak}</td><td>{it.frequentie}</td><td><input type="checkbox" /></td></tr>)}</tbody></table>
          <button className="btn" style={{ marginTop: 10 }} onClick={() => window.print()}>Afdrukken</button>
        </Modal>
      )}
    </>
  );
}
