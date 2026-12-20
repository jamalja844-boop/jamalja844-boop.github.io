"use client";
import { useState } from "react";
import Workflow from "@/components/Workflow";
import { Badge, Empty, Field, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { api, d, download, eur, num, useApi } from "@/lib/api";

const TYPES = ["kantoor", "school", "zorg", "woning", "horeca", "bouw", "overig"];
const EXTRAS = [["glasbewassing", "Glasbewassing"], ["vloeronderhoud", "Vloeronderhoud"], ["sanitair_intensief", "Intensief sanitair"], ["dieptereiniging", "Dieptereiniging"]];

export default function Offertes() {
  const [tab, setTab] = useState("offertes");
  const { data: quotes, reload } = useApi<any[]>("/quotes", 8000);
  const { data: reqs, reload: reloadR } = useApi<any[]>("/quote-requests", 8000);
  const { data: wfs } = useApi<any[]>(tab === "workflows" ? "/workflows" : null, 4000);
  const { data: docs } = useApi<any[]>("/documents");
  const { data: vat, reload: reloadVat } = useApi<any>("/quotes/vat-check");
  const [calc, setCalc] = useState<any>({ surface_m2: 500, building_type: "kantoor", visits_per_week: 3, extras: [], glass_m2: "", weekend: false });
  const [res, setRes] = useState<any>(null);
  const [nreq, setNreq] = useState<any>(null);
  const [fix, setFix] = useState<any>(null);
  const [sel, setSel] = useState<any>(null);
  const [acc, setAcc] = useState<any>(null);
  const toast = useToast();

  const openAccept = (q: any) => {
    const r = (reqs || []).find((x) => x.id === q.request_id) || {};
    setAcc({ q, create_customer: true, create_invoice: true, start_date: new Date().toISOString().slice(0, 10), hasCustomer: !!q.customer_id,
      customer: { name: r.company || r.sender_name || "", contact_name: r.sender_name || "", email: r.sender_email || "", address: r.address || "", postal_code: "", city: r.city || "" } });
  };
  const doAccept = async () => {
    try {
      const r = await api(`/quotes/${acc.q.id}/accept`, { method: "POST", json: { create_customer: acc.create_customer, create_invoice: acc.create_invoice, start_date: acc.start_date, customer: acc.hasCustomer ? null : acc.customer } });
      setAcc({ ...acc, result: r }); reload();
    } catch (e: any) { toast(e.message); }
  };

  const runCalc = async () => setRes(await api("/quotes/calculate", { method: "POST", json: { ...calc, surface_m2: Number(calc.surface_m2), visits_per_week: Number(calc.visits_per_week), glass_m2: calc.glass_m2 ? Number(calc.glass_m2) : null } }));
  const submitReq = async () => {
    const body = { ...nreq, surface_m2: nreq.surface_m2 ? Number(nreq.surface_m2) : null, visits_per_week: nreq.visits_per_week ? Number(nreq.visits_per_week) : null };
    const r = await api("/quote-requests", { method: "POST", json: body });
    toast(r.workflow.status === "wachtend" && r.workflow.current_step < 6 ? "Workflow wacht op ontbrekende gegevens" : "Workflow doorlopen: offerte ligt klaar ter goedkeuring");
    setNreq(null); setTab("workflows"); reload(); reloadR();
  };
  const rerun = async () => {
    await api(`/quote-requests/${fix.id}/rerun`, { method: "POST", json: { surface_m2: Number(fix.surface_m2) || null, visits_per_week: Number(fix.visits_per_week) || null, building_type: fix.building_type } });
    setFix(null); reload(); reloadR(); toast("Workflow opnieuw gestart");
  };
  const setStatus = async (q: any, status: string) => { await api(`/quotes/${q.id}/status?status=${status}`, { method: "POST" }); reload(); };
  const reqSend = async (q: any) => {
    try { await api(`/quotes/${q.id}/request-send`, { method: "POST" }); toast("Verzending ter goedkeuring aangeboden"); reload(); }
    catch (e: any) { toast(e.message); }
  };
  const qdocs = (q: any) => (docs || []).filter((x) => x.entity === "quote" && x.entity_id === q.id);

  return (
    <>
      <PageHead title="Offertes" sub="Aanvragen, calculaties, Word/PDF-offertes met logo en opvolging">
        <button className="btn primary" onClick={() => setNreq({ sender_name: "", sender_email: "", company: "", city: "", raw_text: "", building_type: "kantoor", surface_m2: "", visits_per_week: "", extras: [] })}>+ Offerteaanvraag</button>
      </PageHead>
      {vat && <div className={`alert ${vat.status === "ok" ? "ok" : "warn"} small`}>
        <b>Btw-controle:</b> {vat.bericht}
        {vat.status !== "ok" && <button className="btn sm" style={{ marginLeft: 8 }} onClick={async () => { await api("/settings/btw", { method: "PUT", json: { laatst_gecontroleerd: new Date().toISOString().slice(0, 10) } }); reloadVat(); toast("Btw-tarief als gecontroleerd gemarkeerd"); }}>Ik heb het gecontroleerd</button>}
      </div>}
      <Tabs tabs={[["offertes", `Offertes (${quotes?.length ?? 0})`], ["aanvragen", `Aanvragen (${reqs?.length ?? 0})`], ["workflows", "Samenwerking agenten"], ["calculator", "Calculator"]]} value={tab} onChange={setTab} />

      {tab === "offertes" && (!quotes ? <Loading /> : quotes.length === 0 ? <Empty>Nog geen offertes. Voer een aanvraag in of stuur een e-mail naar Klantenservice.</Empty> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Nummer</th><th>Omschrijving</th><th>Uren/wk</th><th>Per maand incl.</th><th>Geldig tot</th><th>Status</th><th>Documenten</th><th></th></tr></thead>
          <tbody>{quotes.map((q) => (
            <tr key={q.id}><td className="clickable" onClick={() => setSel(q)}><b>{q.number}</b></td><td>{q.title}</td><td>{num(q.hours_per_week)}</td><td>{eur(q.total_month)}</td><td>{d(q.valid_until)}</td>
              <td><Badge s={q.status} />{q.follow_up_date && <div className="small muted">opvolgen {d(q.follow_up_date)}</div>}</td>
              <td className="row">{qdocs(q).map((x) => <button key={x.id} className="btn sm" onClick={() => download(`/documents/${x.id}/download`, x.name)}>{x.name.endsWith(".pdf") ? "PDF" : "Word"}</button>)}</td>
              <td className="row" style={{ flexWrap: "nowrap" }}>
                {q.status === "concept" && <button className="btn sm primary" onClick={() => reqSend(q)}>Verzenden aanvragen</button>}
                {q.status === "geaccepteerd" && <button className="btn sm" onClick={() => openAccept(q)}>{q.customer_id ? "Factuur maken" : "Klant + factuur maken"}</button>}
                {q.status === "wacht_op_goedkeuring" && <a className="btn sm" href="/goedkeuringen">Naar goedkeuring</a>}
                {q.status === "verzonden" && <><button className="btn sm primary" onClick={() => openAccept(q)}>Geaccepteerd → klant + factuur</button><button className="btn sm" onClick={() => setStatus(q, "afgewezen")}>Afgewezen</button></>}
              </td></tr>))}</tbody></table></div>
      ))}

      {tab === "aanvragen" && (!reqs ? <Loading /> : reqs.length === 0 ? <Empty>Geen aanvragen</Empty> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Datum</th><th>Aanvrager</th><th>Type</th><th>m²</th><th>x/wk</th><th>Bron</th><th>Status</th><th></th></tr></thead>
          <tbody>{reqs.map((r) => (
            <tr key={r.id}><td>{d(r.created_at)}</td><td>{r.sender_name || r.company}<div className="small muted">{r.sender_email}</div></td><td>{r.building_type}</td><td>{r.surface_m2 ?? "?"}</td><td>{r.visits_per_week ?? "?"}</td><td>{r.source}</td>
              <td><Badge s={r.status} />{r.security_flags?.length > 0 && <Badge s="waarschuwing">⚠️ verdachte instructies genegeerd</Badge>}</td>
              <td>{r.status !== "offerte_gemaakt" && <button className="btn sm" onClick={() => setFix({ ...r, surface_m2: r.surface_m2 || "", visits_per_week: r.visits_per_week || "" })}>Gegevens aanvullen</button>}</td></tr>))}</tbody></table></div>
      ))}

      {tab === "workflows" && (!wfs ? <Loading /> : wfs.length === 0 ? <Empty>Nog geen workflows</Empty> : wfs.map((w) => <Workflow key={w.id} wf={w} />))}

      {tab === "calculator" && (
        <div className="grid g2">
          <div className="card">
            <h3>Calculatie met eigen tarieven</h3>
            <div className="form-grid">
              <Field label="Oppervlakte m²"><input type="number" value={calc.surface_m2} onChange={(e) => setCalc({ ...calc, surface_m2: e.target.value })} /></Field>
              <Field label="Gebouwtype"><select value={calc.building_type} onChange={(e) => setCalc({ ...calc, building_type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
              <Field label="Bezoeken per week"><input type="number" min={1} max={7} value={calc.visits_per_week} onChange={(e) => setCalc({ ...calc, visits_per_week: e.target.value })} /></Field>
              <Field label="Glas m² (optioneel)"><input type="number" value={calc.glass_m2} onChange={(e) => setCalc({ ...calc, glass_m2: e.target.value })} /></Field>
            </div>
            <div className="row" style={{ margin: "8px 0" }}>{EXTRAS.map(([k, l]) => <label key={k} className="row small" style={{ gap: 4 }}><input type="checkbox" checked={calc.extras.includes(k)} onChange={(e) => setCalc({ ...calc, extras: e.target.checked ? [...calc.extras, k] : calc.extras.filter((x: string) => x !== k) })} />{l}</label>)}
              <label className="row small" style={{ gap: 4 }}><input type="checkbox" checked={calc.weekend} onChange={(e) => setCalc({ ...calc, weekend: e.target.checked })} />Weekend</label></div>
            <button className="btn primary" onClick={runCalc}>Berekenen</button>
            <p className="small muted">Tarieven en normen zijn aan te passen in Instellingen → Tarieven.</p>
          </div>
          <div className="card">{!res ? <Empty>Vul de gegevens in en klik Berekenen.</Empty> : <Calc c={res} />}</div>
        </div>
      )}

      {acc && (
        <Modal title={`Offerte ${acc.q.number} geaccepteerd`} onClose={() => setAcc(null)}>
          {!acc.result ? <>
            <p className="small muted">De offerte krijgt status <b>geaccepteerd</b>. Optioneel maakt het systeem direct de klant en de locatie aan (contracturen {num(acc.q.hours_per_week)} u/week à {eur(acc.q.hourly_rate)}) en een <b>conceptfactuur</b> voor de eerste maand. Er wordt niets verstuurd.</p>
            {!acc.hasCustomer && <label className="row"><input type="checkbox" checked={acc.create_customer} onChange={(e) => setAcc({ ...acc, create_customer: e.target.checked })} /> Nieuwe klant + locatie aanmaken</label>}
            {acc.hasCustomer && <p className="small">Deze offerte is al gekoppeld aan een bestaande klant.</p>}
            <label className="row"><input type="checkbox" checked={acc.create_invoice} onChange={(e) => setAcc({ ...acc, create_invoice: e.target.checked })} /> Conceptfactuur eerste maand maken ({eur(acc.q.total_month)} incl. btw)</label>
            <Field label="Startdatum contract"><input type="date" value={acc.start_date} onChange={(e) => setAcc({ ...acc, start_date: e.target.value })} /></Field>
            {!acc.hasCustomer && acc.create_customer && <div className="form-grid">
              {[["name", "Klantnaam"], ["contact_name", "Contactpersoon"], ["email", "E-mail facturen"], ["address", "Adres"], ["postal_code", "Postcode"], ["city", "Plaats"]].map(([k, l]) =>
                <Field key={k} label={l}><input value={acc.customer[k]} onChange={(e) => setAcc({ ...acc, customer: { ...acc.customer, [k]: e.target.value } })} /></Field>)}
            </div>}
            <button className="btn primary" onClick={doAccept}>Bevestigen</button>
          </> : <>
            <ul>
              <li>Offerte {acc.q.number}: <Badge s="geaccepteerd" /></li>
              {acc.result.customer && <li>Klant: <b>{acc.result.customer.name}</b> {acc.result.klant_nieuw ? "(nieuw aangemaakt)" : "(bestaand)"}</li>}
              {acc.result.location && <li>Locatie: {acc.result.location.name}, {num(acc.result.location.contract_hours_per_week)} u/week</li>}
              {acc.result.invoice && <li>Conceptfactuur <b>{acc.result.invoice.number}</b>: {eur(acc.result.invoice.amount_incl)}</li>}
            </ul>
            <div className="row">
              {acc.result.invoice && <a className="btn primary" href="/financieel">Factuur bekijken en versturen</a>}
              {acc.result.location && <a className="btn" href="/klanten">Naar klanten</a>}
            </div>
          </>}
        </Modal>
      )}

      {sel && <Modal title={`Offerte ${sel.number}`} onClose={() => setSel(null)}><Calc c={{ ...sel.calculation, lines: sel.lines }} /></Modal>}

      {nreq && (
        <Modal title="Nieuwe offerteaanvraag" onClose={() => setNreq(null)}>
          <p className="small muted">Na opslaan doorlopen Klantenservice → Offerte → Planner → Projectmanager → Administratie → Directieassistent de aanvraag. Versturen gebeurt pas na uw goedkeuring.</p>
          <div className="form-grid">
            <Field label="Naam aanvrager"><input value={nreq.sender_name} onChange={(e) => setNreq({ ...nreq, sender_name: e.target.value })} /></Field>
            <Field label="E-mail"><input value={nreq.sender_email} onChange={(e) => setNreq({ ...nreq, sender_email: e.target.value })} /></Field>
            <Field label="Bedrijf"><input value={nreq.company} onChange={(e) => setNreq({ ...nreq, company: e.target.value })} /></Field>
            <Field label="Plaats"><input value={nreq.city} onChange={(e) => setNreq({ ...nreq, city: e.target.value })} /></Field>
            <Field label="Gebouwtype"><select value={nreq.building_type} onChange={(e) => setNreq({ ...nreq, building_type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="m² (leeg = uit tekst halen)"><input type="number" value={nreq.surface_m2} onChange={(e) => setNreq({ ...nreq, surface_m2: e.target.value })} /></Field>
            <Field label="Bezoeken/week"><input type="number" value={nreq.visits_per_week} onChange={(e) => setNreq({ ...nreq, visits_per_week: e.target.value })} /></Field>
          </div>
          <Field label="Tekst van de aanvraag"><textarea rows={4} value={nreq.raw_text} onChange={(e) => setNreq({ ...nreq, raw_text: e.target.value })} /></Field>
          <button className="btn primary" onClick={submitReq}>Opslaan en workflow starten</button>
        </Modal>
      )}

      {fix && (
        <Modal title="Gegevens aanvullen" onClose={() => setFix(null)}>
          <div className="form-grid">
            <Field label="m²"><input type="number" value={fix.surface_m2} onChange={(e) => setFix({ ...fix, surface_m2: e.target.value })} /></Field>
            <Field label="Bezoeken/week"><input type="number" value={fix.visits_per_week} onChange={(e) => setFix({ ...fix, visits_per_week: e.target.value })} /></Field>
            <Field label="Gebouwtype"><select value={fix.building_type} onChange={(e) => setFix({ ...fix, building_type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          </div>
          <button className="btn primary" onClick={rerun}>Workflow hervatten</button>
        </Modal>
      )}
    </>
  );
}

function Calc({ c }: { c: any }) {
  return (
    <>
      <div className="small muted">{c.gebouwtype}, {num(c.oppervlakte_m2, 0)} m², norm {c.norm_m2_per_uur} m²/u, {c.bezoeken_per_week}x/wk, {num(c.uren_per_bezoek, 2)} u/bezoek → {num(c.uren_per_week, 2)} u/wk</div>
      <table style={{ marginTop: 8 }}><thead><tr><th>Omschrijving</th><th>Aantal</th><th>Prijs</th><th>Per maand</th></tr></thead>
        <tbody>{(c.lines || []).map((l: any, i: number) => <tr key={i}><td>{l.omschrijving}</td><td>{num(l.aantal, 2)} {l.eenheid}</td><td>{eur(l.prijs)}</td><td>{eur(l.bedrag_maand)}</td></tr>)}
          <tr><td colSpan={3}>Subtotaal excl. btw</td><td><b>{eur(c.subtotaal_maand)}</b></td></tr>
          <tr><td colSpan={3}>Btw {c.btw_pct}%</td><td>{eur(c.btw_maand)}</td></tr>
          <tr><td colSpan={3}><b>Totaal per maand incl. btw</b></td><td><b>{eur(c.totaal_maand)}</b></td></tr>
          <tr><td colSpan={3} className="muted">Omzet per jaar excl. btw</td><td className="muted">{eur(c.omzet_jaar_excl)}</td></tr></tbody></table>
    </>
  );
}
