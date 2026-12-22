// Contacten, lijsten, import (CSV/Excel met ontdubbeling), toestemmingsregistratie en onderdrukkingslijst.
import { useState } from "react";
import { api, download } from "../common/api";
import { useAuth } from "../common/auth";
import { fmtDateTime } from "../common/format";
import { Badge, Confirm, DataTable, ErrorBox, Field, Loading, Modal, Tabs, errMsg, useApi, useToast } from "../common/ui";

const BASIS: Record<string, string> = { toestemming: "Toestemming (opt-in)", klant: "Bestaande klant", geen: "Geen (alleen transactioneel)" };
const STATUS: Record<string, [string, any]> = { actief: ["Actief", "green"], wacht_op_bevestiging: ["Wacht op bevestiging", "amber"], afgemeld: ["Afgemeld", "red"], bounce: ["Onbestelbaar", "red"] };

export function Contacts() {
  const [tab, setTab] = useState("contacten");
  return <div className="stack">
    <div className="page-head"><h1>Contacten</h1></div>
    <Tabs tabs={[["contacten", "Contacten"], ["lijsten", "Lijsten"], ["import", "Importeren"], ["onderdrukt", "Onderdrukkingslijst"]]} value={tab} onChange={setTab} />
    {tab === "contacten" && <ContactList />}
    {tab === "lijsten" && <Lists />}
    {tab === "import" && <ImportWizard onDone={() => setTab("contacten")} />}
    {tab === "onderdrukt" && <Suppressions />}
  </div>;
}

function ContactList() {
  const { can } = useAuth();
  const [q, setQ] = useState("");
  const [lst, setLst] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<any>(null);
  const lists = useApi(() => api<any[]>("/api/lists"));
  const r = useApi(() => api(`/api/contacts?q=${encodeURIComponent(q)}&page=${page}${lst ? `&list_id=${lst}` : ""}${status ? `&status=${status}` : ""}`), [q, lst, status, page]);
  const pages = r.data ? Math.max(1, Math.ceil(r.data.totaal / r.data.per_pagina)) : 1;
  return <div className="card stack">
    <div className="row between">
      <div className="row">
        <input style={{ maxWidth: 260 }} placeholder="Zoek op naam, e-mail of bedrijf" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select style={{ width: "auto" }} value={lst} onChange={(e) => { setLst(e.target.value); setPage(1); }}><option value="">Alle lijsten</option>{lists.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
        <select style={{ width: "auto" }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Alle statussen</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div className="row">
        {can("contacten") && <button onClick={() => download(`/api/contacts-export.csv${lst ? `?list_id=${lst}` : ""}`, "contacten.csv")}>⬇ CSV</button>}
        {can("contacten") && <button className="primary" onClick={() => setEdit({ email: "", first_name: "", last_name: "", company: "", basis: "geen", consent_source: "", consent_text: "", note: "", lijsten: [] })}>+ Contact</button>}
      </div>
    </div>
    {r.loading && !r.data ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : <>
      <DataTable search={false} rows={r.data.contacten} onRow={can("contacten") ? setEdit : undefined} cols={[
        { key: "email", label: "E-mail" }, { key: "naam", label: "Naam", render: (c) => `${c.first_name} ${c.last_name}`.trim() }, { key: "company", label: "Bedrijf" },
        { key: "basis", label: "Grondslag", render: (c) => BASIS[c.basis] }, { key: "status", label: "Status", render: (c) => <Badge color={STATUS[c.status]?.[1]}>{STATUS[c.status]?.[0]}</Badge> },
        { key: "onderdrukt", label: "", render: (c) => c.onderdrukt ? <Badge color="red">onderdrukt</Badge> : "" },
        { key: "consent_at", label: "Grondslag sinds", render: (c) => fmtDateTime(c.consent_at) }]} />
      <div className="row"><span className="muted small">{r.data.totaal} contacten</span>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button><span className="small">{page} / {pages}</span><button disabled={page >= pages} onClick={() => setPage(page + 1)}>›</button></div>
    </>}
    {edit && <ContactForm c={edit} lists={lists.data || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); r.reload(); lists.reload(); }} />}
  </div>;
}

function ContactForm({ c, lists, onClose, onSaved }: { c: any; lists: any[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ ...c, list_ids: c.lijsten || [] });
  const [ask, setAsk] = useState<string | null>(null);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    try { c.id ? await api(`/api/contacts/${c.id}`, { method: "PUT", body: f }) : await api("/api/contacts", { body: f }); toast("Opgeslagen", "ok"); onSaved(); }
    catch (e) { toast(errMsg(e), "error"); }
  };
  const doAct = async () => {
    try {
      if (ask === "afmelden") await api(`/api/contacts/${c.id}/unsubscribe`, { body: {} });
      if (ask === "verwijderen") await api(`/api/contacts/${c.id}`, { method: "DELETE" });
      toast("Gelukt", "ok"); onSaved();
    } catch (e) { toast(errMsg(e), "error"); }
  };
  return <Modal title={c.id ? c.email : "Nieuw contact"} onClose={onClose} wide>
    <div className="form">
      <Field label="E-mail"><input value={f.email} disabled={!!c.id} onChange={set("email")} /></Field>
      <Field label="Bedrijf"><input value={f.company} onChange={set("company")} /></Field>
      <Field label="Voornaam"><input value={f.first_name} onChange={set("first_name")} /></Field>
      <Field label="Achternaam"><input value={f.last_name} onChange={set("last_name")} /></Field>
      <Field label="Grondslag voor nieuwsbrieven/campagnes"><select value={f.basis} onChange={set("basis")}>{Object.entries(BASIS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Bron (verplicht bij toestemming/klant)"><input value={f.consent_source} onChange={set("consent_source")} placeholder="bv. offerteformulier 12-03-2026" /></Field>
      <Field label="Toestemmingstekst / toelichting" full><textarea rows={2} value={f.consent_text} onChange={set("consent_text")} /></Field>
      <Field label="Lijsten" full><div className="row">{lists.map((l) => <label key={l.id} className="row small" style={{ gap: 4 }}>
        <input type="checkbox" style={{ width: "auto" }} checked={f.list_ids.includes(l.id)} onChange={(e) => setF({ ...f, list_ids: e.target.checked ? [...f.list_ids, l.id] : f.list_ids.filter((x: number) => x !== l.id) })} />{l.name}</label>)}</div></Field>
      <Field label="Notitie" full><textarea rows={2} value={f.note} onChange={set("note")} /></Field>
    </div>
    <div className="muted small">'Bestaande klant': alleen voor eigen, vergelijkbare diensten en met afmeldmogelijkheid (Telecommunicatiewet art. 11.7). Bij twijfel: vraag toestemming.</div>
    {c.status === "afgemeld" && <div className="alert amber small">Dit contact heeft zich afgemeld{c.unsubscribed_at ? ` op ${fmtDateTime(c.unsubscribed_at)}` : ""}. Alleen het contact zelf kan zich opnieuw aanmelden (met bevestiging per e-mail).</div>}
    <div className="row between" style={{ marginTop: 12 }}>
      <div className="row">{c.id && <>
        <button onClick={() => download(`/api/contacts/${c.id}/export`, `contact-${c.id}.json`)}>AVG-inzage (export)</button>
        {c.status !== "afgemeld" && <button onClick={() => setAsk("afmelden")}>Afmelding registreren</button>}
        <button className="danger" onClick={() => setAsk("verwijderen")}>Verwijderen (AVG)</button></>}</div>
      <button className="primary" onClick={save}>Opslaan</button>
    </div>
    {ask && <Confirm danger text={ask === "afmelden" ? "Afmelding registreren? Het contact ontvangt daarna geen campagnes meer." :
      "Contact verwijderen? Gegevens en berichtinhoud worden gewist. Een afmelding blijft (alleen het e-mailadres) op de onderdrukkingslijst."} onYes={doAct} onNo={() => setAsk(null)} />}
  </Modal>;
}

function Lists() {
  const { can } = useAuth();
  const toast = useToast();
  const r = useApi(() => api<any[]>("/api/lists"));
  const [name, setName] = useState("");
  const [del, setDel] = useState<any>(null);
  const add = async () => { try { await api("/api/lists", { body: { name } }); setName(""); r.reload(); } catch (e) { toast(errMsg(e), "error"); } };
  return <div className="card stack">
    {can("contacten") && <div className="row"><input style={{ maxWidth: 300 }} placeholder="Naam nieuwe lijst" value={name} onChange={(e) => setName(e.target.value)} /><button className="primary" disabled={!name.trim()} onClick={add}>+ Lijst</button></div>}
    {r.data && <DataTable rows={r.data} cols={[{ key: "name", label: "Lijst" }, { key: "leden", label: "Leden", num: true },
      { key: "bereikbaar", label: "Bereikbaar voor campagnes", num: true }, { key: "created_at", label: "Aangemaakt", render: (l) => fmtDateTime(l.created_at) },
      { key: "acties", label: "", render: (l) => can("contacten") ? <button className="ghost" onClick={() => setDel(l)}>Verwijderen</button> : "" }]} />}
    <div className="muted small">'Bereikbaar' = actief, niet afgemeld, met grondslag toestemming of klant.</div>
    {del && <Confirm danger text={`Lijst "${del.name}" verwijderen? De contacten zelf blijven bestaan.`} onYes={async () => { await api(`/api/lists/${del.id}`, { method: "DELETE" }); setDel(null); r.reload(); }} onNo={() => setDel(null)} />}
  </div>;
}

function ImportWizard({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const lists = useApi(() => api<any[]>("/api/lists"));
  const [file, setFile] = useState<File | null>(null);
  const [pv, setPv] = useState<any>(null);
  const [map, setMap] = useState<Record<string, any>>({});
  const [opt, setOpt] = useState({ list_id: "", basis: "geen", source: "", confirmed: false, overwrite: false });
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File) => {
    setFile(f); setRes(null);
    const fd = new FormData(); fd.append("file", f);
    try { const p = await api("/api/contacts/import/preview", { form: fd }); setPv(p); setMap(p.voorstel); } catch (e) { toast(errMsg(e), "error"); setPv(null); }
  };
  const run = async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file); fd.append("mapping", JSON.stringify(map)); fd.append("basis", opt.basis); fd.append("source", opt.source);
    fd.append("confirmed", String(opt.confirmed)); fd.append("overwrite", String(opt.overwrite));
    if (opt.list_id) fd.append("list_id", opt.list_id);
    setBusy(true);
    try { setRes(await api("/api/contacts/import", { form: fd })); toast("Import voltooid", "ok"); } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  const colSel = (k: string, label: string) => <Field label={label}><select value={map[k] ?? ""} onChange={(e) => setMap({ ...map, [k]: e.target.value === "" ? undefined : Number(e.target.value) })}>
    <option value="">— niet importeren —</option>{pv.kolommen.map((h: string, i: number) => <option key={i} value={i}>{h}</option>)}</select></Field>;
  return <div className="card stack">
    <div className="muted small">CSV (puntkomma of komma) of Excel (.xlsx), eerste rij met kolomnamen. Het bestand wordt niet bewaard. Dubbele adressen worden samengevoegd;
      afgemelde contacten worden nooit opnieuw aangemeld.</div>
    <input type="file" accept=".csv,.xlsx,text/csv" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
    {pv && <>
      <div className="small"><b>{pv.regels}</b> regels gevonden. Voorbeeld:</div>
      <div className="table-wrap"><table className="data"><thead><tr>{pv.kolommen.map((h: string, i: number) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{pv.voorbeeld.slice(0, 5).map((row: string[], i: number) => <tr key={i}>{row.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
      <div className="form">
        {colSel("email", "Kolom e-mailadres *")}{colSel("first_name", "Kolom voornaam")}{colSel("last_name", "Kolom achternaam")}{colSel("company", "Kolom bedrijf")}
        <Field label="Toevoegen aan lijst"><select value={opt.list_id} onChange={(e) => setOpt({ ...opt, list_id: e.target.value })}><option value="">Geen lijst</option>{lists.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
        <Field label="Grondslag"><select value={opt.basis} onChange={(e) => setOpt({ ...opt, basis: e.target.value })}>{Object.entries(BASIS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {opt.basis !== "geen" && <>
          <Field label="Bron van de toestemming / klantrelatie *" full><input value={opt.source} onChange={(e) => setOpt({ ...opt, source: e.target.value })} placeholder="bv. inschrijvingen beurs maart 2026" /></Field>
          <label className="row small full" style={{ gap: 6 }}><input type="checkbox" style={{ width: "auto" }} checked={opt.confirmed} onChange={(e) => setOpt({ ...opt, confirmed: e.target.checked })} />
            Ik verklaar dat voor alle adressen in dit bestand deze grondslag aantoonbaar aanwezig is (AVG / Telecommunicatiewet). Dit wordt per contact vastgelegd.</label></>}
        <label className="row small full" style={{ gap: 6 }}><input type="checkbox" style={{ width: "auto" }} checked={opt.overwrite} onChange={(e) => setOpt({ ...opt, overwrite: e.target.checked })} />
          Bestaande namen/bedrijf overschrijven (anders alleen lege velden aanvullen)</label>
      </div>
      <button className="primary" disabled={busy || map.email == null || (opt.basis !== "geen" && (!opt.confirmed || !opt.source.trim()))} onClick={run}>Importeren</button>
    </>}
    {res && <div className="alert green small">
      Nieuw: <b>{res.nieuw}</b> · bijgewerkt: {res.bijgewerkt} · ongewijzigd: {res.ongewijzigd} · dubbel in bestand: {res.dubbel_in_bestand} · ongeldig: {res.ongeldig} ·
      afgemeld (blijft afgemeld): {res.afgemeld_blijft_afgemeld} · op onderdrukkingslijst: {res.onderdrukt} · aan lijst toegevoegd: {res.aan_lijst_toegevoegd}
      {res.ongeldige_regels?.length > 0 && <div>Ongeldig: {res.ongeldige_regels.map((x: any) => `regel ${x.regel} (${x.waarde || "leeg"})`).join(", ")}</div>}
      <div><button onClick={onDone}>Naar contacten</button></div></div>}
  </div>;
}

function Suppressions() {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [email, setEmail] = useState("");
  const r = useApi(() => api<any[]>(`/api/suppressions?q=${encodeURIComponent(q)}`), [q]);
  const add = async () => { try { await api("/api/suppressions", { body: { email, detail: "handmatig toegevoegd" } }); setEmail(""); r.reload(); } catch (e) { toast(errMsg(e), "error"); } };
  const remove = async (s: any) => { try { await api(`/api/suppressions/${s.id}`, { method: "DELETE" }); r.reload(); } catch (e) { toast(errMsg(e), "error"); } };
  const REASON: Record<string, string> = { afgemeld: "Afgemeld", hard_bounce: "Hard bounce", klacht: "Klacht", handmatig: "Handmatig" };
  return <div className="card stack">
    <div className="muted small">Naar deze adressen wordt niet verzonden. Afmeldingen gelden voor campagnes; hard bounces, klachten en handmatige blokkades voor alle berichten.</div>
    <div className="row"><input style={{ maxWidth: 260 }} placeholder="Zoeken" value={q} onChange={(e) => setQ(e.target.value)} />
      {can("contacten") && <><input style={{ maxWidth: 260 }} placeholder="adres@voorbeeld.nl" value={email} onChange={(e) => setEmail(e.target.value)} /><button disabled={!email} onClick={add}>+ Blokkeren</button></>}</div>
    {r.data && <DataTable search={false} rows={r.data} cols={[{ key: "email", label: "E-mail" }, { key: "reason", label: "Reden", render: (s) => REASON[s.reason] || s.reason },
      { key: "detail", label: "Toelichting" }, { key: "created_at", label: "Sinds", render: (s) => fmtDateTime(s.created_at) },
      { key: "x", label: "", render: (s) => can("contacten") && s.reason !== "afgemeld" ? <button className="ghost" onClick={() => remove(s)}>Opheffen</button> : "" }]} />}
  </div>;
}
