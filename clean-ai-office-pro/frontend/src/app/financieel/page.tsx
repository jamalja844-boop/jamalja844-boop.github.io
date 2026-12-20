"use client";
import { useState } from "react";
import { Badge, Field, Kpi, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { api, d, eur, iso, num, useApi } from "@/lib/api";

export default function Financieel() {
  const [tab, setTab] = useState("debiteuren");
  const { data: ov, reload } = useApi<any>("/finance/overview");
  const { data: inv, reload: reloadI } = useApi<any[]>(tab === "facturen" ? "/finance/invoices" : null);
  const { data: pays, reload: reloadP } = useApi<any[]>(tab === "betalingen" ? "/finance/payments" : null);
  const now = new Date();
  const [period, setPeriod] = useState({ start: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), end: iso(new Date(now.getFullYear(), now.getMonth(), 0)) });
  const { data: prof } = useApi<any[]>(tab === "rendement" ? `/projects/profitability?start=${period.start}&end=${period.end}` : null);
  const { data: costs } = useApi<any>(tab === "kosten" ? "/costs" : null);
  const [pay, setPay] = useState<any>(null);
  const toast = useToast();

  const reminders = async () => { const r = await api("/finance/reminders", { method: "POST" }); toast(r.approval_ids.length ? `${r.approval_ids.length} herinnering(en) klaargezet ter goedkeuring` : "Geen herinneringen nodig"); };
  const savePay = async () => {
    const p = await api("/finance/payments", { method: "POST", json: { ...pay, amount: Number(pay.amount) } });
    toast(p.matched ? "Betaling gekoppeld aan factuur" : "Betaling geregistreerd, niet automatisch gekoppeld"); setPay(null); reload(); reloadP(); reloadI();
  };
  const camt = async (f: File) => {
    const fd = new FormData(); fd.append("file", f);
    try { const r = await api("/finance/camt053", { method: "POST", body: fd }); toast(`Bankafschrift: ${r.gekoppeld} gekoppeld, ${r.niet_gekoppeld} niet gekoppeld`); reload(); reloadP(); }
    catch (e: any) { toast(e.message); }
  };

  return (
    <>
      <PageHead title="Financieel overzicht" sub="Debiteuren, betalingen, rendement per locatie en AI-kosten">
        <button className="btn" onClick={() => setPay({ amount: "", date: iso(new Date()), reference: "", counterparty: "" })}>Betaling registreren</button>
        <label className="btn">⬆ CAMT.053 importeren<input type="file" accept=".xml" hidden onChange={(e) => e.target.files?.[0] && camt(e.target.files[0])} /></label>
        <button className="btn primary" onClick={reminders}>Herinneringen voorstellen</button>
      </PageHead>
      <div className="alert small">Betalingen worden <b>nooit</b> door het systeem uitgevoerd. Betalingsgegevens komen alleen binnen via een bankafschrift (CAMT.053) of handmatige invoer.</div>
      {ov && <div className="kpis">
        <Kpi v={eur(ov.totaal_open)} l="Openstaand" /><Kpi v={eur(ov.ouderdom["31-60"] + ov.ouderdom["60+"])} l="Langer dan 30 dagen vervallen" />
        <Kpi v={eur(ov.ontvangen_deze_maand)} l="Ontvangen deze maand" /><Kpi v={eur(ov.contractomzet_per_maand_excl)} l="Contractomzet/maand excl." />
      </div>}
      <Tabs tabs={[["debiteuren", "Openstaande posten"], ["facturen", "Alle facturen"], ["betalingen", "Betalingen"], ["rendement", "Rendement per locatie"], ["kosten", "AI-kosten per agent"]]} value={tab} onChange={setTab} />

      {tab === "debiteuren" && (!ov ? <Loading /> : <>
        <div className="grid g4" style={{ marginBottom: 12 }}>{Object.entries(ov.ouderdom).map(([k, v]: any) => <div key={k} className="card"><div className="small muted">{k.replace("_", " ")}</div><b>{eur(v)}</b></div>)}</div>
        <div className="card table-wrap"><table>
          <thead><tr><th>Factuur</th><th>Klant</th><th>Vervaldatum</th><th>Dagen vervallen</th><th>Open</th><th>Herinneringen</th><th>Status</th></tr></thead>
          <tbody>{ov.facturen.map((i: any) => <tr key={i.id}><td>{i.number}</td><td>{i.customer}</td><td>{d(i.due_date)}</td><td>{i.dagen_vervallen > 0 ? i.dagen_vervallen : "–"}</td><td><b>{eur(i.open)}</b></td><td>{i.reminders_sent}{i.last_reminder && <span className="small muted"> · {d(i.last_reminder)}</span>}</td><td><Badge s={i.status} /></td></tr>)}</tbody></table></div>
      </>)}

      {tab === "facturen" && (!inv ? <Loading /> : <div className="card table-wrap"><table>
        <thead><tr><th>Nummer</th><th>Klant</th><th>Periode</th><th>Datum</th><th>Excl.</th><th>Btw</th><th>Incl.</th><th>Betaald</th><th>Status</th></tr></thead>
        <tbody>{inv.map((i) => <tr key={i.id}><td>{i.number}</td><td>{i.customer}</td><td>{i.period}</td><td>{d(i.invoice_date)}</td><td>{eur(i.amount_excl)}</td><td>{eur(i.vat_amount)}</td><td>{eur(i.amount_incl)}</td><td>{eur(i.paid_amount)}</td><td><Badge s={i.status} /></td></tr>)}</tbody></table></div>)}

      {tab === "betalingen" && (!pays ? <Loading /> : <div className="card table-wrap"><table>
        <thead><tr><th>Datum</th><th>Bedrag</th><th>Omschrijving</th><th>Tegenpartij</th><th>Bron</th><th>Gekoppeld</th></tr></thead>
        <tbody>{pays.length === 0 ? <tr><td colSpan={6} className="muted">Nog geen betalingen</td></tr> : pays.map((p) => <tr key={p.id}><td>{d(p.date)}</td><td>{eur(p.amount)}</td><td className="small">{p.reference}</td><td>{p.counterparty}</td><td>{p.source}</td><td>{p.matched ? <Badge s="ok">ja</Badge> : <Badge s="waarschuwing">nee</Badge>}</td></tr>)}</tbody></table></div>)}

      {tab === "rendement" && <>
        <div className="row" style={{ marginBottom: 10 }}><input type="date" value={period.start} onChange={(e) => setPeriod({ ...period, start: e.target.value })} style={{ width: 170 }} /> t/m <input type="date" value={period.end} onChange={(e) => setPeriod({ ...period, end: e.target.value })} style={{ width: 170 }} /></div>
        {!prof ? <Loading /> : <div className="card table-wrap"><table>
          <thead><tr><th>Locatie</th><th>Klant</th><th>Omzet</th><th>Uren</th><th>Loonkosten*</th><th>Reiskosten</th><th>Marge</th><th>Marge %</th></tr></thead>
          <tbody>{prof.map((p) => <tr key={p.location_id}><td>{p.location}</td><td>{p.customer}</td><td>{eur(p.omzet)}</td><td>{num(p.uren)}</td><td>{eur(p.loonkosten)}</td><td>{eur(p.reiskosten)}</td><td><b>{eur(p.marge)}</b></td><td><Badge s={p.marge_pct >= 25 ? "ok" : p.marge_pct >= 10 ? "waarschuwing" : "fout"}>{num(p.marge_pct)}%</Badge></td></tr>)}</tbody></table>
          <p className="small muted">* Inclusief werkgeverslasten-opslag uit Instellingen → Planning. Bron: weekbriefjes, anders planning.</p></div>}
      </>}

      {tab === "kosten" && (!costs ? <Loading /> : <div className="card table-wrap"><h3>AI-kosten {costs.maand}: {eur(costs.totaal)}</h3><table>
        <thead><tr><th>Agent</th><th>Aanroepen</th><th>Tokens in</th><th>Tokens uit</th><th>Kosten</th><th>Budget</th><th>Providers</th></tr></thead>
        <tbody>{costs.agents.map((a: any) => <tr key={a.agent}><td>{a.naam} <span className="small muted">{a.titel}</span></td><td>{a.aanroepen}</td><td>{a.tokens_in}</td><td>{a.tokens_out}</td><td>{eur(a.kosten)}</td><td>{eur(a.budget)}</td><td>{[...new Set(a.providers)].join(", ") || "regelgebaseerd (gratis)"}</td></tr>)}</tbody></table>
        <p className="small muted">{costs.opmerking}</p></div>)}

      {pay && (
        <Modal title="Ontvangen betaling registreren" onClose={() => setPay(null)}>
          <div className="form-grid">
            <Field label="Bedrag (€)"><input type="number" step="0.01" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
            <Field label="Datum"><input type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></Field>
            <Field label="Tegenpartij"><input value={pay.counterparty} onChange={(e) => setPay({ ...pay, counterparty: e.target.value })} /></Field>
          </div>
          <Field label="Omschrijving / betalingskenmerk (bijv. F2026-0012)"><input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
          <button className="btn primary" disabled={!pay.amount} onClick={savePay}>Registreren</button>
        </Modal>
      )}
    </>
  );
}
