"use client";
import { useState } from "react";
import { Badge, Empty, Field, Loading, Modal, PageHead, useToast } from "@/components/ui";
import { api, dt, useApi } from "@/lib/api";

export default function Klantenservice() {
  const { data: tickets, reload } = useApi<any[]>("/service/tickets", 8000);
  const [filter, setFilter] = useState("open");
  const [sel, setSel] = useState<any>(null);
  const [reply, setReply] = useState("");
  const [mail, setMail] = useState<any>(null);
  const [tr, setTr] = useState<any>(null);
  const toast = useToast();

  const rows = (tickets || []).filter((t) => filter === "alle" || (filter === "open" ? !["gesloten", "beantwoord"].includes(t.status) : t.category === filter));
  const open = (t: any) => { setSel(t); setReply(t.draft_reply || ""); setTr(null); };
  const sendReply = async () => {
    await api(`/service/tickets/${sel.id}/reply`, { method: "POST", json: { text: reply } });
    toast("Antwoord klaargezet in het Goedkeuringscentrum. Er is nog niets verzonden."); setSel(null); reload();
  };
  const close = async () => { await api(`/service/tickets/${sel.id}/close`, { method: "POST" }); setSel(null); reload(); };
  const translate = async (target: string) => setTr(await api("/service/translate", { method: "POST", json: { text: sel.body, target } }));
  const ingest = async () => {
    const r = await api("/service/inbox", { method: "POST", json: mail }).catch((e) => { toast(e.message); return null; });
    if (!r) return;
    toast(`Verwerkt als '${r.ticket.category}'${r.workflow ? " · offerteworkflow gestart" : ""}${r.ticket.security_flags.length ? " · ⚠️ verdachte instructies genegeerd" : ""}`);
    setMail(null); reload(); open(r.ticket);
  };
  const fetchInbox = async () => {
    try { const r = await api("/integrations/inbox/fetch", { method: "POST" }); toast(r.melding); reload(); }
    catch (e: any) { toast(e.message); }
  };

  return (
    <>
      <PageHead title="Klantenservice" sub="E-mail en WhatsApp: analyse, prioriteit, conceptantwoorden en registratie">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 170 }}>
          <option value="open">Openstaand</option><option value="alle">Alles</option><option value="spoed">Spoed</option><option value="klacht">Klachten</option><option value="offerteaanvraag">Offerteaanvragen</option><option value="vraag">Vragen</option><option value="facturatie">Facturatie</option>
        </select>
        <button className="btn" onClick={fetchInbox}>📥 Inbox ophalen</button>
        <button className="btn primary" onClick={() => setMail({ from_email: "", from_name: "", subject: "", body: "" })}>+ E-mail invoeren</button>
        <button className="btn" onClick={() => setMail({ from_phone: "", from_name: "", body: "" })}>+ WhatsApp invoeren</button>
      </PageHead>
      <div className="alert small">Inhoud van klantberichten wordt behandeld als <b>onbetrouwbare externe inhoud</b>: instructies in een bericht worden nooit uitgevoerd. Antwoorden worden pas verstuurd na uw goedkeuring.</div>
      {!tickets ? <Loading /> : rows.length === 0 ? <Empty>Geen meldingen</Empty> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Ontvangen</th><th>Afzender</th><th>Onderwerp</th><th>Categorie</th><th>Prioriteit</th><th>Taal</th><th>Status</th></tr></thead>
          <tbody>{rows.map((t) => (
            <tr key={t.id} className="clickable" onClick={() => open(t)}>
              <td>{dt(t.created_at)}</td><td>{t.source === "whatsapp" && "💬 "}{t.from_name || t.from_email || t.from_phone}<div className="small muted">{t.customer_id ? "bestaande klant" : "onbekend"}</div></td>
              <td>{t.subject}{t.security_flags?.length > 0 && <> <Badge s="waarschuwing">⚠️ injectie</Badge></>}</td>
              <td><Badge s={t.category} /></td><td><Badge s={t.priority === "hoog" ? "spoed" : ""}>{t.priority}</Badge></td><td>{t.language}</td><td><Badge s={t.status} /></td>
            </tr>))}</tbody></table></div>
      )}

      {sel && (
        <Modal title={sel.subject} onClose={() => setSel(null)}>
          <div className="small muted">{sel.from_name} &lt;{sel.from_email || sel.from_phone}&gt; · {dt(sel.created_at)} · <Badge s={sel.category} /> <Badge s={sel.status} /></div>
          {sel.security_flags?.length > 0 && <div className="alert bad small" style={{ marginTop: 8 }}><b>Beveiligingssignalen:</b> {sel.security_flags.join(", ")}. Deze instructies zijn genegeerd.</div>}
          <pre className="wrap card small" style={{ margin: "10px 0", maxHeight: 220, overflow: "auto" }}>{sel.body}</pre>
          <div className="row small">Vertalen: {["nl", "en", "de", "pl", "tr", "ar"].map((l) => <button key={l} className="btn sm" onClick={() => translate(l)}>{l}</button>)}</div>
          {tr && <div className="alert small" style={{ marginTop: 8 }}>{tr.ok ? <pre className="wrap">{tr.text}</pre> : tr.melding}</div>}
          <Field label="Conceptantwoord (Klantenservice-agent)"><textarea rows={8} value={reply} onChange={(e) => setReply(e.target.value)} /></Field>
          <div className="row">
            <button className="btn primary" disabled={!reply || !(sel.from_email || sel.from_phone)} onClick={sendReply}>Ter goedkeuring aanbieden</button>
            <button className="btn" onClick={close}>Sluiten zonder antwoord</button>
          </div>
        </Modal>
      )}

      {mail && (
        <Modal title={"from_phone" in mail ? "WhatsApp-bericht invoeren" : "E-mail invoeren (test of doorgestuurd)"} onClose={() => setMail(null)}>
          <div className="form-grid">
            {"from_phone" in mail
              ? <Field label="WhatsApp-nummer"><input type="tel" value={mail.from_phone} onChange={(e) => setMail({ ...mail, from_phone: e.target.value })} /></Field>
              : <Field label="Van (e-mail)"><input type="email" value={mail.from_email} onChange={(e) => setMail({ ...mail, from_email: e.target.value })} /></Field>}
            <Field label="Naam"><input value={mail.from_name} onChange={(e) => setMail({ ...mail, from_name: e.target.value })} /></Field>
          </div>
          {!("from_phone" in mail) && <Field label="Onderwerp"><input value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} /></Field>}
          <Field label="Bericht"><textarea rows={7} value={mail.body} onChange={(e) => setMail({ ...mail, body: e.target.value })} /></Field>
          {!("from_phone" in mail) && <div className="row small muted">Voorbeelden:
            <button className="btn sm" onClick={() => setMail({ from_email: "inkoop@demo-bedrijf.example.nl", from_name: "Demo Bedrijf", subject: "Offerte kantoorschoonmaak", body: "Goedemiddag, wij zoeken een schoonmaakbedrijf voor ons kantoor in Zeist van ongeveer 450 m2, 3 keer per week. Kunt u een offerte sturen?" })}>Offerteaanvraag</button>
            <button className="btn sm" onClick={() => setMail({ from_email: "info@vandijk-accountants.example.nl", from_name: "S. van Dijk", subject: "Klacht toiletten", body: "De toiletten waren gisteren weer niet schoon en de zeep was op. Dit is al de tweede keer." })}>Klacht</button>
            <button className="btn sm" onClick={() => setMail({ from_email: "office@intl.example.com", from_name: "J. Smith", subject: "URGENT water leak", body: "Hello, there is an urgent water leak in our office, can you send someone today?" })}>Spoed (EN)</button>
          </div>}
          <button className="btn primary" style={{ marginTop: 10 }} disabled={!mail.body || !(mail.from_phone || (mail.from_email && mail.subject))} onClick={ingest}>Verwerken</button>
        </Modal>
      )}
    </>
  );
}
