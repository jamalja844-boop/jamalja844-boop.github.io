"use client";
import { useState } from "react";
import { Badge, useToast } from "@/components/ui";
import { api, download, dt } from "@/lib/api";

const TYPE: Record<string, string> = {
  email_send: "📧 E-mail versturen", whatsapp_send: "💬 WhatsApp versturen", roster_change: "🗓️ Rooster wijzigen",
  quote_send: "📄 Offerte versturen", invoice_send: "🧾 Factuur versturen", payment: "💶 Betaling", contract_change: "📑 Contract aanpassen",
  data_delete: "🗑️ Gegevens verwijderen", social_publish: "📣 Social media publiceren", hours_approve: "⏱️ Uren goedkeuren",
};

/** Eén goedkeuringsverzoek met inhoud en besluitknoppen. Gebruikt in het Goedkeuringscentrum en het AI-commandocentrum. */
export function ApprovalCard({ a, onDecided }: { a: any; onDecided: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const decide = async (approve: boolean) => {
    setBusy(true);
    try {
      const r = await api(`/approvals/${a.id}/decide`, { method: "POST", json: { approve, note: note || null } });
      toast(approve ? (r.status === "uitgevoerd" ? "Goedgekeurd en uitgevoerd" : `Status: ${r.status}`) : "Afgewezen");
    } catch (e: any) { toast(e.message); }
    setBusy(false);
    onDecided();
  };
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 6 }}>
        <b>{TYPE[a.action_type] || a.action_type}</b>
        <Badge s={a.status} />
        <span className="small muted">aangevraagd door {a.requested_by} · {dt(a.created_at)}</span>
        <span className="small muted" style={{ marginLeft: "auto" }}>#{a.id}</span>
      </div>
      <h3>{a.title}</h3>
      {a.summary && <pre className="wrap small" style={{ marginBottom: 8 }}>{a.summary}</pre>}
      {a.action_type === "invoice_send" && a.payload?.invoice_id && (
        <button className="btn sm" style={{ marginBottom: 6 }} onClick={() => download(`/finance/invoices/${a.payload.invoice_id}/pdf`, "factuur.pdf")}>🧾 Factuur-PDF bekijken</button>
      )}
      {a.action_type === "quote_send" && a.payload?.quote_id && (
        <a className="btn sm" style={{ marginBottom: 6 }} href="/offertes">📄 Offerte bekijken</a>
      )}
      {a.payload?.body && (
        <details><summary className="small">Inhoud bericht bekijken</summary>
          <div className="alert small" style={{ marginTop: 6 }}><b>Aan:</b> {a.payload.to}<br /><b>Onderwerp:</b> {a.payload.subject}<pre className="wrap" style={{ marginTop: 6 }}>{a.payload.body}</pre></div>
        </details>
      )}
      {a.payload?.messages && (
        <details><summary className="small">{a.payload.messages.length} WhatsApp-bericht(en) bekijken</summary>
          {a.payload.messages.map((m: any, i: number) => <div key={i} className="alert small" style={{ marginTop: 6 }}><b>{m.name}</b> ({m.phone}) {!m.consent && <Badge s="afgemeld">geen toestemming: wordt overgeslagen</Badge>}<pre className="wrap">{m.text}</pre></div>)}
        </details>
      )}
      {a.payload?.changes && Array.isArray(a.payload.changes) && (
        <details><summary className="small">Wijzigingen bekijken</summary>
          <ul className="small">{a.payload.changes.map((c: any, i: number) => <li key={i}>{c.date} {c.time} {c.location} → {c.to_name}{c.alternatives?.length ? ` (alternatieven: ${c.alternatives.join(", ")})` : ""}</li>)}</ul>
        </details>
      )}
      {a.payload?.issues?.length > 0 && (
        <details><summary className="small">{a.payload.issues.length} aandachtspunt(en)</summary>
          <ul className="small">{a.payload.issues.map((c: any, i: number) => <li key={i}>{c.tekst}</li>)}</ul></details>
      )}
      {a.payload?.attachments?.length > 0 && <div className="small muted">Bijlage: {a.payload.attachments.map((p: string) => p.split(/[\\/]/).pop()).join(", ")}</div>}
      {a.status === "in_afwachting" ? (
        <div className="row" style={{ marginTop: 10 }}>
          <input style={{ maxWidth: 360 }} placeholder="Notitie (optioneel)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn ok" disabled={busy} onClick={() => decide(true)}>✓ Goedkeuren</button>
          <button className="btn bad" disabled={busy} onClick={() => decide(false)}>✕ Afwijzen</button>
        </div>
      ) : (
        <div className="small muted" style={{ marginTop: 8 }}>
          {a.decided_by && <>Besluit door {a.decided_by} op {dt(a.decided_at)}. </>}
          {a.result && <details><summary>Resultaat</summary><pre className="wrap">{JSON.stringify(a.result, null, 2)}</pre></details>}
        </div>
      )}
    </div>
  );
}
