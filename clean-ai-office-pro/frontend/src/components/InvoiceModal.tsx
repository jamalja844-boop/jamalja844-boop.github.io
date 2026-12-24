"use client";
import { useState } from "react";
import { Field, Modal, useToast } from "@/components/ui";
import { api, eur, iso, useApi } from "@/lib/api";

type Line = { omschrijving: string; aantal: number | string; eenheid: string; prijs: number | string; btw_pct: number };

const emptyLine = (): Line => ({ omschrijving: "", aantal: 1, eenheid: "uur", prijs: "", btw_pct: 21 });

/** Nieuwe factuur (bestaande of nieuwe klant) of een conceptfactuur bewerken. */
export default function InvoiceModal({ invoice, onClose, onSaved }: { invoice?: any; onClose: () => void; onSaved: (inv: any) => void }) {
  const editing = !!invoice;
  const { data: customers } = useApi<any[]>(editing ? null : "/customers");
  const [mode, setMode] = useState<"bestaand" | "nieuw">("bestaand");
  const [customerId, setCustomerId] = useState<string>("");
  const [nc, setNc] = useState({ name: "", contact_name: "", email: "", phone: "", address: "", postal_code: "", city: "", type: "zakelijk" });
  const [lines, setLines] = useState<Line[]>(invoice?.lines?.length ? invoice.lines.map((l: any) => ({ ...l })) : [emptyLine()]);
  const [meta, setMeta] = useState({
    invoice_date: invoice?.invoice_date || iso(new Date()), reference: invoice?.reference || "", notes: invoice?.notes || "",
    email_to: invoice?.email_to || "",
  });
  const [reverse, setReverse] = useState(!!invoice?.vat_reverse);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const setLine = (i: number, k: keyof Line, v: any) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const excl = lines.reduce((s, l) => s + Number(l.aantal || 0) * Number(l.prijs || 0), 0);
  const vat = reverse ? 0 : lines.reduce((s, l) => s + Number(l.aantal || 0) * Number(l.prijs || 0) * (Number(l.btw_pct) / 100), 0);
  const valid = lines.some((l) => l.omschrijving.trim() && Number(l.aantal)) && (editing || (mode === "bestaand" ? !!customerId : !!nc.name.trim()));

  const save = async () => {
    setBusy(true);
    const payloadLines = lines.filter((l) => l.omschrijving.trim()).map((l) => ({ ...l, aantal: Number(l.aantal), prijs: Number(l.prijs), btw_pct: Number(l.btw_pct) }));
    try {
      const inv = editing
        ? await api(`/finance/invoices/${invoice.id}`, { method: "PATCH", json: { ...meta, lines: payloadLines, vat_reverse: reverse } })
        : await api("/finance/invoices", {
            method: "POST",
            json: { ...meta, email_to: meta.email_to || null, lines: payloadLines, vat_reverse: reverse,
              ...(mode === "bestaand" ? { customer_id: Number(customerId) } : { new_customer: { ...nc, email: nc.email || null } }) },
          });
      toast(editing ? `Factuur ${inv.number} bijgewerkt` : `Conceptfactuur ${inv.number} aangemaakt`);
      onSaved(inv);
    } catch (e: any) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? `Conceptfactuur ${invoice.number} bewerken` : "Nieuwe factuur"} onClose={onClose}>
      {!editing && (
        <>
          <div className="row" style={{ marginBottom: 10 }}>
            <label className="row"><input type="radio" checked={mode === "bestaand"} onChange={() => setMode("bestaand")} /> Bestaande klant</label>
            <label className="row"><input type="radio" checked={mode === "nieuw"} onChange={() => setMode("nieuw")} /> Nieuwe klant</label>
          </div>
          {mode === "bestaand" ? (
            <Field label="Klant">
              <select value={customerId} onChange={(e) => { setCustomerId(e.target.value); setReverse(!!customers?.find((c) => String(c.id) === e.target.value)?.vat_reverse); }}>
                <option value="">Kies een klant…</option>
                {(customers || []).filter((c) => c.status !== "inactief").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          ) : (
            <div className="form-grid">
              <Field label="Bedrijfs- of klantnaam *"><input value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field>
              <Field label="Contactpersoon"><input value={nc.contact_name} onChange={(e) => setNc({ ...nc, contact_name: e.target.value })} /></Field>
              <Field label="E-mail (factuuradres)"><input type="email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} /></Field>
              <Field label="Telefoon"><input value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} /></Field>
              <Field label="Adres"><input value={nc.address} onChange={(e) => setNc({ ...nc, address: e.target.value })} /></Field>
              <Field label="Postcode"><input value={nc.postal_code} onChange={(e) => setNc({ ...nc, postal_code: e.target.value })} /></Field>
              <Field label="Plaats"><input value={nc.city} onChange={(e) => setNc({ ...nc, city: e.target.value })} /></Field>
              <Field label="Type">
                <select value={nc.type} onChange={(e) => setNc({ ...nc, type: e.target.value })}>
                  <option value="zakelijk">Zakelijk</option><option value="particulier">Particulier</option><option value="overheid">Overheid</option>
                </select>
              </Field>
            </div>
          )}
        </>
      )}

      <h3 style={{ marginTop: 14 }}>Factuurregels</h3>
      <div className="inv-lines">
        {lines.map((l, i) => (
          <div key={i} className="inv-line">
            <input className="desc" placeholder="Omschrijving" value={l.omschrijving} onChange={(e) => setLine(i, "omschrijving", e.target.value)} />
            <input type="number" step="0.25" placeholder="Aantal" value={l.aantal} onChange={(e) => setLine(i, "aantal", e.target.value)} />
            <input placeholder="Eenheid" value={l.eenheid} onChange={(e) => setLine(i, "eenheid", e.target.value)} />
            <input type="number" step="0.01" placeholder="Prijs €" value={l.prijs} onChange={(e) => setLine(i, "prijs", e.target.value)} />
            <select value={l.btw_pct} onChange={(e) => setLine(i, "btw_pct", Number(e.target.value))}>
              <option value={21}>21%</option><option value={9}>9%</option><option value={0}>0%</option>
            </select>
            <span className="amt">{eur(Number(l.aantal || 0) * Number(l.prijs || 0))}</span>
            <button className="btn ghost sm" title="Regel verwijderen" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [emptyLine()])}>✕</button>
          </div>
        ))}
      </div>
      <button className="btn sm" onClick={() => setLines([...lines, emptyLine()])}>+ Regel toevoegen</button>
      <label className="row small" style={{ marginTop: 10 }}><input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} /> Btw verlegd (er komt geen btw op de factuur; het btw-nummer van de klant is verplicht)</label>

      <div className="form-grid" style={{ marginTop: 12 }}>
        <Field label="Factuurdatum"><input type="date" value={meta.invoice_date} onChange={(e) => setMeta({ ...meta, invoice_date: e.target.value })} /></Field>
        <Field label="Referentie klant (PO-nummer)"><input value={meta.reference} onChange={(e) => setMeta({ ...meta, reference: e.target.value })} /></Field>
        <Field label="Verzenden naar (leeg = e-mail klant)"><input type="email" value={meta.email_to} onChange={(e) => setMeta({ ...meta, email_to: e.target.value })} /></Field>
      </div>
      <Field label="Toelichting op factuur"><textarea rows={2} value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} /></Field>

      <div className="card" style={{ margin: "10px 0" }}>
        <div className="row"><span>Subtotaal</span><b style={{ marginLeft: "auto" }}>{eur(excl)}</b></div>
        <div className="row"><span>Btw</span><b style={{ marginLeft: "auto" }}>{eur(vat)}</b></div>
        <div className="row"><span>Totaal incl. btw</span><b style={{ marginLeft: "auto" }}>{eur(excl + vat)}</b></div>
      </div>
      <p className="small muted">De factuur wordt als <b>concept</b> opgeslagen met PDF. Versturen gaat altijd via het goedkeuringscentrum.</p>
      <button className="btn primary" disabled={!valid || busy} onClick={save}>{busy ? "Bezig…" : editing ? "Opslaan" : "Conceptfactuur maken"}</button>
    </Modal>
  );
}
