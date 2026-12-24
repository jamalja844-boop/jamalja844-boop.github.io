"use client";
import { useState } from "react";
import { Badge, Empty, Field, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { api, d, DAGEN, download, eur, num, useApi } from "@/lib/api";

const EMPTY_CUSTOMER = { name: "", type: "zakelijk", contact_name: "", email: "", phone: "", address: "", postal_code: "", city: "", language: "nl", agreements: "", notes: "", status: "actief", vat_number: "", kvk: "", vat_reverse: false };
const EMPTY_LOC = { name: "", address: "", postal_code: "", city: "", building_type: "kantoor", surface_m2: 0, visit_days: [0, 1, 2, 3, 4], preferred_start: "18:00", contract_hours_per_week: 0, hourly_rate: 34.5, contract_start: "", contract_end: "", access_notes: "" };
const TYPES = ["kantoor", "school", "zorg", "woning", "horeca", "bouw", "overig"];

export default function Klanten() {
  const [q, setQ] = useState("");
  const { data: list, error, reload } = useApi<any[]>(`/customers${q ? `?q=${encodeURIComponent(q)}` : ""}`);
  const { data: contracts } = useApi<any[]>("/projects/contracts");
  const [selId, setSelId] = useState<number | null>(null);
  const { data: sel, reload: reloadSel } = useApi<any>(selId ? `/customers/${selId}` : null);
  const [edit, setEdit] = useState<any>(null);
  const [loc, setLoc] = useState<any>(null);
  const [cc, setCc] = useState<any>(null);
  const [wp, setWp] = useState<any>(null);
  const [tab, setTab] = useState("klanten");
  const toast = useToast();

  const saveCustomer = async () => {
    try {
      const body = { ...edit };
      delete body.id;
      if (edit.id) await api(`/customers/${edit.id}`, { method: "PUT", json: pick(body, EMPTY_CUSTOMER) });
      else { const c = await api("/customers", { method: "POST", json: pick(body, EMPTY_CUSTOMER) }); setSelId(c.id); }
      setEdit(null); reload(); reloadSel(); toast("Klant opgeslagen");
    } catch (e: any) { toast(e.message); }
  };
  const saveLoc = async () => {
    try {
      const body = { ...loc, customer_id: selId, contract_start: loc.contract_start || null, contract_end: loc.contract_end || null,
        surface_m2: Number(loc.surface_m2), contract_hours_per_week: Number(loc.contract_hours_per_week), hourly_rate: Number(loc.hourly_rate) };
      const r = await api("/locations", { method: "POST", json: body });
      toast(r.lat ? "Locatie opgeslagen en op de kaart gezet (PDOK)" : "Locatie opgeslagen. Adres kon niet automatisch op de kaart worden gezet.");
      setLoc(null); reloadSel(); reload();
    } catch (e: any) { toast(e.message); }
  };
  const requestChange = async () => {
    const changes: any = {};
    for (const k of ["contract_hours_per_week", "hourly_rate", "contract_end"]) if (cc[k] !== "" && cc[k] != null && String(cc[k]) !== String(cc.orig[k] ?? "")) changes[k] = k === "contract_end" ? cc[k] : Number(cc[k]);
    if (!Object.keys(changes).length) return toast("Geen wijziging opgegeven");
    await api(`/locations/${cc.id}/contract-change`, { method: "POST", json: { changes, reason: cc.reason } });
    toast("Contractwijziging ter goedkeuring aangeboden"); setCc(null);
  };

  return (
    <>
      <PageHead title="Klantenbeheer" sub="Klanten, locaties, contractafspraken en werkprogramma's">
        <input placeholder="Zoek klant of plaats…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
        <button className="btn" title="CSV met klantlocaties voor CLEAN RITTENREGISTRATIE PRO (Locaties > Importeren)"
          onClick={() => download("/customers/locations-export.csv", "klantlocaties.csv").catch((e) => toast(String(e?.message || e)))}>Locaties exporteren (CSV)</button>
        <button className="btn primary" onClick={() => setEdit({ ...EMPTY_CUSTOMER })}>+ Nieuwe klant</button>
      </PageHead>
      <Tabs tabs={[["klanten", "Klanten"], ["contracten", "Contractcontrole (Projectmanager)"]]} value={tab} onChange={setTab} />

      {tab === "contracten" && (!contracts ? <Loading /> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Locatie</th><th>Klant</th><th>Contracturen/wk</th><th>Gepland</th><th>Verschil</th><th>Status</th><th>Contracteinde</th></tr></thead>
          <tbody>{contracts.map((c) => (
            <tr key={c.location_id}><td>{c.location}</td><td>{c.customer}</td><td>{num(c.contracturen)}</td><td>{num(c.gepland)}</td>
              <td>{num(c.verschil)}</td><td><Badge s={c.status === "ok" ? "ok" : "waarschuwing"}>{c.status}</Badge></td>
              <td>{d(c.contract_einde)} {c.contract_loopt_af && <Badge s="waarschuwing">loopt af</Badge>}</td></tr>))}
          </tbody></table></div>
      ))}

      {tab === "klanten" && (
        <div className="grid g2" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr)" }}>
          <div className="card table-wrap">
            {!list ? <Loading error={error} /> : list.length === 0 ? <Empty>Geen klanten gevonden</Empty> : (
              <table><thead><tr><th>Klant</th><th>Plaats</th><th>Loc.</th><th>Uren/wk</th><th>Omzet/mnd</th></tr></thead>
                <tbody>{list.map((c) => (
                  <tr key={c.id} className={`clickable ${selId === c.id ? "sel" : ""}`} onClick={() => setSelId(c.id)}>
                    <td><b>{c.name}</b>{c.status !== "actief" && <> <Badge s={c.status} /></>}<div className="small muted">{c.type}</div></td>
                    <td>{c.city}</td><td>{c.locaties}</td><td>{num(c.uren_per_week)}</td><td>{eur(c.omzet_maand)}</td>
                  </tr>))}
                </tbody></table>
            )}
          </div>
          <div>
            {!selId ? <div className="card"><Empty>Kies een klant om details te zien.</Empty></div> : !sel ? <Loading /> : (
              <div className="card">
                <div className="row"><h2 style={{ margin: 0 }}>{sel.name}</h2><Badge s={sel.status} />
                  <button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setEdit({ ...sel })}>Bewerken</button></div>
                <div className="small muted" style={{ margin: "6px 0 12px" }}>{sel.address}, {sel.postal_code} {sel.city} · {sel.contact_name} · {sel.email} · {sel.phone} · taal: {sel.language}</div>
                {sel.agreements && <div className="alert"><b>Afspraken:</b> {sel.agreements}</div>}
                <div className="row"><h3 style={{ margin: 0 }}>Locaties</h3><button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setLoc({ ...EMPTY_LOC, address: sel.address, city: sel.city, postal_code: sel.postal_code })}>+ Locatie</button></div>
                <div className="table-wrap"><table><thead><tr><th>Locatie</th><th>Type</th><th>m²</th><th>Dagen</th><th>Uren/wk</th><th>Tarief</th><th>Contract</th><th></th></tr></thead>
                  <tbody>{sel.locations.map((l: any) => (
                    <tr key={l.id}><td><b>{l.name}</b><div className="small muted">{l.address}, {l.city}{l.lat == null && " · ⚠️ niet op kaart"}</div></td>
                      <td>{l.building_type}</td><td>{num(l.surface_m2, 0)}</td><td className="small">{(l.visit_days || []).map((x: number) => DAGEN[x]).join(" ")} {l.preferred_start?.slice(0, 5)}</td>
                      <td>{num(l.contract_hours_per_week)}</td><td>{eur(l.hourly_rate)}</td><td className="small">{d(l.contract_start)} – {d(l.contract_end)}</td>
                      <td><div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <button className="btn sm" onClick={async () => setWp(await api(`/locations/${l.id}/work-program`))}>Werkprogramma</button>
                        <button className="btn sm" onClick={() => setCc({ id: l.id, name: l.name, orig: l, contract_hours_per_week: l.contract_hours_per_week, hourly_rate: l.hourly_rate, contract_end: l.contract_end || "", reason: "" })}>Contract wijzigen</button>
                      </div></td></tr>))}
                  </tbody></table></div>
                <div className="grid g2" style={{ marginTop: 14 }}>
                  <div><h3>Facturen</h3>{sel.invoices.length === 0 ? <p className="muted small">Geen facturen</p> :
                    <table><tbody>{sel.invoices.slice(0, 6).map((i: any) => <tr key={i.id}><td>{i.number}</td><td>{i.period}</td><td>{eur(i.amount_incl)}</td><td><Badge s={i.status} /></td></tr>)}</tbody></table>}</div>
                  <div><h3>Meldingen & offertes</h3>{sel.tickets.length + sel.quotes.length === 0 ? <p className="muted small">Geen</p> : <>
                    {sel.tickets.map((t: any) => <div key={t.id} className="small">📨 {t.subject} <Badge s={t.category} /></div>)}
                    {sel.quotes.map((t: any) => <div key={t.id} className="small">📄 {t.number} {eur(t.total_month)}/mnd <Badge s={t.status} /></div>)}</>}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {edit && (
        <Modal title={edit.id ? "Klant bewerken" : "Nieuwe klant"} onClose={() => setEdit(null)}>
          <div className="form-grid">
            <Field label="Naam *"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Type"><select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}><option>zakelijk</option><option>particulier</option><option>overheid</option></select></Field>
            <Field label="Contactpersoon"><input value={edit.contact_name || ""} onChange={(e) => setEdit({ ...edit, contact_name: e.target.value })} /></Field>
            <Field label="E-mail"><input type="email" value={edit.email || ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Telefoon"><input value={edit.phone || ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label="Adres"><input value={edit.address || ""} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>
            <Field label="Postcode"><input value={edit.postal_code || ""} onChange={(e) => setEdit({ ...edit, postal_code: e.target.value })} /></Field>
            <Field label="Plaats"><input value={edit.city || ""} onChange={(e) => setEdit({ ...edit, city: e.target.value })} /></Field>
            <Field label="Taal"><select value={edit.language} onChange={(e) => setEdit({ ...edit, language: e.target.value })}><option value="nl">Nederlands</option><option value="en">Engels</option><option value="de">Duits</option></select></Field>
            <Field label="Status"><select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}><option>actief</option><option>prospect</option><option>inactief</option></select></Field>
            <Field label="KvK-nummer"><input value={edit.kvk || ""} onChange={(e) => setEdit({ ...edit, kvk: e.target.value })} /></Field>
            <Field label="Btw-nummer"><input value={edit.vat_number || ""} onChange={(e) => setEdit({ ...edit, vat_number: e.target.value })} /></Field>
          </div>
          <label className="row small" style={{ marginBottom: 10 }}><input type="checkbox" checked={!!edit.vat_reverse} onChange={(e) => setEdit({ ...edit, vat_reverse: e.target.checked })} /> Btw verleggen naar deze klant (onderaanneming; btw-nummer verplicht)</label>
          <Field label="Afspraken (worden door Klantenservice en Planner gebruikt)"><textarea rows={3} value={edit.agreements || ""} onChange={(e) => setEdit({ ...edit, agreements: e.target.value })} /></Field>
          <Field label="Notities"><textarea rows={2} value={edit.notes || ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          <button className="btn primary" disabled={!edit.name} onClick={saveCustomer}>Opslaan</button>
        </Modal>
      )}

      {loc && (
        <Modal title="Nieuwe locatie" onClose={() => setLoc(null)}>
          <div className="form-grid">
            <Field label="Naam *"><input value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} /></Field>
            <Field label="Adres"><input value={loc.address || ""} onChange={(e) => setLoc({ ...loc, address: e.target.value })} /></Field>
            <Field label="Postcode"><input value={loc.postal_code || ""} onChange={(e) => setLoc({ ...loc, postal_code: e.target.value })} /></Field>
            <Field label="Plaats"><input value={loc.city || ""} onChange={(e) => setLoc({ ...loc, city: e.target.value })} /></Field>
            <Field label="Gebouwtype"><select value={loc.building_type} onChange={(e) => setLoc({ ...loc, building_type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Oppervlakte m²"><input type="number" value={loc.surface_m2} onChange={(e) => setLoc({ ...loc, surface_m2: e.target.value })} /></Field>
            <Field label="Starttijd"><input type="time" value={loc.preferred_start} onChange={(e) => setLoc({ ...loc, preferred_start: e.target.value })} /></Field>
            <Field label="Contracturen per week"><input type="number" step="0.25" value={loc.contract_hours_per_week} onChange={(e) => setLoc({ ...loc, contract_hours_per_week: e.target.value })} /></Field>
            <Field label="Uurtarief (€ excl.)"><input type="number" step="0.01" value={loc.hourly_rate} onChange={(e) => setLoc({ ...loc, hourly_rate: e.target.value })} /></Field>
            <Field label="Contract start"><input type="date" value={loc.contract_start} onChange={(e) => setLoc({ ...loc, contract_start: e.target.value })} /></Field>
            <Field label="Contract einde"><input type="date" value={loc.contract_end} onChange={(e) => setLoc({ ...loc, contract_end: e.target.value })} /></Field>
          </div>
          <Field label="Bezoekdagen">
            <div className="row">{DAGEN.map((dn, i) => (
              <label key={i} className="row small" style={{ gap: 4 }}><input type="checkbox" checked={loc.visit_days.includes(i)}
                onChange={(e) => setLoc({ ...loc, visit_days: e.target.checked ? [...loc.visit_days, i].sort() : loc.visit_days.filter((x: number) => x !== i) })} />{dn}</label>))}</div>
          </Field>
          <Field label="Toegangsinstructies"><textarea rows={2} value={loc.access_notes} onChange={(e) => setLoc({ ...loc, access_notes: e.target.value })} /></Field>
          <p className="small muted">Het adres wordt via de PDOK Locatieserver (overheid) omgezet naar een kaartpositie; daarvoor is internet nodig.</p>
          <button className="btn primary" disabled={!loc.name} onClick={saveLoc}>Opslaan</button>
        </Modal>
      )}

      {cc && (
        <Modal title={`Contract wijzigen: ${cc.name}`} onClose={() => setCc(null)}>
          <div className="alert warn small">Contractwijzigingen worden pas doorgevoerd na uw goedkeuring in het Goedkeuringscentrum.</div>
          <div className="form-grid">
            <Field label="Contracturen per week"><input type="number" step="0.25" value={cc.contract_hours_per_week} onChange={(e) => setCc({ ...cc, contract_hours_per_week: e.target.value })} /></Field>
            <Field label="Uurtarief"><input type="number" step="0.01" value={cc.hourly_rate} onChange={(e) => setCc({ ...cc, hourly_rate: e.target.value })} /></Field>
            <Field label="Contract einde"><input type="date" value={cc.contract_end} onChange={(e) => setCc({ ...cc, contract_end: e.target.value })} /></Field>
          </div>
          <Field label="Reden"><input value={cc.reason} onChange={(e) => setCc({ ...cc, reason: e.target.value })} /></Field>
          <button className="btn primary" onClick={requestChange}>Ter goedkeuring aanbieden</button>
        </Modal>
      )}

      {wp && (
        <Modal title={`Werkprogramma ${wp.location}`} onClose={() => setWp(null)}>
          <table><thead><tr><th>Ruimte</th><th>Taak</th><th>Frequentie</th></tr></thead>
            <tbody>{(wp.programma || []).map((r: any, i: number) => <tr key={i}><td>{r.ruimte}</td><td>{r.taak}</td><td>{r.frequentie}</td></tr>)}</tbody></table>
        </Modal>
      )}
    </>
  );
}

function pick(obj: any, shape: any) {
  const o: any = {};
  for (const k of Object.keys(shape)) o[k] = obj[k] ?? shape[k];
  return o;
}
