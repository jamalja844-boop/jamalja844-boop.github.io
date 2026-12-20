"use client";
import { useState } from "react";
import { Badge, Empty, Loading, PageHead, Tabs, useToast } from "@/components/ui";
import { api, download, dt, useApi } from "@/lib/api";

const TYPE: Record<string, string> = {
  email_send: "📧 E-mail versturen", whatsapp_send: "💬 WhatsApp versturen", roster_change: "🗓️ Rooster wijzigen",
  quote_send: "📄 Offerte versturen", invoice_send: "🧾 Factuur versturen", payment: "💶 Betaling", contract_change: "📑 Contract aanpassen",
  data_delete: "🗑️ Gegevens verwijderen", social_publish: "📣 Social media publiceren",
};

export default function Approvals() {
  const [tab, setTab] = useState("in_afwachting");
  const { data, reload, error } = useApi<any[]>(`/approvals?status=${tab === "alles" ? "" : tab}`, 6000);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const toast = useToast();
  const decide = async (id: number, approve: boolean) => {
    setBusy(id);
    try {
      const r = await api(`/approvals/${id}/decide`, { method: "POST", json: { approve, note: notes[id] || null } });
      toast(approve ? (r.status === "uitgevoerd" ? "Goedgekeurd en uitgevoerd" : `Status: ${r.status}`) : "Afgewezen");
    } catch (e: any) { toast(e.message); }
    setBusy(null);
    reload();
  };
  return (
    <>
      <PageHead title="Goedkeuringscentrum" sub="Niets wordt verstuurd, gepubliceerd, verwijderd of definitief gewijzigd zonder uw akkoord." />
      <Tabs tabs={[["in_afwachting", "Wacht op u"], ["uitgevoerd", "Uitgevoerd"], ["afgewezen", "Afgewezen"], ["mislukt", "Mislukt"], ["alles", "Alles"]]} value={tab} onChange={setTab} />
      {!data ? <Loading error={error} /> : data.length === 0 ? <Empty>Niets in deze lijst. 👍</Empty> : (
        <div className="stack">
          {data.map((a) => (
            <div key={a.id} className="card">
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
                  <input style={{ maxWidth: 360 }} placeholder="Notitie (optioneel)" value={notes[a.id] || ""} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
                  <button className="btn ok" disabled={busy === a.id} onClick={() => decide(a.id, true)}>✓ Goedkeuren</button>
                  <button className="btn bad" disabled={busy === a.id} onClick={() => decide(a.id, false)}>✕ Afwijzen</button>
                </div>
              ) : (
                <div className="small muted" style={{ marginTop: 8 }}>
                  {a.decided_by && <>Besluit door {a.decided_by} op {dt(a.decided_at)}. </>}
                  {a.result && <details><summary>Resultaat</summary><pre className="wrap">{JSON.stringify(a.result, null, 2)}</pre></details>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
