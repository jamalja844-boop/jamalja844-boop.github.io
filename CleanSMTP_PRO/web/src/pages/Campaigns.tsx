// Campagnes (concept -> ter goedkeuring -> goedgekeurd -> verzenden -> verzonden) en sjablonen.
import { useEffect, useState } from "react";
import { api } from "../common/api";
import { useAuth } from "../common/auth";
import { fmtDateTime } from "../common/format";
import { Badge, Confirm, DataTable, ErrorBox, Field, Loading, Modal, errMsg, navigate, useApi, usePath, useToast } from "../common/ui";
import { Block, EmailEditor, Preview } from "./Editor";

export const CAMP_STATUS: Record<string, [string, "green" | "blue" | "red" | "amber" | undefined]> = {
  concept: ["Concept", undefined], ter_goedkeuring: ["Wacht op goedkeuring", "amber"], goedgekeurd: ["Goedgekeurd", "blue"],
  verzenden: ["Wordt verzonden", "blue"], verzonden: ["Verzonden", "green"], geannuleerd: ["Geannuleerd", "red"],
};
const CampBadge = ({ s }: { s: string }) => <Badge color={CAMP_STATUS[s]?.[1]}>{CAMP_STATUS[s]?.[0] || s}</Badge>;

export function Campaigns() {
  const path = usePath().split("?")[0];
  const id = path.split("/")[2];
  if (id) return <CampaignEdit id={id === "nieuw" ? null : Number(id)} />;
  return <CampaignList />;
}

function CampaignList() {
  const { can } = useAuth();
  const r = useApi(() => api<any[]>("/api/campaigns"));
  return (
    <div className="stack">
      <div className="page-head"><h1>Campagnes</h1>{can("campagnes") && <button className="primary" onClick={() => navigate("/campagnes/nieuw")}>+ Nieuwe campagne</button>}</div>
      <div className="alert small">Een campagne wordt pas verzonden na goedkeuring door een gebruiker met het recht <b>goedkeuren</b>. Alleen contacten met grondslag
        <b> toestemming</b> of <b>klant</b> die niet zijn afgemeld ontvangen hem; elke e-mail bevat een afmeldlink en de bedrijfsgegevens.</div>
      {r.loading && !r.data ? <Loading /> : r.error ? <ErrorBox error={r.error} /> : (
        <div className="card"><DataTable rows={r.data!} onRow={(c) => navigate(`/campagnes/${c.id}`)} cols={[
          { key: "name", label: "Naam" }, { key: "subject", label: "Onderwerp" }, { key: "status", label: "Status", render: (c) => <CampBadge s={c.status} /> },
          { key: "lijsten", label: "Lijsten", render: (c) => c.lijsten.join(", ") }, { key: "account", label: "Account" },
          { key: "scheduled_at", label: "Gepland", render: (c) => c.scheduled_at ? fmtDateTime(c.scheduled_at) : "" },
          { key: "recipients", label: "Ontvangers", num: true },
          { key: "verzonden", label: "Verzonden", num: true, render: (c) => c.berichten.verzonden || 0, sortValue: (c) => c.berichten.verzonden || 0 },
          { key: "created_at", label: "Aangemaakt", render: (c) => fmtDateTime(c.created_at) }]} /></div>
      )}
    </div>
  );
}

const EMPTY = { name: "", subject: "", account_id: null, template_id: null, mode: "blokken", blocks: [] as Block[], html: "", text: "", list_ids: [] as number[], attachments: [] as number[], scheduled_at: null as string | null };

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function CampaignEdit({ id }: { id: number | null }) {
  const { can, user } = useAuth();
  const toast = useToast();
  const [c, setC] = useState<any>(id ? null : { ...EMPTY, status: "concept" });
  const [busy, setBusy] = useState(false);
  const [testTo, setTestTo] = useState(user?.email || "");
  const [ask, setAsk] = useState<null | "approve" | "cancel" | "delete">(null);
  const [tplPick, setTplPick] = useState(false);
  const accounts = useApi(() => api<any[]>("/api/accounts/options"));
  const lists = useApi(() => api<any[]>("/api/lists/options"));
  const load = () => id && api(`/api/campaigns/${id}`).then(setC).catch((e) => toast(errMsg(e), "error"));
  useEffect(() => { load(); }, [id]);
  if (!c) return <Loading />;
  const editable = c.status === "concept" && can("campagnes");
  const set = (k: string, v: any) => setC((x: any) => ({ ...x, [k]: v }));
  const body = () => ({ ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, c[k]])), scheduled_at: c.scheduled_at || null });
  const save = async (): Promise<any> => {
    setBusy(true);
    try {
      const r = id ? await api(`/api/campaigns/${id}`, { method: "PUT", body: body() }) : await api("/api/campaigns", { body: body() });
      toast("Opgeslagen", "ok");
      if (!id) navigate(`/campagnes/${r.id}`, true); else load();
      return r;
    } catch (e) { toast(errMsg(e), "error"); return null; } finally { setBusy(false); }
  };
  const act = async (what: string, extra?: any) => {
    setBusy(true);
    try { await api(`/api/campaigns/${id}/${what}`, { body: extra || {} }); load(); toast("Gelukt", "ok"); } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); setAsk(null); }
  };
  const test = async () => {
    if (editable && !(await save())) return;
    setBusy(true);
    try { const r = await api(`/api/campaigns/${id}/test`, { body: { to: testTo } }); toast(r.ok ? `Proefmail verzonden naar ${testTo}` : `Niet verzonden: ${r.melding}`, r.ok ? "ok" : "error"); }
    catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  const uploadAtt = async (f: File) => {
    const fd = new FormData(); fd.append("file", f);
    try { const r = await api("/api/attachments", { form: fd }); setC((x: any) => ({ ...x, attachments: [...x.attachments, r.id], bijlagen: [...(x.bijlagen || []), r] })); }
    catch (e) { toast(errMsg(e), "error"); }
  };
  const useTemplate = async (tid: number) => {
    const t = await api(`/api/templates/${tid}`);
    setC((x: any) => ({ ...x, template_id: t.id, mode: t.mode, blocks: t.blocks, html: t.html, subject: x.subject || t.subject }));
    setTplPick(false);
  };
  const m = c.berichten || {};
  return (
    <div className="stack">
      <div className="page-head">
        <h1>{id ? c.name || "Campagne" : "Nieuwe campagne"} {id && <CampBadge s={c.status} />}</h1>
        <div className="row">
          <button onClick={() => navigate("/campagnes")}>← Terug</button>
          {editable && <button className="primary" disabled={busy} onClick={save}>Opslaan</button>}
          {id && editable && <button className="success" disabled={busy} onClick={async () => { if (await save()) act("submit"); }}>Ter goedkeuring aanbieden</button>}
          {id && c.status === "ter_goedkeuring" && can("goedkeuren") && <>
            <button className="success" disabled={busy} onClick={() => setAsk("approve")}>✓ Goedkeuren{c.scheduled_at ? " en inplannen" : " en verzenden"}</button>
            <button disabled={busy} onClick={() => act("reject", { reden: "" })}>Afkeuren</button></>}
          {id && ["ter_goedkeuring", "goedgekeurd"].includes(c.status) && can("campagnes") && <button disabled={busy} onClick={() => act("withdraw")}>Intrekken (terug naar concept)</button>}
          {id && ["goedgekeurd", "verzenden"].includes(c.status) && can("goedkeuren") && <button className="danger" disabled={busy} onClick={() => setAsk("cancel")}>Verzending stoppen</button>}
          {id && can("campagnes") && <button disabled={busy} onClick={async () => { const r = await api(`/api/campaigns/${id}/duplicate`, { body: {} }); navigate(`/campagnes/${r.id}`); }}>Kopie maken</button>}
          {id && ["concept", "geannuleerd"].includes(c.status) && can("campagnes") && <button className="danger" onClick={() => setAsk("delete")}>Verwijderen</button>}
        </div>
      </div>
      {id && c.status !== "concept" && (
        <div className="stats">
          <div className="stat"><div className="label">Ontvangers</div><div className="value">{c.recipients || c.ontvangers_nu}</div><div className="sub">{c.status === "ter_goedkeuring" || c.status === "goedgekeurd" ? "bij verzending opnieuw bepaald" : ""}</div></div>
          <div className="stat"><div className="label">Verzonden</div><div className="value">{m.verzonden || 0}</div><div className="sub">geaccepteerd door SMTP-server</div></div>
          <div className="stat"><div className="label">In wachtrij</div><div className="value">{(m.wachtrij || 0) + (m.uitgesteld || 0) + (m.bezig || 0)}</div><div className="sub">{m.uitgesteld ? `${m.uitgesteld} na tijdelijke fout` : ""}</div></div>
          <div className="stat"><div className="label">Mislukt / bounce</div><div className="value">{(m.mislukt || 0) + (m.bounce || 0)}</div></div>
          <div className="stat"><div className="label">Geannuleerd / onderdrukt</div><div className="value">{(m.geannuleerd || 0) + (m.onderdrukt || 0)}</div></div>
        </div>
      )}
      {c.approved_by && <div className="alert green small">Goedgekeurd door {c.approved_by} op {fmtDateTime(c.approved_at)}{c.submitted_by ? ` · aangeboden door ${c.submitted_by}` : ""}</div>}
      <div className="card">
        <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="form">
            <Field label="Naam (intern)"><input value={c.name} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Onderwerp"><input value={c.subject} onChange={(e) => set("subject", e.target.value)} placeholder="bv. Voorjaarsactie voor {{voornaam}}" /></Field>
            <Field label="SMTP-account (afzender)"><select value={c.account_id || ""} onChange={(e) => set("account_id", e.target.value ? Number(e.target.value) : null)}>
              <option value="">Kies…</option>{(accounts.data || []).filter((a) => a.purpose !== "transactioneel").map((a) => <option key={a.id} value={a.id}>{a.name} — {a.from_name} &lt;{a.from_email}&gt; (max {a.limit_hour}/uur)</option>)}</select></Field>
            <Field label="Verzenden"><input type="datetime-local" value={toLocalInput(c.scheduled_at)} onChange={(e) => set("scheduled_at", e.target.value ? new Date(e.target.value).toISOString() : null)} />
              <span className="muted small">Leeg = direct na goedkeuring</span></Field>
            <Field label="Lijsten" full><div className="row">{(lists.data || []).map((l) => (
              <label key={l.id} className="row small" style={{ gap: 4 }}><input type="checkbox" style={{ width: "auto" }} checked={c.list_ids.includes(l.id)}
                onChange={(e) => set("list_ids", e.target.checked ? [...c.list_ids, l.id] : c.list_ids.filter((x: number) => x !== l.id))} />
                {l.name} <span className="muted">({l.bereikbaar} van {l.leden} bereikbaar)</span></label>))}
              {lists.data?.length === 0 && <span className="muted small">Maak eerst een lijst bij Contacten.</span>}</div></Field>
            <Field label="Bijlagen (PDF, afbeelding, CSV, XLSX; max 20 MB)" full><div className="row">
              {(c.bijlagen || []).filter((b: any) => c.attachments.includes(b.id)).map((b: any) => <Badge key={b.id}>{b.filename} {editable && <a href="#" onClick={(e) => { e.preventDefault(); set("attachments", c.attachments.filter((x: number) => x !== b.id)); }}>✕</a>}</Badge>)}
              {editable && <input type="file" style={{ width: "auto" }} onChange={(e) => e.target.files?.[0] && uploadAtt(e.target.files[0])} />}</div></Field>
          </div>
        </fieldset>
        {id && c.overgeslagen_nu && <div className="muted small" style={{ marginTop: 8 }}>
          Nu {c.ontvangers_nu} ontvanger(s). Overgeslagen: {Object.entries(c.overgeslagen_nu).filter(([, v]) => (v as number) > 0).map(([k, v]) => `${v} ${k.replace(/_/g, " ")}`).join(", ") || "geen"}.</div>}
      </div>
      <div className="card">
        <div className="row between"><h3 style={{ margin: 0 }}>Inhoud</h3>{editable && <button onClick={() => setTplPick(true)}>Sjabloon gebruiken</button>}</div>
        {editable ? <EmailEditor mode={c.mode} blocks={c.blocks} html={c.html} subject={c.subject} onChange={(v) => setC((x: any) => ({ ...x, ...v }))} />
          : <EmailEditorReadOnly c={c} />}
      </div>
      {id && can("campagnes") && <div className="card row">
        <b>Proefmail</b><input style={{ maxWidth: 300 }} value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="uw e-mailadres" />
        <button disabled={busy || !testTo} onClick={test}>Verstuur proefmail</button>
        <span className="muted small">Gaat alleen naar dit adres, met [TEST] in het onderwerp en fictieve naamvelden.</span>
      </div>}
      {tplPick && <TemplatePick onPick={useTemplate} onClose={() => setTplPick(false)} />}
      {ask === "approve" && <Confirm text={`Campagne "${c.name}" goedkeuren? ${c.scheduled_at ? `Verzending start op ${fmtDateTime(c.scheduled_at)}.` : `Verzending aan ${c.ontvangers_nu} ontvanger(s) start direct.`}`}
        onYes={() => act("approve")} onNo={() => setAsk(null)} />}
      {ask === "cancel" && <Confirm danger text="Verzending stoppen? Berichten die nog niet zijn verzonden worden geannuleerd." onYes={() => act("cancel")} onNo={() => setAsk(null)} />}
      {ask === "delete" && <Confirm danger text="Campagne verwijderen?" onYes={async () => { await api(`/api/campaigns/${id}`, { method: "DELETE" }); navigate("/campagnes"); }} onNo={() => setAsk(null)} />}
    </div>
  );
}

function EmailEditorReadOnly({ c }: { c: any }) {
  return <div className="stack"><div className="muted small">Alleen lezen{c.status === "concept" ? "" : ": trek de campagne in om te wijzigen"}.</div>
    <Preview mode={c.mode} blocks={c.blocks} html={c.html} subject={c.subject} /></div>;
}

function TemplatePick({ onPick, onClose }: { onPick: (id: number) => void; onClose: () => void }) {
  const r = useApi(() => api<any[]>("/api/templates"));
  return <Modal title="Sjabloon kiezen" onClose={onClose}>
    {r.data?.length === 0 && <div className="muted">Nog geen sjablonen. Maak er een bij Sjablonen.</div>}
    <div className="stack">{(r.data || []).map((t) => <button key={t.id} onClick={() => onPick(t.id)} style={{ textAlign: "left" }}><b>{t.name}</b> <span className="muted small">{t.subject}</span></button>)}</div>
  </Modal>;
}

// ------------------------------------------------------------------ sjablonen
export function Templates() {
  const path = usePath().split("?")[0];
  const id = path.split("/")[2];
  if (id) return <TemplateEdit id={id === "nieuw" ? null : Number(id)} />;
  return <TemplateList />;
}

function TemplateList() {
  const { can } = useAuth();
  const r = useApi(() => api<any[]>("/api/templates"));
  return <div className="stack">
    <div className="page-head"><h1>Sjablonen</h1>{can("sjablonen") && <button className="primary" onClick={() => navigate("/sjablonen/nieuw")}>+ Nieuw sjabloon</button>}</div>
    {r.loading && !r.data ? <Loading /> : r.error ? <ErrorBox error={r.error} /> :
      <div className="card"><DataTable rows={r.data!} onRow={(t) => navigate(`/sjablonen/${t.id}`)} cols={[
        { key: "name", label: "Naam" }, { key: "subject", label: "Onderwerp" }, { key: "mode", label: "Type" },
        { key: "updated_by", label: "Gewijzigd door" }, { key: "updated_at", label: "Gewijzigd", render: (t) => fmtDateTime(t.updated_at) }]} /></div>}
  </div>;
}

const STARTER: Block[] = [{ type: "logo", uitlijning: "left" }, { type: "kop", tekst: "Nieuws van Clean Schoonmaakbedrijf", niveau: 1 },
  { type: "tekst", tekst: "Beste {{voornaam}},\n\nHier komt uw bericht." }, { type: "knop", tekst: "Neem contact op", url: "https://www.cleanschoonmaakbedrijf.nl", kleur: "#16A34A", uitlijning: "center" },
  { type: "tekst", tekst: "Met vriendelijke groet,\nClean Schoonmaakbedrijf B.V." }];

function TemplateEdit({ id }: { id: number | null }) {
  const { can } = useAuth();
  const toast = useToast();
  const [t, setT] = useState<any>(id ? null : { name: "", subject: "", mode: "blokken", blocks: STARTER, html: "", text: "" });
  const [del, setDel] = useState(false);
  useEffect(() => { if (id) api(`/api/templates/${id}`).then(setT).catch((e) => toast(errMsg(e), "error")); }, [id]);
  if (!t) return <Loading />;
  const save = async () => {
    const b = { name: t.name, subject: t.subject, mode: t.mode, blocks: t.blocks, html: t.html, text: t.text };
    try { const r = id ? await api(`/api/templates/${id}`, { method: "PUT", body: b }) : await api("/api/templates", { body: b }); toast("Opgeslagen", "ok"); if (!id) navigate(`/sjablonen/${r.id}`, true); }
    catch (e) { toast(errMsg(e), "error"); }
  };
  return <div className="stack">
    <div className="page-head"><h1>{id ? t.name : "Nieuw sjabloon"}</h1><div className="row">
      <button onClick={() => navigate("/sjablonen")}>← Terug</button>
      {can("sjablonen") && <button className="primary" onClick={save}>Opslaan</button>}
      {id && can("sjablonen") && <button className="danger" onClick={() => setDel(true)}>Verwijderen</button>}</div></div>
    <div className="card form">
      <Field label="Naam"><input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
      <Field label="Standaard onderwerp"><input value={t.subject} onChange={(e) => setT({ ...t, subject: e.target.value })} /></Field>
    </div>
    <div className="card"><EmailEditor mode={t.mode} blocks={t.blocks} html={t.html} subject={t.subject} onChange={(v) => setT((x: any) => ({ ...x, ...v }))} /></div>
    {del && <Confirm danger text="Sjabloon verwijderen? Campagnes die het gebruikten houden hun eigen kopie." onYes={async () => { await api(`/api/templates/${id}`, { method: "DELETE" }); navigate("/sjablonen"); }} onNo={() => setDel(false)} />}
  </div>;
}
