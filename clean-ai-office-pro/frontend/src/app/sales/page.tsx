"use client";
import { useState } from "react";
import { Badge, Field, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { api, d, eur, useApi } from "@/lib/api";

const STAGES = ["lead", "gekwalificeerd", "voorstel", "onderhandeling", "gewonnen", "verloren"];

export default function Sales() {
  const [tab, setTab] = useState("crm");
  const { data: pros, reload } = useApi<any[]>("/sales/prospects");
  const { data: tenders, reload: reloadT } = useApi<any[]>("/sales/tenders");
  const [np, setNp] = useState<any>(null);
  const [nt, setNt] = useState<any>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [feed, setFeed] = useState("");
  const toast = useToast();

  const patch = async (p: any, body: any) => { await api(`/sales/prospects/${p.id}`, { method: "PATCH", json: body }); reload(); };
  const proposal = async (p: any) => {
    try { await api(`/sales/prospects/${p.id}/proposal`, { method: "POST" }); toast("Voorstel klaargezet in het Goedkeuringscentrum"); reload(); }
    catch (e: any) { toast(e.message); }
  };
  const addP = async () => {
    try { await api("/sales/prospects", { method: "POST", json: { ...np, value_estimate: Number(np.value_estimate) || 0 } }); setNp(null); reload(); }
    catch (e: any) { toast(e.message); }
  };
  const imp = async () => { const r = await api("/sales/import", { method: "POST", json: { csv } }); toast(`${r.toegevoegd} toegevoegd, ${r.overgeslagen.length} overgeslagen (dubbel)`); setCsv(null); reload(); };
  const addT = async () => { await api("/sales/tenders", { method: "POST", json: { ...nt, deadline: nt.deadline || null, estimated_value: Number(nt.estimated_value) || null } }); setNt(null); reloadT(); };
  const readFeed = async () => {
    try { const r = await api("/sales/tenders/feed", { method: "POST", json: { url: feed } }); toast(`${r.gelezen} gelezen, ${r.relevant_toegevoegd} relevant toegevoegd`); reloadT(); }
    catch (e: any) { toast(e.message); }
  };
  const pipeline = (pros || []).filter((p) => !["gewonnen", "verloren"].includes(p.stage)).reduce((a, p) => a + (p.value_estimate || 0), 0);

  return (
    <>
      <PageHead title="Sales & CRM" sub={`Pipeline ${eur(pipeline)} · alleen benaderen met toestemming of via een algemeen zakelijk adres, altijd met afmeldmogelijkheid`}>
        <button className="btn" onClick={() => setCsv("bedrijf,sector,plaats,website,email\n")}>CSV importeren</button>
        <button className="btn primary" onClick={() => setNp({ company: "", sector: "", city: "", website: "", contact_name: "", contact_email: "", consent_status: "geen", value_estimate: "", notes: "" })}>+ Prospect</button>
      </PageHead>
      <div className="alert small">De Sales-agent start <b>geen</b> campagnes of ongevraagde reclame. Elk voorstel gaat eerst naar het Goedkeuringscentrum; afgemelde contacten en recent benaderde prospects worden automatisch overgeslagen.</div>
      <Tabs tabs={[["crm", "Prospects"], ["aanbestedingen", "Aanbestedingen"]]} value={tab} onChange={setTab} />

      {tab === "crm" && (!pros ? <Loading /> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Bedrijf</th><th>Sector / plaats</th><th>Contact</th><th>Fase</th><th>Toestemming</th><th>Waarde/jr</th><th>Laatste contact</th><th></th></tr></thead>
          <tbody>{pros.map((p) => (
            <tr key={p.id}><td><b>{p.company}</b><div className="small muted">{p.website}</div></td><td>{p.sector} · {p.city}</td><td className="small">{p.contact_name}<div>{p.contact_email}</div></td>
              <td><select value={p.stage} onChange={(e) => patch(p, { stage: e.target.value })} style={{ width: 140 }}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></td>
              <td><select value={p.consent_status} onChange={(e) => patch(p, { consent_status: e.target.value })} style={{ width: 130 }}><option value="geen">geen</option><option value="gevraagd">gevraagd</option><option value="gegeven">gegeven</option><option value="afgemeld">afgemeld</option></select></td>
              <td>{eur(p.value_estimate)}</td><td>{d(p.last_contact)}</td>
              <td>{p.benaderen_toegestaan ? <button className="btn sm primary" onClick={() => proposal(p)}>Voorstel opstellen</button> : <span className="small muted" title={p.toelichting}>🚫 {p.toelichting.slice(0, 40)}</span>}</td></tr>))}</tbody></table></div>
      ))}

      {tab === "aanbestedingen" && <>
        <div className="card" style={{ marginBottom: 12 }}><div className="row">
          <input style={{ flex: 1 }} placeholder="RSS-feed met aanbestedingen (bijv. een zoekopdracht-feed van TenderNed of een tenderdienst)" value={feed} onChange={(e) => setFeed(e.target.value)} />
          <button className="btn" disabled={!feed} onClick={readFeed}>Feed lezen</button>
          <button className="btn primary" onClick={() => setNt({ title: "", buyer: "", deadline: "", estimated_value: "", url: "", notes: "" })}>+ Aanbesteding</button></div></div>
        {!tenders ? <Loading /> : <div className="card table-wrap"><table>
          <thead><tr><th>Titel</th><th>Aanbesteder</th><th>Deadline</th><th>Waarde</th><th>Relevantie</th><th>Status</th></tr></thead>
          <tbody>{tenders.map((t) => <tr key={t.id}><td>{t.url ? <a href={t.url} target="_blank" rel="noreferrer">{t.title}</a> : t.title}</td><td>{t.buyer}</td><td>{d(t.deadline)}</td><td>{eur(t.estimated_value)}</td><td><Badge s={t.relevance >= 7 ? "ok" : t.relevance >= 4 ? "waarschuwing" : ""}>{t.relevance}/10</Badge></td><td><Badge s={t.status} /></td></tr>)}</tbody></table></div>}
      </>}

      {np && (
        <Modal title="Nieuwe prospect" onClose={() => setNp(null)}>
          <div className="form-grid">
            {[["company", "Bedrijf *"], ["sector", "Sector"], ["city", "Plaats"], ["website", "Website"], ["contact_name", "Contactpersoon"], ["contact_email", "E-mail"], ["value_estimate", "Geschatte waarde/jaar"]].map(([k, l]) =>
              <Field key={k} label={l}><input value={np[k]} onChange={(e) => setNp({ ...np, [k]: e.target.value })} /></Field>)}
            <Field label="Toestemming"><select value={np.consent_status} onChange={(e) => setNp({ ...np, consent_status: e.target.value })}><option value="geen">geen</option><option value="gevraagd">gevraagd</option><option value="gegeven">gegeven</option></select></Field>
          </div>
          <p className="small muted">Dubbele bedrijven (zelfde domein of naam+plaats) worden geweigerd.</p>
          <button className="btn primary" disabled={!np.company} onClick={addP}>Opslaan</button>
        </Modal>
      )}
      {csv !== null && (
        <Modal title="Prospects importeren (CSV)" onClose={() => setCsv(null)}>
          <p className="small muted">Kolommen: bedrijf, sector, plaats, website, email, contact, toestemming. Importeer alleen gegevens die u rechtmatig heeft verkregen.</p>
          <textarea rows={8} className="mono" value={csv} onChange={(e) => setCsv(e.target.value)} />
          <button className="btn primary" onClick={imp}>Importeren</button>
        </Modal>
      )}
      {nt && (
        <Modal title="Aanbesteding toevoegen" onClose={() => setNt(null)}>
          <div className="form-grid">
            <Field label="Titel *"><input value={nt.title} onChange={(e) => setNt({ ...nt, title: e.target.value })} /></Field>
            <Field label="Aanbesteder"><input value={nt.buyer} onChange={(e) => setNt({ ...nt, buyer: e.target.value })} /></Field>
            <Field label="Deadline"><input type="date" value={nt.deadline} onChange={(e) => setNt({ ...nt, deadline: e.target.value })} /></Field>
            <Field label="Geschatte waarde"><input type="number" value={nt.estimated_value} onChange={(e) => setNt({ ...nt, estimated_value: e.target.value })} /></Field>
            <Field label="URL"><input value={nt.url} onChange={(e) => setNt({ ...nt, url: e.target.value })} /></Field>
          </div>
          <Field label="Notities"><textarea rows={2} value={nt.notes} onChange={(e) => setNt({ ...nt, notes: e.target.value })} /></Field>
          <button className="btn primary" disabled={!nt.title} onClick={addT}>Opslaan</button>
        </Modal>
      )}
    </>
  );
}
