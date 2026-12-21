// SMTP-accounts, afzenderdomeinen (DKIM/SPF/DMARC) en webhooks.
import { useState } from "react";
import { api } from "../common/api";
import { useAuth } from "../common/auth";
import { fmtDateTime } from "../common/format";
import { Badge, Confirm, DataTable, Field, Loading, Modal, errMsg, useApi, useToast } from "../common/ui";

const EMPTY_ACC = { name: "", host: "", port: 587, security: "starttls", username: "", password: "", from_email: "", from_name: "Clean Schoonmaakbedrijf B.V.",
  reply_to: "", return_path: "", limit_hour: 100, limit_day: 500, purpose: "beide", active: true, note: "" };

export function Accounts() {
  const { can, user } = useAuth();
  const toast = useToast();
  const r = useApi(() => api<any[]>("/api/accounts"));
  const [edit, setEdit] = useState<any>(null);
  const [testTo, setTestTo] = useState(user?.email || "");
  const [busy, setBusy] = useState<number | null>(null);
  const test = async (a: any, mail: boolean) => {
    setBusy(a.id);
    try {
      const x = mail ? await api(`/api/accounts/${a.id}/testmail`, { body: { to: testTo } }) : await api(`/api/accounts/${a.id}/test`, { body: {} });
      toast(x.ok ? (mail ? `Testmail verzonden naar ${testTo}` : x.melding) : x.melding, x.ok ? "ok" : "error"); r.reload();
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(null); }
  };
  return <div className="stack">
    <div className="page-head"><h1>SMTP-accounts</h1>{can("accounts") && <button className="primary" onClick={() => setEdit(EMPTY_ACC)}>+ Account</button>}</div>
    <div className="alert small">Gebruik alleen accounts waarmee u volgens de voorwaarden van uw provider deze berichten mag versturen. Elk bericht blijft bij zijn eigen account;
      limieten worden niet omzeild door te wisselen. Wachtwoorden worden versleuteld opgeslagen.</div>
    {can("accounts") && <div className="row"><span className="small">Testmail naar</span><input style={{ maxWidth: 280 }} value={testTo} onChange={(e) => setTestTo(e.target.value)} /></div>}
    {!r.data ? <Loading /> : <div className="card"><DataTable rows={r.data} cols={[
      { key: "name", label: "Naam" }, { key: "host", label: "Server", render: (a) => `${a.host}:${a.port} (${a.security})` },
      { key: "from_email", label: "Afzender", render: (a) => `${a.from_name} <${a.from_email}>` }, { key: "purpose", label: "Gebruik" },
      { key: "gebruik", label: "Gebruik uur / dag", render: (a) => `${a.gebruik.uur}/${a.limit_hour} · ${a.gebruik.dag}/${a.limit_day}` },
      { key: "last_test_ok", label: "Laatste test", render: (a) => a.last_test_at ? <Badge color={a.last_test_ok ? "green" : "red"}>{a.last_test_ok ? "OK" : "Fout"} {fmtDateTime(a.last_test_at)}</Badge> : "—" },
      { key: "active", label: "Actief", render: (a) => a.active ? "Ja" : "Nee" },
      { key: "x", label: "", render: (a) => can("accounts") ? <div className="row" style={{ gap: 4 }}>
        <button disabled={busy === a.id} onClick={() => test(a, false)}>Verbinding testen</button>
        <button disabled={busy === a.id || !testTo} onClick={() => test(a, true)}>Testmail</button>
        <button onClick={() => setEdit({ ...a, password: "" })}>Bewerken</button></div> : "" }]} />
      {r.data.find((a) => a.last_test_msg) && <div className="muted small">{r.data.filter((a) => a.last_test_msg).map((a) => <div key={a.id}><b>{a.name}:</b> {a.last_test_msg}</div>)}</div>}
    </div>}
    {edit && <AccountForm a={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); r.reload(); }} />}
  </div>;
}

function AccountForm({ a, onClose, onSaved }: { a: any; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<any>({ ...a });
  const [del, setDel] = useState(false);
  const set = (k: string, num = false) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : num ? Number(e.target.value) : e.target.value });
  const body = () => Object.fromEntries(Object.keys(EMPTY_ACC).map((k) => [k, f[k]]));
  const save = async () => {
    try { a.id ? await api(`/api/accounts/${a.id}`, { method: "PUT", body: body() }) : await api("/api/accounts", { body: body() }); toast("Opgeslagen", "ok"); onSaved(); }
    catch (e) { toast(errMsg(e), "error"); }
  };
  return <Modal title={a.id ? `Account ${a.name}` : "Nieuw SMTP-account"} onClose={onClose} wide>
    <div className="form">
      <Field label="Naam"><input value={f.name} onChange={set("name")} /></Field>
      <Field label="Gebruik"><select value={f.purpose} onChange={set("purpose")}><option value="beide">Transactioneel en nieuwsbrieven</option><option value="transactioneel">Alleen transactioneel (rapporten, facturen)</option><option value="nieuwsbrief">Alleen nieuwsbrieven/campagnes</option></select></Field>
      <Field label="SMTP-server"><input value={f.host} onChange={set("host")} placeholder="mail.uwdomein.nl" /></Field>
      <Field label="Beveiliging"><select value={f.security} onChange={(e) => setF({ ...f, security: e.target.value, port: e.target.value === "ssl" ? 465 : e.target.value === "starttls" ? 587 : 25 })}>
        <option value="starttls">STARTTLS (poort 587)</option><option value="ssl">SSL/TLS (poort 465)</option><option value="geen">Geen (alleen lokaal netwerk)</option></select></Field>
      <Field label="Poort"><input type="number" value={f.port} onChange={set("port", true)} /></Field>
      <Field label="Gebruikersnaam"><input value={f.username} onChange={set("username")} autoComplete="off" /></Field>
      <Field label={a.id ? "Wachtwoord (leeg = ongewijzigd)" : "Wachtwoord"}><input type="password" value={f.password} onChange={set("password")} autoComplete="new-password" /></Field>
      <Field label="Afzenderadres"><input value={f.from_email} onChange={set("from_email")} /></Field>
      <Field label="Afzendernaam"><input value={f.from_name} onChange={set("from_name")} /></Field>
      <Field label="Antwoordadres (optioneel)"><input value={f.reply_to} onChange={set("reply_to")} /></Field>
      <Field label="Bounce-adres / Return-Path (optioneel)">
        <input value={f.return_path} onChange={set("return_path")} placeholder="leeg = afzenderadres" /></Field>
      <Field label="Maximaal per uur"><input type="number" value={f.limit_hour} onChange={set("limit_hour", true)} /></Field>
      <Field label="Maximaal per dag"><input type="number" value={f.limit_day} onChange={set("limit_day", true)} /></Field>
      <label className="row small"><input type="checkbox" style={{ width: "auto" }} checked={f.active} onChange={set("active")} /> Actief</label>
      <Field label="Notitie" full><input value={f.note} onChange={set("note")} placeholder="bv. limieten volgens provider: 500/dag" /></Field>
    </div>
    <div className="muted small">Stel de limieten in volgens de voorwaarden van uw provider. Gebruik een afzenderadres op een domein waarvoor SPF/DKIM/DMARC klopt (zie Domeinen).</div>
    <div className="row between" style={{ marginTop: 12 }}>{a.id ? <button className="danger" onClick={() => setDel(true)}>Verwijderen</button> : <span />}<button className="primary" onClick={save}>Opslaan</button></div>
    {del && <Confirm danger text="Account verwijderen?" onYes={async () => { try { await api(`/api/accounts/${a.id}`, { method: "DELETE" }); onSaved(); } catch (e) { toast(errMsg(e), "error"); setDel(false); } }} onNo={() => setDel(false)} />}
  </Modal>;
}

const OK = ({ v }: { v: any }) => v == null ? <Badge>niet gecontroleerd</Badge> : <Badge color={v ? "green" : "red"}>{v ? "in orde" : "actie nodig"}</Badge>;

export function Domains() {
  const { can } = useAuth();
  const toast = useToast();
  const r = useApi(() => api<any[]>("/api/domains"));
  const [dom, setDom] = useState("");
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<any>(null);
  const call = async (fn: () => Promise<any>, ok?: string) => { setBusy(true); try { await fn(); ok && toast(ok, "ok"); r.reload(); } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); } };
  return <div className="stack">
    <div className="page-head"><h1>Afzenderdomeinen</h1></div>
    <div className="alert small">Voeg uw domein toe, zet de getoonde DNS-records bij uw domeinbeheerder en klik op <b>Controleren</b>. Pas als het DKIM-record klopt kunt u ondertekening aanzetten.
      De controle leest alleen openbare DNS-gegevens.</div>
    {can("domeinen") && <div className="row"><input style={{ maxWidth: 300 }} placeholder="cleanschoonmaakbedrijf.nl" value={dom} onChange={(e) => setDom(e.target.value)} />
      <button className="primary" disabled={!dom || busy} onClick={() => call(() => api("/api/domains", { body: { domain: dom } }).then(() => setDom("")), "Domein toegevoegd, DKIM-sleutel gemaakt")}>+ Domein</button></div>}
    {!r.data ? <Loading /> : r.data.map((d) => {
      const c = d.check_result || {};
      return <div key={d.id} className="card stack">
        <div className="row between"><h3 style={{ margin: 0 }}>{d.domain}</h3><div className="row">
          <button disabled={busy} onClick={() => call(() => api(`/api/domains/${d.id}/check`, { body: {} }))}>Controleren</button>
          {can("domeinen") && <label className="row small"><input type="checkbox" style={{ width: "auto" }} checked={d.dkim_sign}
            onChange={(e) => call(() => api(`/api/domains/${d.id}/sign`, { method: "PUT", body: { dkim_sign: e.target.checked } }))} /> DKIM-ondertekening</label>}
          {can("domeinen") && <button onClick={() => call(() => api(`/api/domains/${d.id}/rotate-dkim`, { body: {} }), "Nieuwe sleutel: pas het DNS-record aan")}>Nieuwe DKIM-sleutel</button>}
          {can("domeinen") && <button className="danger" onClick={() => setDel(d)}>Verwijderen</button>}</div></div>
        {c.fout && <div className="alert red small">{c.fout}</div>}
        <div className="table-wrap"><table className="data"><thead><tr><th>Controle</th><th>Status</th><th>Huidig record</th><th>Advies</th></tr></thead><tbody>
          {(["spf", "dkim", "dmarc", "mx"] as const).map((k) => <tr key={k}><td><b>{k.toUpperCase()}</b></td><td><OK v={c[k]?.ok} /></td>
            <td className="small" style={{ wordBreak: "break-all" }}>{c[k]?.record || "—"}</td><td className="small">{c[k]?.advies || ""}</td></tr>)}
        </tbody></table></div>
        <div className="small"><b>DKIM-record</b> (TXT) op <code>{d.dkim_dns_naam}</code>:</div>
        <textarea readOnly rows={3} value={d.dkim_dns_waarde} style={{ fontFamily: "monospace", fontSize: 12 }} onFocus={(e) => e.target.select()} />
        <div className="muted small">Laatst gecontroleerd: {d.checked_at ? fmtDateTime(d.checked_at) : "nog niet"}</div>
      </div>;
    })}
    {r.data?.length === 0 && <div className="muted">Nog geen domeinen.</div>}
    {del && <Confirm danger text={`Domein ${del.domain} verwijderen? De DKIM-sleutel gaat verloren.`} onYes={() => { call(() => api(`/api/domains/${del.id}`, { method: "DELETE" })); setDel(null); }} onNo={() => setDel(null)} />}
  </div>;
}

export function Webhooks() {
  const { can } = useAuth();
  const toast = useToast();
  const r = useApi(() => api("/api/webhooks"));
  const [edit, setEdit] = useState<any>(null);
  const [log, setLog] = useState<any>(null);
  const save = async () => {
    const b = { name: edit.name, url: edit.url, events: edit.events, secret: edit.secret || null, active: edit.active };
    try { edit.id ? await api(`/api/webhooks/${edit.id}`, { method: "PUT", body: b }) : await api("/api/webhooks", { body: b }); setEdit(null); r.reload(); }
    catch (e) { toast(errMsg(e), "error"); }
  };
  const ping = async (w: any) => { try { const d = await api(`/api/webhooks/${w.id}/ping`, { body: {} }); toast(d.status === "geleverd" ? `Ping geleverd (HTTP ${d.response_code})` : `Mislukt: ${d.error}`, d.status === "geleverd" ? "ok" : "error"); } catch (e) { toast(errMsg(e), "error"); } };
  const showLog = async (w: any) => setLog({ w, rows: await api(`/api/webhooks/${w.id}/deliveries`) });
  if (!r.data) return <Loading />;
  const ev = r.data.gebeurtenissen as Record<string, string>;
  return <div className="stack">
    <div className="page-head"><h1>Webhooks</h1>{can("webhooks") && <button className="primary" onClick={() => setEdit({ name: "", url: "https://", events: ["verzonden", "mislukt", "bounce", "afgemeld"], secret: "", active: true })}>+ Webhook</button>}</div>
    <div className="muted small">Bij elke gebeurtenis stuurt CLEAN SMTP PRO een JSON-bericht (POST). Met een geheim staat in de header <code>X-Clean-Signature</code> een HMAC-SHA256 van
      <code> tijdstempel + "." + body</code> (tijdstempel in <code>X-Clean-Timestamp</code>). Mislukte leveringen worden tot 6 keer herhaald.</div>
    <div className="card"><DataTable rows={r.data.webhooks} cols={[{ key: "name", label: "Naam" }, { key: "url", label: "URL" },
      { key: "events", label: "Gebeurtenissen", render: (w) => w.events.join(", ") }, { key: "active", label: "Actief", render: (w) => w.active ? "Ja" : "Nee" },
      { key: "x", label: "", render: (w) => <div className="row" style={{ gap: 4 }}><button onClick={() => ping(w)}>Ping</button><button onClick={() => showLog(w)}>Leveringen</button>
        {can("webhooks") && <button onClick={() => setEdit({ ...w, secret: "" })}>Bewerken</button>}</div> }]} /></div>
    {edit && <Modal title="Webhook" onClose={() => setEdit(null)}>
      <div className="form">
        <Field label="Naam"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
        <Field label="URL (https)"><input value={edit.url} onChange={(e) => setEdit({ ...edit, url: e.target.value })} /></Field>
        <Field label={edit.id ? "Geheim (leeg = ongewijzigd)" : "Geheim voor handtekening"} full><input value={edit.secret} onChange={(e) => setEdit({ ...edit, secret: e.target.value })} /></Field>
        <Field label="Gebeurtenissen" full><div className="stack">{Object.entries(ev).map(([k, l]) => <label key={k} className="row small"><input type="checkbox" style={{ width: "auto" }} checked={edit.events.includes(k)}
          onChange={(e) => setEdit({ ...edit, events: e.target.checked ? [...edit.events, k] : edit.events.filter((x: string) => x !== k) })} /><b>{k}</b> — {l}</label>)}</div></Field>
        <label className="row small"><input type="checkbox" style={{ width: "auto" }} checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Actief</label>
      </div>
      <div className="row between" style={{ marginTop: 12 }}>{edit.id ? <button className="danger" onClick={async () => { await api(`/api/webhooks/${edit.id}`, { method: "DELETE" }); setEdit(null); r.reload(); }}>Verwijderen</button> : <span />}
        <button className="primary" onClick={save}>Opslaan</button></div>
    </Modal>}
    {log && <Modal title={`Leveringen ${log.w.name}`} onClose={() => setLog(null)} wide>
      <DataTable rows={log.rows} cols={[{ key: "created_at", label: "Tijd", render: (d) => fmtDateTime(d.created_at) }, { key: "event", label: "Gebeurtenis" },
        { key: "status", label: "Status" }, { key: "attempts", label: "Pogingen", num: true }, { key: "response_code", label: "HTTP" }, { key: "error", label: "Fout" }]} />
    </Modal>}
  </div>;
}
