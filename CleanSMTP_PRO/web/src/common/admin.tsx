// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
// Gedeelde beheerpagina's: account (2FA, pincode, sessies), gebruikers, logboek, API-sleutels, back-ups,
// uitgaande e-mail, e-mailinstellingen, bewaartermijnen, privacy en systeemstatus.
import React, { useState } from "react";
import { api, download } from "./api";
import { ChangePassword, useAuth } from "./auth";
import { fmtDateTime } from "./format";
import { Badge, Confirm, DataTable, ErrorBox, Field, Loading, Modal, StatusBadge, Tabs, errMsg, useApi, useToast } from "./ui";

export function AccountPage() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const s = useApi(() => api("/api/auth/sessions"));
  const [setup, setSetup] = useState<any>(null);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState({ pin: "", password: "" });
  const [dis, setDis] = useState({ password: "", code: "" });
  const refreshMe = async () => setUser(await api("/api/auth/me"));
  return (
    <div className="grid g2">
      <div className="card stack">
        <h2>Tweestapsverificatie</h2>
        {user?.totp_enabled ? (
          <>
            <Badge color="green">Ingeschakeld</Badge>
            <div className="form">
              <Field label="Wachtwoord"><input type="password" value={dis.password} onChange={(e) => setDis({ ...dis, password: e.target.value })} /></Field>
              <Field label="Code uit app"><input value={dis.code} onChange={(e) => setDis({ ...dis, code: e.target.value })} /></Field>
            </div>
            <button onClick={async () => { try { await api("/api/auth/2fa/disable", { body: dis }); toast("Uitgeschakeld", "ok"); refreshMe(); } catch (e) { toast(errMsg(e), "error"); } }}>Uitschakelen</button>
          </>
        ) : setup ? (
          <>
            <p className="small">Scan deze code met een authenticator-app (bijv. Microsoft Authenticator, Google Authenticator, FreeOTP) en vul de code in.</p>
            <div style={{ width: 200, background: "#fff", padding: 8, borderRadius: 8 }} dangerouslySetInnerHTML={{ __html: setup.qr_svg }} />
            <p className="small muted">Handmatige sleutel: <code>{setup.secret}</code></p>
            <Field label="Code"><input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            <button className="primary" onClick={async () => { try { await api("/api/auth/2fa/enable", { body: { code } }); toast("Tweestapsverificatie ingeschakeld", "ok"); setSetup(null); refreshMe(); } catch (e) { toast(errMsg(e), "error"); } }}>Activeren</button>
          </>
        ) : <button className="primary" onClick={async () => setSetup(await api("/api/auth/2fa/setup", { method: "POST" }))}>Instellen</button>}
      </div>
      <div className="card stack">
        <h2>Pincode voor snel inloggen</h2>
        <p className="small muted">Werkt alleen op een apparaat dat u bij het inloggen als vertrouwd heeft gemarkeerd. Na 5 foute pogingen wordt het apparaat ingetrokken.</p>
        <div className="form">
          <Field label="Nieuwe pincode (4-6 cijfers)"><input type="password" inputMode="numeric" maxLength={6} value={pin.pin} onChange={(e) => setPin({ ...pin, pin: e.target.value })} /></Field>
          <Field label="Wachtwoord ter bevestiging"><input type="password" value={pin.password} onChange={(e) => setPin({ ...pin, password: e.target.value })} /></Field>
        </div>
        <button onClick={async () => { try { await api("/api/auth/pin", { body: pin }); toast("Pincode ingesteld", "ok"); setPin({ pin: "", password: "" }); } catch (e) { toast(errMsg(e), "error"); } }}>Pincode opslaan</button>
      </div>
      <div className="card"><h2>Wachtwoord wijzigen</h2><ChangePassword /></div>
      <div className="card stack">
        <h2>Actieve sessies en apparaten</h2>
        {s.loading ? <Loading /> : <>
          <DataTable search={false} rows={s.data?.sessies || []} cols={[
            { key: "created_at", label: "Sinds", render: (r) => fmtDateTime(r.created_at) },
            { key: "method", label: "Methode" }, { key: "ip", label: "IP" },
            { key: "x", label: "", render: (r) => r.huidig ? <Badge color="green">Deze sessie</Badge> : <button className="small" onClick={async () => { await api(`/api/auth/sessions/${r.id}`, { method: "DELETE" }); s.reload(); }}>Afmelden</button> },
          ]} />
          <h3>Vertrouwde apparaten</h3>
          <DataTable search={false} rows={s.data?.apparaten || []} cols={[
            { key: "name", label: "Apparaat", render: (r) => <span className="small">{r.name.slice(0, 60)}</span> },
            { key: "last_used", label: "Laatst gebruikt", render: (r) => fmtDateTime(r.last_used) },
            { key: "x", label: "", render: (r) => <button className="small" onClick={async () => { await api(`/api/auth/devices/${r.id}`, { method: "DELETE" }); s.reload(); }}>Intrekken</button> },
          ]} />
        </>}
        <button onClick={async () => { const d = await api("/api/admin/privacy/me"); const b = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "mijn-gegevens.json"; a.click(); }}>Mijn gegevens downloaden (AVG-inzage)</button>
      </div>
    </div>
  );
}

export function UsersPage({ personLabel, persons }: { personLabel?: string; persons?: { id: number; name: string }[] }) {
  const u = useApi(() => api<any[]>("/api/admin/users"));
  const roles = useApi(() => api<any[]>("/api/admin/roles"));
  const toast = useToast();
  const [edit, setEdit] = useState<any>(null);
  const [temp, setTemp] = useState("");
  const [del, setDel] = useState<any>(null);
  const save = async () => {
    try {
      const body = { ...edit, person_id: edit.person_id ? Number(edit.person_id) : null };
      const r = edit.id ? await api(`/api/admin/users/${edit.id}`, { method: "PATCH", body }) : await api("/api/admin/users", { body });
      if (r.tijdelijk_wachtwoord) setTemp(r.tijdelijk_wachtwoord);
      setEdit(null); u.reload(); toast("Opgeslagen", "ok");
    } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <div className="card">
      <div className="row between"><h2>Gebruikers en rollen</h2><button className="primary" onClick={() => setEdit({ email: "", name: "", role: "medewerker", active: true, language: "nl" })}>+ Gebruiker</button></div>
      {temp && <div className="alert amber">Tijdelijk wachtwoord (één keer zichtbaar, geef het persoonlijk door): <b><code>{temp}</code></b> <button className="small" onClick={() => setTemp("")}>Gezien</button></div>}
      <ErrorBox error={u.error} />
      {u.loading ? <Loading /> : <DataTable rows={u.data || []} cols={[
        { key: "name", label: "Naam" }, { key: "email", label: "E-mail" },
        { key: "role", label: "Rol", render: (r) => roles.data?.find((x) => x.key === r.role)?.label || r.role },
        { key: "totp_enabled", label: "2FA", render: (r) => r.totp_enabled ? <Badge color="green">aan</Badge> : <Badge>uit</Badge> },
        { key: "active", label: "Status", render: (r) => r.active ? <Badge color="green">actief</Badge> : <Badge color="red">gedeactiveerd</Badge> },
        { key: "last_login", label: "Laatste login", render: (r) => fmtDateTime(r.last_login) },
        { key: "x", label: "", render: (r) => <div className="row"><button className="small" onClick={() => setEdit({ ...r })}>Wijzigen</button>
          <button className="small" onClick={async () => { const x = await api(`/api/admin/users/${r.id}`, { method: "PATCH", body: { reset_password: true } }); setTemp(x.tijdelijk_wachtwoord); }}>Wachtwoord resetten</button>
          {r.role !== "eigenaar" && <button className="small danger" onClick={() => setDel(r)}>Verwijderen</button>}</div> },
      ]} />}
      {edit && (
        <Modal title={edit.id ? "Gebruiker wijzigen" : "Nieuwe gebruiker"} onClose={() => setEdit(null)}>
          <div className="form">
            <Field label="Naam"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="E-mail"><input type="email" value={edit.email} disabled={!!edit.id} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Rol"><select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>{roles.data?.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></Field>
            {persons && <Field label={personLabel || "Gekoppelde persoon"}><select value={edit.person_id || ""} onChange={(e) => setEdit({ ...edit, person_id: e.target.value })}><option value="">— geen —</option>{persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
            <Field label="Taal"><select value={edit.language} onChange={(e) => setEdit({ ...edit, language: e.target.value })}>{["nl", "en", "ar", "tr", "pl", "fr"].map((l) => <option key={l}>{l}</option>)}</select></Field>
            {edit.id && <label className="row"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Actief</label>}
            {edit.id && <label className="row"><input type="checkbox" checked={!!edit.reset_2fa} onChange={(e) => setEdit({ ...edit, reset_2fa: e.target.checked })} />2FA resetten (bij verloren telefoon)</label>}
          </div>
          <p className="small muted">Zonder wachtwoord maakt het systeem een tijdelijk wachtwoord dat bij de eerste login gewijzigd moet worden.</p>
          <div className="row" style={{ justifyContent: "flex-end" }}><button onClick={() => setEdit(null)}>Annuleren</button><button className="primary" onClick={save}>Opslaan</button></div>
          {roles.data && <details><summary className="small">Rechten per rol</summary><ul className="small">{roles.data.map((r) => <li key={r.key}><b>{r.label}</b>: {r.rechten.join(", ")}</li>)}</ul></details>}
        </Modal>
      )}
      {del && <Confirm danger text={`Gebruiker ${del.name} definitief verwijderen? Overweeg deactiveren: dan blijft de geschiedenis bewaard.`} onNo={() => setDel(null)}
        onYes={async () => { try { await api(`/api/admin/users/${del.id}?bevestig=true`, { method: "DELETE" }); u.reload(); } catch (e) { toast(errMsg(e), "error"); } setDel(null); }} />}
    </div>
  );
}

export function AuditPage() {
  const [q, setQ] = useState("");
  const a = useApi(() => api<any[]>(`/api/admin/audit?limit=1000${q ? `&q=${encodeURIComponent(q)}` : ""}`), [q]);
  const [sel, setSel] = useState<any>(null);
  return (
    <div className="card">
      <div className="row between"><h2>Activiteitenlogboek</h2><input style={{ maxWidth: 260 }} placeholder="Gebruiker of actie…" onKeyDown={(e) => e.key === "Enter" && setQ((e.target as HTMLInputElement).value)} /></div>
      {a.loading ? <Loading /> : <DataTable rows={a.data || []} onRow={setSel} cols={[
        { key: "ts", label: "Tijd", render: (r) => fmtDateTime(r.ts) }, { key: "actor", label: "Door" }, { key: "action", label: "Actie" },
        { key: "entity", label: "Onderdeel", render: (r) => `${r.entity || ""} ${r.entity_id || ""}` }, { key: "ip", label: "IP" },
        { key: "level", label: "", render: (r) => r.level !== "info" ? <Badge color="amber">{r.level}</Badge> : null },
      ]} />}
      {sel && <Modal title={sel.action} onClose={() => setSel(null)}><div className="grid g2"><div><h3>Voor</h3><pre className="small">{JSON.stringify(sel.before, null, 2)}</pre></div><div><h3>Na</h3><pre className="small">{JSON.stringify(sel.after, null, 2)}</pre></div></div></Modal>}
    </div>
  );
}

export function ApiKeysPage() {
  const k = useApi(() => api("/api/admin/api-keys"));
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [made, setMade] = useState("");
  const toast = useToast();
  return (
    <div className="card stack">
      <h2>API-sleutels (koppelingen)</h2>
      <p className="small muted">Voor koppelingen met de andere Clean-applicaties en CLEAN BUSINESS PRO. Alleen een hash wordt bewaard; de sleutel ziet u één keer.</p>
      {made && <div className="alert amber">Nieuwe sleutel: <code style={{ wordBreak: "break-all" }}>{made}</code> <button className="small" onClick={() => { navigator.clipboard?.writeText(made); toast("Gekopieerd", "ok"); }}>Kopiëren</button></div>}
      <div className="form">
        <Field label="Naam (bijv. Rittenregistratie)"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="full stack small">{Object.entries(k.data?.beschikbare_rechten || {}).map(([s, l]) => (
          <label key={s} className="row"><input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} /><code>{s}</code> {String(l)}</label>))}</div>
      </div>
      <div><button className="primary" disabled={!name || !scopes.length} onClick={async () => { try { const r = await api("/api/admin/api-keys", { body: { name, scopes } }); setMade(r.sleutel); setName(""); setScopes([]); k.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Sleutel aanmaken</button></div>
      <DataTable search={false} rows={k.data?.sleutels || []} cols={[
        { key: "name", label: "Naam" }, { key: "prefix", label: "Begint met", render: (r) => <code>{r.prefix}…</code> },
        { key: "scopes", label: "Rechten", render: (r) => r.scopes.join(", ") }, { key: "last_used", label: "Laatst gebruikt", render: (r) => fmtDateTime(r.last_used) },
        { key: "revoked", label: "", render: (r) => r.revoked ? <Badge color="red">ingetrokken</Badge> : <button className="small danger" onClick={async () => { await api(`/api/admin/api-keys/${r.id}`, { method: "DELETE" }); k.reload(); }}>Intrekken</button> },
      ]} />
    </div>
  );
}

export function BackupsPage() {
  const b = useApi(() => api("/api/admin/backups"));
  const toast = useToast();
  const [restore, setRestore] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="card stack">
      <div className="row between"><h2>Back-ups</h2>
        <div className="row">
          <label className="btn">Back-up uploaden<input type="file" accept=".zip" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const fd = new FormData(); fd.append("file", f); try { await api("/api/admin/backups/upload", { form: fd }); b.reload(); } catch (er) { toast(errMsg(er), "error"); } }} /></label>
          <button className="primary" disabled={busy} onClick={async () => { setBusy(true); try { await api("/api/admin/backups", { method: "POST" }); toast("Back-up gemaakt", "ok"); b.reload(); } catch (e) { toast(errMsg(e), "error"); } setBusy(false); }}>{busy ? "Bezig…" : "Nu back-up maken"}</button>
        </div>
      </div>
      <div className="alert small">Elke nacht wordt automatisch een back-up gemaakt (database + versleutelde documenten). Map: <code>{b.data?.map}</code>. De sleutel <code>data/secret.key</code> zit er bewust niet in: bewaar die apart, anders zijn documenten na herstel op een nieuwe computer niet te openen.</div>
      {b.loading ? <Loading /> : <DataTable search={false} rows={b.data?.backups || []} rowKey={(r) => r.naam} cols={[
        { key: "naam", label: "Bestand" }, { key: "datum", label: "Datum", render: (r) => fmtDateTime(r.datum) },
        { key: "grootte", label: "Grootte", num: true, render: (r) => `${(r.grootte / 1024 / 1024).toFixed(1)} MB` },
        { key: "x", label: "", render: (r) => <div className="row"><button className="small" onClick={() => download(`/api/admin/backups/${r.naam}`, r.naam)}>Download</button><button className="small danger" onClick={() => setRestore(r.naam)}>Herstellen</button></div> },
      ]} />}
      {restore && <Confirm danger text={`Alle huidige gegevens vervangen door ${restore}? Er wordt eerst automatisch een back-up van de huidige situatie gemaakt.`} onNo={() => setRestore(null)}
        onYes={async () => { const n = restore; setRestore(null); try { await api(`/api/admin/backups/${n}/restore?bevestig=true`, { method: "POST" }); toast("Hersteld. Log opnieuw in.", "ok"); setTimeout(() => location.reload(), 1500); } catch (e) { toast(errMsg(e), "error"); } }} />}
    </div>
  );
}

export function MailPage() {
  const m = useApi(() => api<any[]>("/api/admin/mail"));
  const settings = useApi(() => api("/api/admin/settings"));
  const toast = useToast();
  const [cfg, setCfg] = useState<any>(null);
  const [confirm, setConfirm] = useState<any>(null);
  const c = cfg || settings.data?.mail;
  return (
    <div className="stack">
      <div className="card stack">
        <h2>Uitgaande e-mail</h2>
        <p className="small muted">Er wordt niets automatisch verzonden. Rapporten en berichten staan hier als concept tot u op Verzenden drukt.</p>
        {m.loading ? <Loading /> : <DataTable rows={m.data || []} cols={[
          { key: "created_at", label: "Aangemaakt", render: (r) => fmtDateTime(r.created_at) }, { key: "to", label: "Aan" }, { key: "subject", label: "Onderwerp" },
          { key: "attachments", label: "Bijlagen", render: (r) => r.attachments.map((a: any) => a.filename).join(", ") },
          { key: "status", label: "Status", render: (r) => <span title={r.error}><StatusBadge s={r.status} /></span> },
          { key: "x", label: "", render: (r) => r.status !== "verzonden" && <div className="row"><button className="small primary" onClick={() => setConfirm(r)}>Verzenden</button><button className="small" onClick={async () => { await api(`/api/admin/mail/${r.id}`, { method: "DELETE" }); m.reload(); }}>Weggooien</button></div> },
        ]} />}
        {m.data?.some((x) => x.status === "mislukt") && <div className="alert red small">{m.data.find((x) => x.status === "mislukt")?.error}</div>}
      </div>
      {c && (
        <div className="card stack">
          <h2>Verzendroute</h2>
          <div className="form">
            <Field label="Route"><select value={c.route} onChange={(e) => setCfg({ ...c, route: e.target.value })}>
              <option value="uit">Uit (niets verzenden)</option><option value="smtp_pro">Via CLEAN SMTP PRO (aanbevolen)</option><option value="smtp">Eigen SMTP-server</option></select></Field>
            {c.route === "smtp_pro" && <>
              <Field label="Adres CLEAN SMTP PRO"><input value={c.smtp_pro_url} onChange={(e) => setCfg({ ...c, smtp_pro_url: e.target.value })} placeholder="http://localhost:8110" /></Field>
              <Field label="API-sleutel (recht: verzenden)"><input type="password" value={c.smtp_pro_key || ""} onChange={(e) => setCfg({ ...c, smtp_pro_key: e.target.value })} /></Field>
            </>}
            {c.route === "smtp" && <>
              <Field label="Server"><input value={c.host} onChange={(e) => setCfg({ ...c, host: e.target.value })} /></Field>
              <Field label="Poort"><input type="number" value={c.port} onChange={(e) => setCfg({ ...c, port: Number(e.target.value) })} /></Field>
              <Field label="Beveiliging"><select value={c.security} onChange={(e) => setCfg({ ...c, security: e.target.value })}><option value="starttls">STARTTLS</option><option value="ssl">SSL/TLS</option><option value="geen">Geen (alleen lokaal testen)</option></select></Field>
              <Field label="Gebruikersnaam"><input value={c.username} onChange={(e) => setCfg({ ...c, username: e.target.value })} /></Field>
              <Field label="Wachtwoord"><input type="password" value={c.password || ""} onChange={(e) => setCfg({ ...c, password: e.target.value })} /></Field>
            </>}
            {c.route !== "uit" && <><Field label="Afzender e-mail"><input value={c.from_email} onChange={(e) => setCfg({ ...c, from_email: e.target.value })} /></Field>
              <Field label="Afzender naam"><input value={c.from_name} onChange={(e) => setCfg({ ...c, from_name: e.target.value })} /></Field></>}
          </div>
          <div><button className="primary" onClick={async () => { try { await api("/api/admin/settings/mail", { method: "PUT", body: c }); toast("Opgeslagen (wachtwoorden versleuteld)", "ok"); setCfg(null); settings.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button></div>
        </div>
      )}
      {confirm && <Confirm text={`E-mail "${confirm.subject}" nu verzenden naar ${confirm.to}?`} onNo={() => setConfirm(null)}
        onYes={async () => { const r = confirm; setConfirm(null); try { const x = await api(`/api/admin/mail/${r.id}/send`, { method: "POST" }); toast(x.status === "verzonden" ? "Verzonden" : `Mislukt: ${x.error}`, x.status === "verzonden" ? "ok" : "error"); m.reload(); } catch (e) { toast(errMsg(e), "error"); } }} />}
    </div>
  );
}

export function SettingsJson({ keyName, title, help, fields }: { keyName: string; title: string; help?: string; fields: { k: string; label: string; type?: "number" | "bool" | "text" | "select" | "list"; options?: [string, string][] }[] }) {
  const s = useApi(() => api("/api/admin/settings"));
  const [v, setV] = useState<any>(null);
  const toast = useToast();
  const val = v || s.data?.[keyName];
  if (!val) return <div className="card"><Loading /></div>;
  return (
    <div className="card stack">
      <h2>{title}</h2>
      {help && <p className="small muted">{help}</p>}
      <div className="form">
        {fields.map((f) => f.type === "bool" ? (
          <label key={f.k} className="row"><input type="checkbox" checked={!!val[f.k]} onChange={(e) => setV({ ...val, [f.k]: e.target.checked })} />{f.label}</label>
        ) : f.type === "select" ? (
          <Field key={f.k} label={f.label}><select value={val[f.k]} onChange={(e) => setV({ ...val, [f.k]: e.target.value })}>{f.options!.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></Field>
        ) : f.type === "list" ? (
          <Field key={f.k} label={f.label}><input value={(val[f.k] || []).join(", ")} onChange={(e) => setV({ ...val, [f.k]: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></Field>
        ) : (
          <Field key={f.k} label={f.label}><input type={f.type === "number" ? "number" : "text"} step="any" value={val[f.k] ?? ""} onChange={(e) => setV({ ...val, [f.k]: f.type === "number" ? Number(e.target.value) : e.target.value })} /></Field>
        ))}
      </div>
      <div><button className="primary" onClick={async () => { try { await api(`/api/admin/settings/${keyName}`, { method: "PUT", body: val }); toast("Opgeslagen", "ok"); setV(null); s.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button></div>
    </div>
  );
}

export function RetentionPage() {
  const r = useApi(() => api<any[]>("/api/admin/retention"));
  const [v, setV] = useState<Record<string, number>>({});
  const toast = useToast();
  return (
    <div className="card stack">
      <h2>Bewaartermijnen (AVG)</h2>
      <p className="small muted">Gegevens ouder dan de termijn worden elke nacht automatisch verwijderd. Fiscale en loongegevens hebben een wettelijke bewaarplicht van 7 jaar.</p>
      {r.loading ? <Loading /> : <DataTable search={false} rows={r.data || []} rowKey={(x) => x.sleutel} cols={[
        { key: "omschrijving", label: "Gegevens" },
        { key: "dagen", label: "Bewaren (dagen)", render: (x) => <input type="number" min={30} style={{ width: 110 }} value={v[x.sleutel] ?? x.dagen} onChange={(e) => setV({ ...v, [x.sleutel]: Number(e.target.value) })} /> },
        { key: "standaard", label: "Standaard", num: true },
      ]} />}
      <div className="row"><button className="primary" onClick={async () => { try { await api("/api/admin/retention", { method: "PUT", body: v }); toast("Opgeslagen", "ok"); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Opslaan</button>
        <button onClick={async () => { const x = await api("/api/admin/retention/run", { method: "POST" }); toast(`Opgeschoond: ${JSON.stringify(x)}`, "ok"); }}>Nu toepassen</button></div>
    </div>
  );
}

export function StatusPage({ requirements }: { requirements: { naam: string; nodig: string }[] }) {
  const s = useApi(() => api("/api/admin/status"));
  return (
    <div className="grid g2">
      <div className="card stack">
        <h2>Systeemstatus</h2>
        {s.loading ? <Loading /> : <>
          <p className="small">{s.data.app.name} versie {s.data.app.version}</p>
          {s.data.controles.map((c: any) => <div key={c.naam} className={`alert ${c.ok ? "green" : "red"} small`}><b>{c.naam}</b>: {c.detail}</div>)}
          {s.data.taken.length > 0 && <DataTable search={false} rows={s.data.taken} rowKey={(r) => r.naam} cols={[{ key: "naam", label: "Taak" }, { key: "laatst", label: "Laatst", render: (r) => fmtDateTime(r.laatst) }, { key: "fout", label: "Fout" }]} />}
        </>}
      </div>
      <div className="card stack">
        <h2>Wat heeft deze applicatie nodig?</h2>
        <ul className="small">{requirements.map((r) => <li key={r.naam}><b>{r.naam}</b>: {r.nodig}</li>)}</ul>
      </div>
    </div>
  );
}

export function AdminTabs({ extra = [] }: { extra?: [string, string, React.ReactNode][] }) {
  const { can } = useAuth();
  const all: [string, string, React.ReactNode, string?][] = [
    ...extra.map(([a, b, c]) => [a, b, c] as [string, string, React.ReactNode]),
    ["users", "Gebruikers", <UsersPage />, "gebruikers"], ["mail", "E-mail", <MailPage />, "mail"],
    ["keys", "API-sleutels", <ApiKeysPage />, "api_sleutels"], ["backups", "Back-ups", <BackupsPage />, "backups"],
    ["retention", "Bewaartermijnen", <RetentionPage />, "instellingen"], ["audit", "Logboek", <AuditPage />, "logboek"],
    ["security", "Beveiliging", <SettingsJson keyName="beveiliging" title="Beveiligingsbeleid" fields={[{ k: "verplicht_2fa_rollen", label: "Rollen met verplichte 2FA (komma-gescheiden)", type: "list" }]} />, "instellingen"],
  ];
  const tabs = all.filter((x) => !x[3] || can(x[3]));
  const [tab, setTab] = useState(tabs[0]?.[0] || "");
  return (
    <div>
      <Tabs tabs={tabs.map((x) => [x[0], x[1]])} value={tab} onChange={setTab} />
      {tabs.find((x) => x[0] === tab)?.[2]}
    </div>
  );
}
