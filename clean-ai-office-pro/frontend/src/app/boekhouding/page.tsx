"use client";
import { useEffect, useState } from "react";
import { Badge, Empty, Field, Kpi, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { Exports, MonthChart, OpenItems, Period, PeriodPicker, presets, ProfitLoss, VatReport } from "@/components/Finance";
import { api, d, download, eur, iso, useApi } from "@/lib/api";

const TABS: [string, string][] = [["overzicht", "Overzicht"], ["inkoop", "Inkoopfacturen"], ["bank", "Bank"], ["debiteuren", "Debiteuren"], ["crediteuren", "Crediteuren"], ["btw", "Btw"], ["resultaat", "Winst en verlies"], ["leveranciers", "Leveranciers"], ["rapporten", "Rapporten"], ["uren", "Uren overnemen"]];
const BASE = "/bookkeeping";
type P = { period: Period; toast: (m: string) => void };

export default function Boekhouding() {
  const [tab, setTabState] = useState("overzicht");
  const [period, setPeriod] = useState<Period>(presets()[0][1]);
  const toast = useToast();
  useEffect(() => { const h = window.location.hash.slice(1); if (TABS.some(([k]) => k === h)) setTabState(h); }, []);
  const setTab = (t: string) => { setTabState(t); window.history.replaceState(null, "", `#${t}`); };
  return (
    <>
      <PageHead title="Boekhouding" sub="Inkoop, bank, btw en resultaat. Verkoopfacturen maakt en verstuurt u bij Financieel overzicht.">
        <a className="btn" href="/financieel">Verkoopfacturen</a>
      </PageHead>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {["btw", "resultaat", "rapporten", "uren"].includes(tab) && <PeriodPicker value={period} onChange={setPeriod} />}
      {tab === "overzicht" && <Overzicht go={setTab} />}
      {tab === "inkoop" && <Inkoop toast={toast} />}
      {tab === "bank" && <Bank toast={toast} />}
      {(tab === "debiteuren" || tab === "crediteuren") && <Posten key={tab} kind={tab} toast={toast} />}
      {tab === "btw" && <Rapport path="vat" name="btw" period={period} toast={toast} />}
      {tab === "resultaat" && <Rapport path="profit-loss" name="winst-verlies" period={period} toast={toast} />}
      {tab === "leveranciers" && <Leveranciers toast={toast} />}
      {tab === "rapporten" && <Rapporten period={period} toast={toast} />}
      {tab === "uren" && <Uren period={period} toast={toast} />}
    </>
  );
}

function Overzicht({ go }: { go: (t: string) => void }) {
  const { data: s, error } = useApi<any>(`${BASE}/summary`);
  if (!s) return <Loading error={error} />;
  return (
    <>
      <div className="kpis">
        <Kpi v={eur(s.omzet)} l={`Omzet ${s.jaar} (excl. btw)`} /><Kpi v={eur(s.kosten)} l={`Kosten ${s.jaar}`} /><Kpi v={eur(s.winst)} l={`Resultaat ${s.jaar}`} />
        <Kpi v={eur(Math.abs(s.btw_kwartaal))} l={`Btw kwartaal ${s.kwartaal}, ${s.btw_kwartaal >= 0 ? "te betalen" : "terug te vragen"}`} />
      </div>
      <div className="grid g2">
        <div className="card"><h3>Omzet en kosten per maand</h3><MonthChart rows={s.maanden} /></div>
        <div className="card"><h3>Dit vraagt aandacht</h3>
          <table><tbody>
            <tr><td><button className="link" onClick={() => go("debiteuren")}>Nog te ontvangen van klanten</button>{s.debiteuren_vervallen > 0 && <div className="small muted">waarvan {eur(s.debiteuren_vervallen)} te laat</div>}</td><td className="r"><b>{eur(s.debiteuren_open)}</b></td></tr>
            <tr><td><button className="link" onClick={() => go("crediteuren")}>Nog te betalen aan leveranciers</button>{s.crediteuren_vervallen > 0 && <div className="small muted">waarvan {eur(s.crediteuren_vervallen)} te laat</div>}</td><td className="r"><b>{eur(s.crediteuren_open)}</b></td></tr>
            <tr><td><button className="link" onClick={() => go("bank")}>Banktransacties om te verwerken</button></td><td className="r"><b>{s.bank_te_verwerken}</b></td></tr>
            <tr><td><a href="/financieel">Betalingsherinneringen voorstellen</a><div className="small muted">Versturen gaat altijd via uw goedkeuring</div></td><td /></tr>
          </tbody></table>
        </div>
      </div>
    </>
  );
}

function Rapport({ path, name, period, toast }: P & { path: string; name: string }) {
  const { data, error } = useApi<any>(`${BASE}/${path}?start=${period.start}&end=${period.end}`);
  if (!data) return <Loading error={error} />;
  const actions = <Exports base={BASE} name={name} period={period} toast={toast} />;
  return path === "vat" ? <VatReport v={data} actions={actions} /> : <ProfitLoss p={data} actions={actions} />;
}

function Posten({ kind, toast }: { kind: string; toast: (m: string) => void }) {
  const { data, error } = useApi<any>(`${BASE}/open-items/${kind}`);
  if (!data) return <Loading error={error} />;
  return <OpenItems o={data} actions={<>{kind === "debiteuren" && <a className="btn sm" href="/financieel">Herinneringen</a>}<Exports base={BASE} name={kind} period={presets()[0][1]} toast={toast} /></>} />;
}

function Rapporten({ period, toast }: P) {
  const { data: o, error } = useApi<any>(`${BASE}/options`);
  if (!o) return <Loading error={error} />;
  return (
    <div className="card table-wrap"><table><tbody>
      {Object.entries(o.rapporten as Record<string, string>).map(([k, l]) => <tr key={k}><td><b>{l}</b>{["debiteuren", "crediteuren"].includes(k) && <div className="small muted">Stand van vandaag</div>}</td><td className="r"><Exports base={BASE} name={k} period={period} toast={toast} /></td></tr>)}
    </tbody></table></div>
  );
}

// ------------------------------------------------------------------ leveranciers
const EMPTY_SUP = { name: "", contact_name: "", email: "", phone: "", address: "", postal_code: "", city: "", country: "NL", vat_number: "", kvk: "", iban: "", payment_days: 30, active: true };

function SupplierModal({ sup, onClose, onSaved, toast }: { sup: any; onClose: () => void; onSaved: (s: any) => void; toast: (m: string) => void }) {
  const [f, setF] = useState<any>({ ...EMPTY_SUP, ...sup });
  const inp = (k: string, l: string, type = "text") => <Field label={l}><input type={type} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  const save = async () => {
    const body = Object.fromEntries(Object.keys(EMPTY_SUP).map((k) => [k, f[k] === "" ? null : f[k]]));
    try { onSaved(await api(`${BASE}/suppliers${sup.id ? `/${sup.id}` : ""}`, { method: sup.id ? "PUT" : "POST", json: { ...body, payment_days: Number(f.payment_days) || 0, country: f.country || "NL" } })); toast("Leverancier opgeslagen"); }
    catch (e: any) { toast(e.message); }
  };
  return (
    <Modal title={sup.id ? "Leverancier bewerken" : "Nieuwe leverancier"} onClose={onClose}>
      <div className="form-grid">
        {inp("name", "Naam *")}{inp("contact_name", "Contactpersoon")}{inp("email", "E-mail", "email")}{inp("phone", "Telefoon")}{inp("address", "Adres")}{inp("postal_code", "Postcode")}{inp("city", "Plaats")}{inp("country", "Landcode (NL, BE, DE)")}
        {inp("vat_number", "Btw-nummer")}{inp("kvk", "KvK-nummer")}{inp("iban", "IBAN")}{inp("payment_days", "Betalingstermijn (dagen)", "number")}
      </div>
      {sup.id && <p className="small muted">Krijgt u een bericht dat het IBAN is gewijzigd? Bel de leverancier eerst op een nummer dat u al kende. Elke wijziging komt in het logboek.</p>}
      <button className="btn primary" disabled={!f.name.trim()} onClick={save}>Opslaan</button>
    </Modal>
  );
}

function Leveranciers({ toast }: { toast: (m: string) => void }) {
  const { data, error, reload } = useApi<any[]>(`${BASE}/suppliers`);
  const [edit, setEdit] = useState<any>(null);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><button className="btn primary" onClick={() => setEdit({})}>+ Nieuwe leverancier</button></div>
      <div className="card table-wrap">{data.length === 0 ? <Empty>Nog geen leveranciers. Voeg de eerste toe om inkoopfacturen te boeken.</Empty> : <table>
        <thead><tr><th>Naam</th><th>Plaats</th><th>IBAN</th><th className="r">Termijn</th><th className="r">Open</th><th /></tr></thead>
        <tbody>{data.map((s) => <tr key={s.id}><td><b>{s.name}</b><div className="small muted">{s.email}</div></td><td>{s.city}</td><td>{s.iban}</td><td className="r">{s.payment_days} dagen</td><td className="r">{eur(s.open)}</td><td className="r"><button className="btn sm" onClick={() => setEdit(s)}>Bewerken</button></td></tr>)}</tbody></table>}</div>
      {edit && <SupplierModal sup={edit} toast={toast} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </>
  );
}

// ------------------------------------------------------------------ inkoop
const FILTERS: [string, string][] = [["alle", "Alle"], ["open", "Open"], ["vervallen", "Vervallen"], ["deels_betaald", "Deels betaald"], ["betaald", "Betaald"]];

function Inkoop({ toast }: { toast: (m: string) => void }) {
  const { data, error, reload } = useApi<any[]>(`${BASE}/purchases`);
  const [filter, setFilter] = useState("alle");
  const [edit, setEdit] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  if (!data) return <Loading error={error} />;
  const rows = data.filter((p) => filter === "alle" || p.status === filter);
  const openRow = (id: number) => api(`${BASE}/purchases/${id}`).then(setView).catch((e) => toast(e.message));
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <button className="btn primary" onClick={() => setEdit({})}>+ Inkoopfactuur boeken</button>
        {FILTERS.map(([k, l]) => <button key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} ({k === "alle" ? data.length : data.filter((p) => p.status === k).length})</button>)}
      </div>
      <div className="card table-wrap">{rows.length === 0 ? <Empty>{data.length ? "Geen facturen met deze status." : "Nog geen inkoopfacturen. Boek de eerste factuur van een leverancier."}</Empty> : <table>
        <thead><tr><th>Nummer</th><th>Leverancier</th><th>Datum</th><th>Vervalt</th><th className="r">Excl.</th><th className="r">Btw</th><th className="r">Incl.</th><th>Status</th></tr></thead>
        <tbody>{rows.map((p) => <tr key={p.id}><td><button className="link" onClick={() => openRow(p.id)}><b>{p.number}</b></button><div className="small muted">{p.invoice_number}{p.heeft_bestand ? " · bestand" : ""}</div></td><td>{p.supplier}</td><td>{d(p.invoice_date)}</td><td>{d(p.due_date)}</td><td className="r">{eur(p.amount_excl)}</td><td className="r">{eur(p.vat_amount)}</td><td className="r"><b>{eur(p.amount_incl)}</b></td><td><Badge s={p.status} /></td></tr>)}</tbody></table>}</div>
      {edit && <PurchaseModal p={edit} toast={toast} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
      {view && <PurchaseView p={view} toast={toast} onClose={() => setView(null)} onChange={() => { reload(); openRow(view.id); }} onGone={() => { setView(null); reload(); }} onEdit={() => { setEdit(view); setView(null); }} />}
    </>
  );
}

const line = (categorie = "") => ({ omschrijving: "", categorie, bedrag: "", btw_pct: 21, btw: "" as string | number });

function PurchaseModal({ p, onClose, onSaved, toast }: { p: any; onClose: () => void; onSaved: () => void; toast: (m: string) => void }) {
  const { data: sups, reload } = useApi<any[]>(`${BASE}/suppliers`);
  const { data: o } = useApi<any>(`${BASE}/options`);
  const [f, setF] = useState<any>({ supplier_id: p.supplier_id || "", invoice_number: p.invoice_number || "", invoice_date: p.invoice_date || iso(new Date()), due_date: p.due_date || "", vat_type: p.vat_type || "normaal", vat_deductible: p.vat_deductible ?? true, notes: p.notes || "" });
  const [lines, setLines] = useState<any[]>(p.lines?.map((l: any) => ({ ...l, btw: p.vat_type === "normaal" ? l.btw : "" })) || [line()]);
  const [file, setFile] = useState<File | null>(null);
  const [sup, setSup] = useState(false);
  const [busy, setBusy] = useState(false);
  const normal = f.vat_type === "normaal";
  const calc = (l: any) => Math.round(Number(l.bedrag || 0) * Number(l.btw_pct)) / 100;
  const vat = (l: any) => (normal ? (l.btw === "" ? calc(l) : Number(l.btw)) : 0);
  const excl = lines.reduce((s, l) => s + Number(l.bedrag || 0), 0), tax = lines.reduce((s, l) => s + vat(l), 0);
  const set = (i: number, x: any) => setLines(lines.map((l, j) => (j === i ? { ...l, ...x } : l)));
  const pickSup = (id: string) => {
    const s = sups?.find((x) => String(x.id) === id);
    setF({ ...f, supplier_id: id });
    if (s?.default_category) setLines(lines.map((l) => (l.categorie ? l : { ...l, categorie: s.default_category })));
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await api(`${BASE}/purchases${p.id ? `/${p.id}` : ""}`, { method: p.id ? "PUT" : "POST", json: {
        ...f, supplier_id: Number(f.supplier_id), due_date: f.due_date || null,
        lines: lines.filter((l) => l.bedrag !== "").map((l) => ({ omschrijving: l.omschrijving, categorie: l.categorie, bedrag: Number(l.bedrag), btw_pct: Number(l.btw_pct), btw: normal && l.btw !== "" ? Number(l.btw) : null })) } });
      if (file) {
        const fd = new FormData(); fd.append("file", file);
        // De factuur staat al geboekt: een geweigerd bestand mag die boeking niet verbergen
        await api(`${BASE}/purchases/${r.id}/file`, { method: "POST", body: fd }).then(() => toast(`${r.number} geboekt`)).catch((e) => toast(`${r.number} geboekt, maar het bestand niet: ${e.message}`));
      } else toast(`${r.number} ${p.id ? "gewijzigd" : "geboekt"}`);
      onSaved();
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal wide title={p.id ? `${p.number} bewerken` : "Inkoopfactuur boeken"} onClose={onClose}>
      <div className="form-grid">
        <Field label="Leverancier *"><select value={f.supplier_id} onChange={(e) => pickSup(e.target.value)}><option value="">Kies…</option>{(sups || []).filter((s) => s.active || s.id === p.supplier_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <button className="link small" style={{ marginTop: 4 }} onClick={() => setSup(true)}>+ Nieuwe leverancier</button></Field>
        <Field label="Factuurnummer leverancier *"><input value={f.invoice_number} onChange={(e) => setF({ ...f, invoice_number: e.target.value })} /></Field>
        <Field label="Factuurdatum *"><input type="date" value={f.invoice_date} onChange={(e) => setF({ ...f, invoice_date: e.target.value })} /></Field>
        <Field label="Vervaldatum (leeg = termijn)"><input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field>
        <Field label="Btw"><select value={f.vat_type} onChange={(e) => setF({ ...f, vat_type: e.target.value })}>{Object.entries((o?.btw_soorten || {}) as Record<string, string>).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </div>
      <h3 style={{ marginTop: 8 }}>Regels</h3>
      <div className="plines">{lines.map((l, i) => (
        <div key={i} className="pline">
          <input aria-label="Omschrijving" placeholder="Omschrijving" value={l.omschrijving} onChange={(e) => set(i, { omschrijving: e.target.value })} />
          <select aria-label="Categorie" value={l.categorie} onChange={(e) => set(i, { categorie: e.target.value })}><option value="">Categorie…</option>{(o?.categorieen || []).filter((c: any) => c.soort === "kosten" || c.code === l.categorie).map((c: any) => <option key={c.code} value={c.code}>{c.naam}</option>)}</select>
          <input aria-label="Bedrag excl. btw" type="number" step="0.01" placeholder="Excl. btw" value={l.bedrag} onChange={(e) => set(i, { bedrag: e.target.value, btw: "" })} />
          <select aria-label="Btw-tarief" value={l.btw_pct} onChange={(e) => set(i, { btw_pct: Number(e.target.value), btw: "" })}><option value={21}>21%</option><option value={9}>9%</option><option value={0}>0%</option></select>
          <input aria-label="Btw-bedrag" type="number" step="0.01" disabled={!normal} placeholder={normal ? calc(l).toFixed(2) : "verlegd"} value={normal ? l.btw : ""} onChange={(e) => set(i, { btw: e.target.value })} />
          <button className="btn ghost sm" aria-label="Regel verwijderen" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [line()])}>✕</button>
        </div>))}</div>
      <button className="btn sm" onClick={() => setLines([...lines, line(lines.at(-1)?.categorie)])}>+ Regel</button>
      <label className="row small" style={{ margin: "12px 0" }}><input type="checkbox" checked={f.vat_deductible} onChange={(e) => setF({ ...f, vat_deductible: e.target.checked })} /> Btw is aftrekbaar (uit bij bijvoorbeeld horeca-uitgaven)</label>
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="row"><span>Excl. btw</span><b style={{ marginLeft: "auto" }}>{eur(excl)}</b></div><div className="row"><span>Btw</span><b style={{ marginLeft: "auto" }}>{eur(tax)}</b></div><div className="row"><span>Totaal op de factuur</span><b style={{ marginLeft: "auto" }}>{eur(excl + tax)}</b></div>
      </div>
      {!p.heeft_bestand && <Field label="Factuur als pdf, jpg of png"><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>}
      <Field label="Notitie"><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      <button className="btn primary" disabled={busy || !f.supplier_id || !f.invoice_number.trim() || !f.invoice_date || !lines.some((l) => Number(l.bedrag) && l.categorie)} onClick={save}>{busy ? "Bezig…" : p.id ? "Opslaan" : "Boeken"}</button>
      {sup && <SupplierModal sup={{}} toast={toast} onClose={() => setSup(false)} onSaved={async (s) => { setSup(false); await reload(); setF({ ...f, supplier_id: String(s.id) }); }} />}
    </Modal>
  );
}

function PurchaseView({ p, onClose, onChange, onGone, onEdit, toast }: { p: any; onClose: () => void; onChange: () => void; onGone: () => void; onEdit: () => void; toast: (m: string) => void }) {
  const { data: o } = useApi<any>(`${BASE}/options`);
  const open = Math.round((p.amount_incl - p.paid_amount) * 100) / 100;
  const [pay, setPay] = useState({ amount: String(open), date: iso(new Date()), reference: "" });
  const act = async (fn: () => Promise<any>, msg: string, then = onChange) => { try { await fn(); toast(msg); then(); } catch (e: any) { toast(e.message); } };
  const upload = (f: File) => { const fd = new FormData(); fd.append("file", f); act(() => api(`${BASE}/purchases/${p.id}/file`, { method: "POST", body: fd }), "Bestand toegevoegd"); };
  return (
    <Modal wide title={`${p.number} · ${p.supplier}`} onClose={onClose}>
      <div className="row small" style={{ marginBottom: 10 }}><Badge s={p.status} /><span>Factuur {p.invoice_number} van {d(p.invoice_date)}, vervalt {d(p.due_date)}</span><span className="muted">{o?.btw_soorten?.[p.vat_type]}{!p.vat_deductible && ", btw niet aftrekbaar"}</span></div>
      <div className="table-wrap"><table><thead><tr><th>Omschrijving</th><th>Categorie</th><th className="r">Excl.</th><th className="r">Btw</th></tr></thead><tbody>
        {p.lines.map((l: any, i: number) => <tr key={i}><td>{l.omschrijving}</td><td>{o?.categorieen?.find((c: any) => c.code === l.categorie)?.naam || l.categorie}</td><td className="r">{eur(l.bedrag)}</td><td className="r">{eur(l.btw)}</td></tr>)}
        <tr className="tot"><td>Totaal incl. btw</td><td /><td /><td className="r">{eur(p.amount_incl)}</td></tr></tbody></table></div>
      {p.notes && <p className="small" style={{ marginTop: 10 }}>{p.notes}</p>}
      <div className="row" style={{ margin: "14px 0" }}>
        {p.heeft_bestand ? <button className="btn sm" onClick={() => download(`${BASE}/purchases/${p.id}/file`, p.file_name).catch((e) => toast(e.message))}>Factuurbestand openen</button>
          : <label className="btn sm">Bestand toevoegen<input type="file" hidden accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>}
        {!p.paid_amount && <><button className="btn sm" onClick={onEdit}>Bewerken</button>
          <button className="btn sm ghost" onClick={() => confirm(`${p.number} van ${p.supplier} verwijderen? Dit kan niet ongedaan worden gemaakt.`) && act(() => api(`${BASE}/purchases/${p.id}`, { method: "DELETE" }), "Inkoopfactuur verwijderd", onGone)}>Verwijderen</button></>}
      </div>
      <h3>Betalingen</h3>
      {p.betalingen.map((b: any) => <div key={b.id} className="row small"><span>{d(b.date)}</span><span className="muted">{b.bank_tx_id ? "via bankafschrift" : b.reference}</span><b style={{ marginLeft: "auto" }}>{eur(b.amount)}</b></div>)}
      {open !== 0 ? <>
        <p className="small muted">Nog {eur(open)} open. Importeert u het bankafschrift, dan wordt de betaling daar gekoppeld. Leg hier alleen betalingen vast die niet op het afschrift komen, zoals contant. Het programma maakt zelf geen geld over.</p>
        <div className="form-grid">
          <Field label="Bedrag"><input type="number" step="0.01" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
          <Field label="Datum"><input type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></Field>
          <Field label="Omschrijving"><input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
        </div>
        <button className="btn" disabled={!Number(pay.amount)} onClick={() => act(() => api(`${BASE}/purchases/${p.id}/payments`, { method: "POST", json: { ...pay, amount: Number(pay.amount) } }), "Betaling vastgelegd")}>Betaling vastleggen</button></> : p.betalingen.length === 0 && <p className="small muted">Geen betaling nodig.</p>}
    </Modal>
  );
}

// ------------------------------------------------------------------ bank
function Bank({ toast }: { toast: (m: string) => void }) {
  const [status, setStatus] = useState("nieuw");
  const { data, error, reload } = useApi<any[]>(`${BASE}/bank${status ? `?status=${status}` : ""}`);
  const { data: o } = useApi<any>(`${BASE}/options`);
  const [tx, setTx] = useState<any>(null);
  const [res, setRes] = useState<any>(null);
  const load = async (f: File) => {
    const fd = new FormData(); fd.append("file", f);
    try { setRes(await api(`${BASE}/bank/import`, { method: "POST", body: fd })); reload(); } catch (e: any) { toast(e.message); }
  };
  const name = (a: any) => (a.soort === "categorie" ? o?.categorieen?.find((c: any) => c.code === a.code)?.naam || a.code : a.soort === "geen" ? "Niet geboekt" : a.nummer);
  const release = async (t: any) => { try { await api(`${BASE}/bank/${t.id}/release`, { method: "POST" }); toast("Koppeling losgemaakt"); reload(); } catch (e: any) { toast(e.message); } };
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <label className="btn primary">Bankafschrift importeren<input type="file" hidden accept=".xml,.zip,.sta,.940,.mt940,.txt,.swi" onChange={(e) => { if (e.target.files?.[0]) load(e.target.files[0]); e.target.value = ""; }} /></label>
        {[["nieuw", "Te verwerken"], ["gekoppeld", "Gekoppeld"], ["geboekt", "Geboekt"], ["", "Alles"]].map(([k, l]) => <button key={k} className="chip" aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}
      </div>
      {res && <div className="alert ok small">{res.gelezen} regels gelezen: {res.nieuw} nieuw, {res.al_bekend} stonden er al in. {res.gekoppeld} automatisch gekoppeld aan een factuur.</div>}
      <p className="small muted">Download het afschrift bij uw bank als CAMT.053 of MT940. Dezelfde periode nog eens inlezen kan geen kwaad: dubbele regels worden overgeslagen.</p>
      <div className="card table-wrap">{!data ? <Loading error={error} /> : data.length === 0 ? <Empty>{status === "nieuw" ? "Alles is verwerkt." : "Geen transacties."}</Empty> : <table>
        <thead><tr><th>Datum</th><th>Naam en omschrijving</th><th className="r">Bedrag</th><th>Geboekt op</th><th /></tr></thead>
        <tbody>{data.map((t) => <tr key={t.id}><td>{d(t.date)}</td><td><b>{t.counterparty || "Onbekend"}</b><div className="small muted" style={{ overflowWrap: "anywhere", maxWidth: 420 }}>{t.description}</div></td><td className="r"><b>{t.amount > 0 ? "+" : ""}{eur(t.amount)}</b></td>
          <td className="small">{(t.allocations || []).map((a: any, i: number) => <div key={i}>{name(a)}</div>)}{t.matched_by === "automatisch" && <span className="muted">automatisch</span>}</td>
          <td className="r">{t.status === "nieuw" ? <button className="btn sm primary" onClick={() => setTx(t)}>Verwerken</button> : <button className="btn sm ghost" onClick={() => release(t)}>Losmaken</button>}</td></tr>)}</tbody></table>}</div>
      {tx && o && <Allocate tx={tx} cats={o.categorieen} toast={toast} onClose={() => setTx(null)} onSaved={() => { setTx(null); reload(); toast("Transactie verwerkt"); }} />}
    </>
  );
}

const cent = (n: number) => Math.round(n * 100) / 100;

function Allocate({ tx, cats, onClose, onSaved, toast }: { tx: any; cats: any[]; onClose: () => void; onSaved: () => void; toast: (m: string) => void }) {
  const { data: s, error } = useApi<any>(`${BASE}/bank/${tx.id}/suggestions`);
  const [sel, setSel] = useState<Record<string, string>>({});  // factuur -> bedrag
  const [cat, setCat] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const code = cat ?? s?.categorie ?? "";
  const posts = (s?.posten || []) as any[];
  const key = (p: any) => `${p.soort}:${p.id}`;
  const sign = (p: any) => (p.soort === "verkoop" ? 1 : -1);
  const used = posts.reduce((n, p) => n + (sel[key(p)] !== undefined ? sign(p) * Number(sel[key(p)] || 0) : 0), 0);
  const rest = cent(tx.amount - used);
  const toggle = (p: any) => {
    const k = key(p);
    if (sel[k] !== undefined) { const { [k]: _, ...o } = sel; setSel(o); return; }
    // Vul het openstaande bedrag in, of wat er van de transactie nog over is
    const left = cent(sign(p) * rest);
    setSel({ ...sel, [k]: String(Math.abs(left) < Math.abs(p.open) && left * p.open > 0 ? left : p.open) });
  };
  const send = async (items: any[]) => { try { await api(`${BASE}/bank/${tx.id}/allocate`, { method: "POST", json: items }); onSaved(); } catch (e: any) { toast(e.message); } };
  const save = () => send([...posts.filter((p) => sel[key(p)] !== undefined).map((p) => ({ soort: p.soort, id: p.id, bedrag: Number(sel[key(p)]) })), ...(rest ? [{ soort: "categorie", code, bedrag: rest }] : [])]);
  const shown = posts.filter((p) => all || p.waarschijnlijk || sel[key(p)] !== undefined);
  return (
    <Modal wide title={`${tx.amount > 0 ? "Ontvangen" : "Betaald"}: ${eur(Math.abs(tx.amount))}`} onClose={onClose}>
      <p><b>{tx.counterparty}</b> op {d(tx.date)}<br /><span className="small muted">{tx.description}</span></p>
      {!s ? <Loading error={error} /> : <>
        <h3>{tx.amount > 0 ? "Factuur waarvoor dit is ontvangen" : "Factuur die hiermee is betaald"}</h3>
        {shown.length === 0 && <p className="small muted">Geen factuur gevonden die hierbij past.</p>}
        {shown.map((p) => <div key={key(p)} className="row" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
          <label className="row"><input type="checkbox" checked={sel[key(p)] !== undefined} onChange={() => toggle(p)} /><b>{p.nummer}</b> {p.naam}</label><span className="small muted">{eur(p.open)} open</span>
          {sel[key(p)] !== undefined && <input aria-label={`Bedrag voor ${p.nummer}`} type="number" step="0.01" value={sel[key(p)]} style={{ width: 120, marginLeft: "auto" }} onChange={(e) => setSel({ ...sel, [key(p)]: e.target.value })} />}</div>)}
        {!all && posts.length > shown.length && <button className="link small" style={{ marginTop: 6 }} onClick={() => setAll(true)}>Toon alle {posts.length} openstaande facturen</button>}
        {rest !== 0 && <div style={{ marginTop: 16 }}><h3>{used ? `Rest van ${eur(rest)} boeken op` : "Of boek op een categorie"}</h3>
          <select aria-label="Categorie" value={code} onChange={(e) => setCat(e.target.value)}><option value="">Kies een categorie…</option>{["kosten", "opbrengst", "balans"].map((g) => <optgroup key={g} label={{ kosten: "Kosten", opbrengst: "Opbrengsten", balans: "Geen kosten of omzet" }[g]}>{cats.filter((c) => c.soort === g).map((c) => <option key={c.code} value={c.code}>{c.naam}</option>)}</optgroup>)}</select>
          {tx.amount < 0 && <p className="small muted" style={{ marginTop: 6 }}>Is er een factuur met btw bij deze uitgave? Boek die eerst bij Inkoopfacturen, anders mist u de btw-aftrek.</p>}</div>}
        <div className="row" style={{ marginTop: 14 }}><button className="btn primary" disabled={rest !== 0 && !code} onClick={save}>Boeken</button>
          <button className="btn ghost" title="Bijvoorbeeld als deze al ergens anders is verwerkt" onClick={() => send([{ soort: "geen" }])}>Niet boeken</button></div>
      </>}
    </Modal>
  );
}

// ------------------------------------------------------------------ uren
function Uren({ period, toast }: P) {
  const { data: s, error, reload } = useApi<any>(`${BASE}/hours/settings`);
  const [cfg, setCfg] = useState<{ url: string; key: string } | null>(null);
  const [map, setMap] = useState<{ medewerkers: Record<string, number>; objecten: Record<string, number> }>({ medewerkers: {}, objecten: {} });
  const [r, setR] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  if (!s) return <Loading error={error} />;
  const save = async () => { try { await api(`${BASE}/hours/settings`, { method: "PUT", json: { url: cfg!.url, key: cfg!.key || null } }); toast("Koppeling opgeslagen"); setCfg(null); reload(); } catch (e: any) { toast(e.message); } };
  const run = async () => { setBusy(true); try { setR(await api(`${BASE}/hours/import`, { method: "POST", json: { ...period, ...map } })); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  const pick = (kind: "medewerkers" | "objecten", names: string[]) => names.map((n) => <Field key={n} label={n}><select value={map[kind][n] || ""} onChange={(e) => setMap({ ...map, [kind]: { ...map[kind], [n]: Number(e.target.value) } })}><option value="">Kies…</option>{s[kind].map((x: any) => <option key={x.id} value={x.id}>{x.naam}</option>)}</select></Field>);
  const unknown = r && r.onbekende_medewerkers.length + r.onbekende_objecten.length;
  return (
    <div className="card" style={{ maxWidth: 820 }}>
      <h3>Goedgekeurde uren uit de inklok-app</h3>
      <p className="small muted">Haalt goedgekeurde uren uit Clean Tijdregistratie. Daarna maakt u er bij Financieel overzicht conceptfacturen van met Facturen uit uren.</p>
      {cfg || !s.sleutel_ingesteld ? <>
        <div className="form-grid">
          <Field label="Adres van Clean Tijdregistratie"><input placeholder="https://uren.uwdomein.nl" value={(cfg || s).url} onChange={(e) => setCfg({ key: "", ...cfg, url: e.target.value })} /></Field>
          <Field label={`API-sleutel${s.sleutel_ingesteld ? " (leeg = ongewijzigd)" : ""}`}><input type="password" autoComplete="off" value={cfg?.key || ""} onChange={(e) => setCfg({ url: s.url, ...cfg, key: e.target.value })} /></Field>
        </div>
        <p className="small muted">Maak de sleutel in Clean Tijdregistratie bij Instellingen, met het recht registraties lezen.</p>
        <button className="btn primary" disabled={!cfg} onClick={save}>Opslaan</button></>
        : <div className="row"><button className="btn primary" disabled={busy} onClick={run}>{busy ? "Bezig…" : `Uren overnemen ${d(period.start)} t/m ${d(period.end)}`}</button><button className="btn ghost" onClick={() => setCfg({ url: s.url, key: "" })}>Koppeling wijzigen</button></div>}
      {r && <div className="alert ok small" style={{ marginTop: 14 }}>{r.nieuw} nieuw, {r.bijgewerkt} bijgewerkt, {r.ongewijzigd} ongewijzigd{r.dubbel > 0 && `, ${r.dubbel} overgeslagen omdat ze al met de hand zijn ingevoerd`}.</div>}
      {!!unknown && <><h3>Koppel deze namen eenmalig</h3><div className="form-grid">{pick("medewerkers", r.onbekende_medewerkers)}{pick("objecten", r.onbekende_objecten)}</div><button className="btn" disabled={busy} onClick={run}>Opnieuw overnemen</button></>}
    </div>
  );
}
