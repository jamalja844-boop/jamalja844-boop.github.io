// Dashboard (alleen echte cijfers), berichten/wachtrij en rapportages.
import { useState } from "react";
import { api, download } from "../common/api";
import { useAuth } from "../common/auth";
import { fmtDate, fmtDateTime } from "../common/format";
import { Badge, BarChart, DataTable, ErrorBox, Loading, Modal, PeriodPicker, PeriodValue, Stat, errMsg, navigate, periodBounds, periodQuery, sum, useApi, useToast } from "../common/ui";
import { today } from "../common/format";

const MSG: Record<string, [string, any]> = { wachtrij: ["Wachtrij", "blue"], bezig: ["Bezig", "blue"], uitgesteld: ["Opnieuw proberen", "amber"], verzonden: ["Verzonden", "green"],
  mislukt: ["Mislukt", "red"], bounce: ["Bounce", "red"], onderdrukt: ["Onderdrukt", "amber"], geannuleerd: ["Geannuleerd", undefined] };
export const MsgBadge = ({ s }: { s: string }) => <Badge color={MSG[s]?.[1]}>{MSG[s]?.[0] || s}</Badge>;
const KINDS: [string, string][] = [["verzonden", "Verzonden"], ["uitgesteld", "Tijdelijke fouten"], ["mislukt", "Mislukt"], ["bounce", "Hard bounces"], ["onderdrukt", "Onderdrukt"], ["afgemeld", "Afmeldingen"]];

export function Dashboard() {
  const [p, setP] = useState<PeriodValue>({ kind: "maand", ref: today() });
  const [a, b] = periodBounds(p);
  const d = useApi(() => api(`/api/dashboard?start=${a}&end=${b}`), [a, b]);
  if (d.loading && !d.data) return <Loading />;
  if (d.error) return <ErrorBox error={d.error} />;
  const st = d.data.periode, t = st.totaal, q = d.data.wachtrij;
  return <div className="stack">
    <div className="page-head"><h1>Dashboard</h1><PeriodPicker value={p} onChange={setP} /></div>
    <div className="stats">
      <Stat icon="✉" label="Verzonden" value={t.verzonden} sub="geaccepteerd door de SMTP-server" />
      <Stat icon="⏳" label="In wachtrij nu" value={(q.wachtrij || 0) + (q.uitgesteld || 0) + (q.bezig || 0)} sub={q.uitgesteld ? `${q.uitgesteld} na tijdelijke fout` : "—"} />
      <Stat icon="⚠" label="Mislukt" value={t.mislukt} sub={`${t.bounce} hard bounces`} />
      <Stat icon="🚫" label="Onderdrukt" value={t.onderdrukt} sub="niet verzonden: afgemeld/geblokkeerd" />
      <Stat icon="👋" label="Afmeldingen" value={t.afgemeld} />
      <Stat icon="✅" label="Wacht op goedkeuring" value={d.data.wacht_op_goedkeuring} sub={`${d.data.lopende_campagnes} campagne(s) lopen`} />
    </div>
    <div className="muted small">{st.let_op}</div>
    <div className="grid g2">
      <div className="card"><BarChart title="Per dag" labels={st.per_dag.map((x: any) => fmtDate(x.datum).slice(0, 5))}
        series={[{ name: "Verzonden", values: st.per_dag.map((x: any) => x.verzonden) }, { name: "Mislukt", values: st.per_dag.map((x: any) => x.mislukt + x.bounce) }]} /></div>
      <div className="card stack"><h3>Accounts (rollend uur / 24 uur)</h3>
        {d.data.accounts.length === 0 && <div className="muted small">Nog geen account. <a href="/accounts" onClick={(e) => { e.preventDefault(); navigate("/accounts"); }}>Account toevoegen</a></div>}
        {d.data.accounts.map((x: any) => <div key={x.id} className="row between small"><span><b>{x.name}</b> {!x.actief && <Badge>uit</Badge>} {x.laatste_test_ok === false && <Badge color="red">test mislukt</Badge>}</span>
          <span>{x.gebruik.uur}/{x.limit_hour} per uur · {x.gebruik.dag}/{x.limit_day} per dag</span></div>)}
        <h3>Domeinen</h3>
        {d.data.domeinen.length === 0 && <div className="muted small">Nog geen domein.</div>}
        {d.data.domeinen.map((x: any) => <div key={x.domain} className="row between small"><b>{x.domain}</b><span>
          {(["spf", "dkim", "dmarc"] as const).map((k) => <Badge key={k} color={x.controle[k] == null ? undefined : x.controle[k] ? "green" : "red"}>{k.toUpperCase()}</Badge>)}
          {x.dkim_sign ? <Badge color="blue">ondertekend</Badge> : null}</span></div>)}
      </div>
    </div>
    <div className="card"><h3>Recente fouten</h3>
      <DataTable search={false} rows={d.data.recente_fouten} onRow={() => navigate("/berichten?status=mislukt")} empty="Geen fouten." cols={[
        { key: "created_at", label: "Tijd", render: (m) => fmtDateTime(m.created_at) }, { key: "to_email", label: "Aan" }, { key: "subject", label: "Onderwerp" },
        { key: "status", label: "Status", render: (m) => <MsgBadge s={m.status} /> }, { key: "last_error", label: "Melding" }]} /></div>
    <div className="card"><h3>Per account</h3><DataTable search={false} rows={st.per_account} rowKey={(r) => r.account} cols={[{ key: "account", label: "Account" },
      ...KINDS.map(([k, l]) => ({ key: k, label: l, num: true, total: (rs: any[]) => sum(rs, (r) => r[k]) }))]} /></div>
  </div>;
}

export function Messages() {
  const { can } = useAuth();
  const toast = useToast();
  const init = new URLSearchParams(location.search);
  const [status, setStatus] = useState(init.get("status") || "");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<any>(null);
  const r = useApi(() => api(`/api/messages?status=${status}&q=${encodeURIComponent(q)}&page=${page}`), [status, q, page]);
  const run = async () => { try { const x = await api("/api/queue/run", { body: {} }); toast(x.bezig ? "Er loopt al een verzendronde" : `Verzonden: ${x.verzonden}, opnieuw later: ${x.uitgesteld}, mislukt: ${x.mislukt}, wacht op limiet: ${x.wacht_op_limiet}`, "ok"); r.reload(); } catch (e) { toast(errMsg(e), "error"); } };
  const act = async (m: any, what: string) => { try { await api(`/api/messages/${m.id}/${what}`, { body: {} }); setOpen(null); r.reload(); } catch (e) { toast(errMsg(e), "error"); } };
  const show = async (m: any) => setOpen(await api(`/api/messages/${m.id}`));
  return <div className="stack">
    <div className="page-head"><h1>Berichten</h1>{can("berichten") && <button onClick={run}>▶ Wachtrij nu verwerken</button>}</div>
    <div className="row"><select style={{ width: "auto" }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Alle statussen</option>
      {Object.entries(MSG).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
      <input style={{ maxWidth: 280 }} placeholder="Zoek op adres, onderwerp of referentie" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
    {!r.data ? <Loading /> : <div className="card stack">
      <DataTable search={false} rows={r.data.berichten} onRow={show} cols={[
        { key: "created_at", label: "Aangemaakt", render: (m) => fmtDateTime(m.created_at) }, { key: "to_email", label: "Aan" }, { key: "subject", label: "Onderwerp" },
        { key: "transactional", label: "Soort", render: (m) => m.transactional ? "Transactioneel" : "Campagne" }, { key: "ref", label: "Referentie" },
        { key: "status", label: "Status", render: (m) => <MsgBadge s={m.status} /> }, { key: "attempts", label: "Pogingen", num: true },
        { key: "sent_at", label: "Verzonden", render: (m) => fmtDateTime(m.sent_at) }]} />
      <div className="row"><span className="muted small">{r.data.totaal} berichten</span><button disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
        <span className="small">{page}</span><button disabled={page * 50 >= r.data.totaal} onClick={() => setPage(page + 1)}>›</button></div>
    </div>}
    {open && <Modal title={open.subject} onClose={() => setOpen(null)} wide>
      <div className="stack small">
        <div><b>Aan:</b> {open.to_name} &lt;{open.to_email}&gt; · <b>Status:</b> <MsgBadge s={open.status} /> · <b>Pogingen:</b> {open.attempts}</div>
        {open.smtp_response && <div><b>Antwoord server:</b> {open.smtp_response}</div>}
        {open.last_error && <div className="alert amber">{open.last_error}</div>}
        {open.message_id && <div className="muted">Message-ID: {open.message_id}</div>}
        <h4>Gebeurtenissen</h4>
        {open.gebeurtenissen.map((e: any) => <div key={e.id}>{fmtDateTime(e.ts)} — <b>{e.kind}</b> {e.detail}</div>)}
        {open.html ? <iframe title="Inhoud" sandbox="" srcDoc={open.html} style={{ width: "100%", height: 420, border: "1px solid #d0d7e2" }} />
          : <div className="muted">Inhoud niet (meer) bewaard (bewaartermijn).</div>}
        <div className="row">{can("berichten") && open.status === "mislukt" && !open.bounced && <button onClick={() => act(open, "retry")}>Opnieuw proberen</button>}
          {can("berichten") && ["wachtrij", "uitgesteld"].includes(open.status) && <button className="danger" onClick={() => act(open, "cancel")}>Annuleren</button>}</div>
      </div>
    </Modal>}
  </div>;
}

export function Reports() {
  const [p, setP] = useState<PeriodValue>({ kind: "maand", ref: today() });
  const qs = periodQuery(p);
  const r = useApi(() => api(`/api/reports/sending?${qs}`), [qs]);
  return <div className="stack">
    <div className="page-head"><h1>Rapportages</h1><div className="row"><PeriodPicker value={p} onChange={setP} />
      <button onClick={() => download(`/api/reports/sending?${qs}&fmt=pdf`, "verzendrapport.pdf", true)}>PDF</button>
      <button onClick={() => download(`/api/reports/sending?${qs}&fmt=xlsx`, "verzendrapport.xlsx")}>Excel</button></div></div>
    {!r.data ? <Loading /> : <>
      <div className="card"><b>{r.data.label}</b> · <span className="muted small">{r.data.let_op}</span></div>
      {[["Per dag", "per_dag", "datum"], ["Per account", "per_account", "account"], ["Per campagne", "per_campagne", "campagne"]].map(([title, key, first]) =>
        <div className="card" key={key}><h3>{title}</h3><DataTable search={false} rows={r.data[key]} rowKey={(x) => x[first]} cols={[
          { key: first, label: first === "datum" ? "Datum" : first === "account" ? "Account" : "Campagne", render: first === "datum" ? (x: any) => fmtDate(x.datum) : undefined },
          ...KINDS.map(([k, l]) => ({ key: k, label: l, num: true, total: (rs: any[]) => sum(rs, (x) => x[k]) }))]} /></div>)}
    </>}
  </div>;
}
