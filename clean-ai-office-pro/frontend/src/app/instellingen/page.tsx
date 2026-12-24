"use client";
import { useEffect, useState } from "react";
import TwoFactor from "@/components/TwoFactor";
import { Badge, Field, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";

const LABELS: Record<string, string> = {
  uurtarief_standaard: "Standaard uurtarief (€)", toeslag_avond_pct: "Avondtoeslag %", toeslag_weekend_pct: "Weekendtoeslag %", glasbewassing_per_m2: "Glasbewassing per m² (€)",
  minimum_uren_per_bezoek: "Minimum uren per bezoek", voorrijkosten_per_bezoek: "Voorrijkosten per bezoek (€)", materiaal_opslag_pct: "Materiaalopslag %",
  gemiddelde_snelheid_kmh: "Gemiddelde reissnelheid (km/u)", extra_reistijd_min: "Extra reistijd (min)", max_uren_per_dag: "Max. uren per dag", werkgeverslasten_pct: "Werkgeverslasten %",
  reiskosten_per_km: "Reiskosten per km (€)", betalingstermijn_dagen: "Betalingstermijn (dagen)", geldigheid_dagen: "Geldigheid offerte (dagen)", opvolging_na_dagen: "Opvolgen na (dagen)",
  standaard: "Standaard btw %", verlaagd: "Verlaagd btw %", toegepast_op_schoonmaak: "Toegepast op schoonmaak %", laatst_gecontroleerd: "Laatst gecontroleerd (JJJJ-MM-DD)",
  standaard_provider: "Standaard AI-provider (none/openai/claude/ollama)", openai_model: "OpenAI-model", claude_model: "Claude-model", ollama_model: "Ollama-model", ollama_url: "Ollama-adres", url: "Website-URL", kvk: "KvK-nummer *", btw_nummer: "Btw-identificatienummer (NL…B01) *", iban: "IBAN *", bic: "BIC", email_facturen: "E-mail voor facturen",
  telefoon: "Telefoonnummer", factuur_voettekst: "Voettekst op factuur", tenant: "Microsoft Entra tenant (common of tenant-ID)",
};
const SECTIONS: [string, string][] = [["bedrijf", "Bedrijfsgegevens"], ["tarieven", "Tarieven"], ["productiviteit_m2_per_uur", "Productiviteit (m²/uur)"], ["btw", "Btw"], ["planning", "Planning"], ["debiteuren", "Debiteuren"], ["offertes", "Offertes"], ["llm", "AI"], ["website", "Website"], ["microsoft", "Microsoft"], ["gebruikers", "Gebruikers"], ["beveiliging", "Beveiliging"], ["wachtwoord", "Wachtwoord"]];

export default function Instellingen() {
  const [tab, setTab] = useState("tarieven");
  const isSetting = !["gebruikers", "wachtwoord", "beveiliging"].includes(tab);
  const { data } = useApi<any>(isSetting ? `/settings/${tab}` : null);
  const [form, setForm] = useState<any>(null);
  const { data: users, reload: reloadU } = useApi<any[]>(tab === "gebruikers" ? "/users" : null);
  const { data: agents, reload: reloadA } = useApi<any[]>(tab === "llm" ? "/agents" : null);
  const [pw, setPw] = useState({ current: "", new: "" });
  const toast = useToast();
  useEffect(() => { setForm(data ? JSON.parse(JSON.stringify(data)) : null); }, [data]);
  useEffect(() => { const h = window.location.hash.slice(1); if (h && SECTIONS.some(([k]) => k === h)) setTab(h); }, []);

  const save = async () => {
    const body: any = {};
    for (const [k, v] of Object.entries(form)) {
      if (k === "bron" || k === "opmerking") continue;
      body[k] = typeof data[k] === "number" ? Number(v) : v;
    }
    try { await api(`/settings/${tab}`, { method: "PUT", json: body }); toast("Instellingen opgeslagen"); } catch (e: any) { toast(e.message); }
  };
  const field = (k: string, v: any, set: (x: any) => void) => {
    if (typeof v === "object" && v !== null) {
      return <div key={k} style={{ gridColumn: "1 / -1" }}><b className="small">{LABELS[k] || k.replace(/_/g, " ")}</b><div className="form-grid">{Object.entries(v).map(([k2, v2]: any) =>
        typeof v2 === "object" ? <Field key={k2} label={k2}><input value={JSON.stringify(v2)} onChange={(e) => { try { set({ ...v, [k2]: JSON.parse(e.target.value) }); } catch {} }} /></Field> :
        <Field key={k2} label={k2}><input type={typeof v2 === "number" ? "number" : "text"} step="any" value={v2} onChange={(e) => set({ ...v, [k2]: typeof v2 === "number" ? Number(e.target.value) : e.target.value })} /></Field>)}</div></div>;
    }
    return <Field key={k} label={LABELS[k] || k.replace(/_/g, " ")}><input type={typeof v === "number" ? "number" : "text"} step="any" value={v} onChange={(e) => set(e.target.value)} /></Field>;
  };

  return (
    <>
      <PageHead title="Instellingen" sub="Eigen tarieven, normen, btw, AI-modellen, gebruikers en rechten" />
      <Tabs tabs={SECTIONS} value={tab} onChange={setTab} />
      {isSetting && (!form ? <Loading /> : (
        <div className="card">
          {tab === "bedrijf" && <p className="small muted">Deze gegevens komen op elke factuur. KvK-nummer, btw-identificatienummer en IBAN zijn wettelijk verplicht; zonder deze gegevens blokkeert het systeem het versturen van facturen. Naam en adres (Laan van Vollenhove 2081, Zeist) staan vast in de configuratie.</p>}
          {tab === "btw" && <p className="small muted">{form.opmerking} Bron: <a href={form.bron} target="_blank" rel="noreferrer">belastingdienst.nl</a></p>}
          {tab === "llm" && <p className="small muted">Zonder AI-provider werken alle agenten regelgebaseerd (gratis, lokaal). Met een sleutel (zie Koppelingen) schrijven ze vrije antwoorden, vertalen ze en analyseren ze foto's. Prijzen zijn per 1 miljoen tokens in euro, voor de kostenraming.</p>}
          <div className="form-grid">{Object.entries(form).filter(([k]) => k !== "bron" && k !== "opmerking").map(([k, v]) => field(k, v, (x) => setForm({ ...form, [k]: x })))}</div>
          <button className="btn primary" style={{ marginTop: 12 }} onClick={save}>Opslaan</button>
        </div>
      ))}
      {tab === "llm" && agents && (
        <div className="card" style={{ marginTop: 14 }}><h3>AI-provider en budget per agent</h3><table><thead><tr><th>Agent</th><th>Provider</th><th>Model (leeg = standaard)</th><th>Maandbudget €</th></tr></thead><tbody>
          {agents.map((a) => <tr key={a.key}><td>{a.name} <span className="small muted">{a.title}</span></td>
            <td><select value={a.llm_provider || "auto"} onChange={async (e) => { await api(`/agents/${a.key}`, { method: "PATCH", json: { llm_provider: e.target.value } }); reloadA(); }}><option value="auto">standaard</option><option value="none">geen (regelgebaseerd)</option><option value="openai">OpenAI</option><option value="claude">Claude</option><option value="ollama">Ollama (lokaal)</option></select></td>
            <td><input defaultValue={a.llm_model || ""} onBlur={async (e) => { await api(`/agents/${a.key}`, { method: "PATCH", json: { llm_model: e.target.value } }); }} /></td>
            <td><input type="number" defaultValue={a.monthly_budget_eur} style={{ width: 90 }} onBlur={async (e) => { await api(`/agents/${a.key}`, { method: "PATCH", json: { monthly_budget_eur: Number(e.target.value) } }); }} /></td></tr>)}</tbody></table></div>
      )}
      {tab === "gebruikers" && <Gebruikers users={users || []} reload={reloadU} toast={toast} />}
      {tab === "beveiliging" && <Beveiliging toast={toast} />}
      {tab === "wachtwoord" && (
        <div className="card" style={{ maxWidth: 420 }}>
          <Field label="Huidig wachtwoord"><input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="Nieuw wachtwoord (min. 10 tekens)"><input type="password" value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} /></Field>
          <button className="btn primary" onClick={async () => { try { await api("/auth/password", { method: "POST", json: pw }); setPw({ current: "", new: "" }); toast("Wachtwoord gewijzigd"); } catch (e: any) { toast(e.message); } }}>Wijzigen</button>
        </div>
      )}
    </>
  );
}

const ROLLEN: Record<string, string> = { directeur: "alles", planner: "planning, klanten, kwaliteit", hr: "personeelsdossiers, planning", administratie: "financieel, uren, klanten", kantoor: "klanten, klantenservice", boekhouder: "extern: alleen het boekhoudersportaal, alleen lezen", medewerker: "alleen het eigen medewerkersportaal (account maken bij Inklokken & uren)" };
const PORTAAL: Record<string, string> = { verkoop: "Verkoopfacturen en debiteuren", inkoop: "Inkoopfacturen en crediteuren", bank: "Banktransacties", btw: "Btw-overzicht", rapportages: "Winst en verlies" };

function Gebruikers({ users, reload, toast }: { users: any[]; reload: () => void; toast: (m: string) => void }) {
  const [e, setE] = useState<any>(null);
  const save = async () => {
    const { id, email, name, role, active, permissions, password, reset_2fa } = e;
    try {
      if (id) await api(`/users/${id}`, { method: "PATCH", json: { name, role, active, permissions, ...(password ? { password } : {}), ...(reset_2fa ? { reset_2fa } : {}) } });
      else await api("/users", { method: "POST", json: { email, name, role, password, permissions } });
      setE(null); reload(); toast(id ? "Gebruiker gewijzigd" : "Gebruiker toegevoegd");
    } catch (x: any) { toast(x.message); }
  };
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><button className="btn primary" onClick={() => setE({ email: "", name: "", role: "planner", password: "", permissions: [], active: true })}>+ Gebruiker toevoegen</button></div>
      <div className="card table-wrap"><table><thead><tr><th>Naam</th><th>E-mail</th><th>Rol</th><th>Tweestaps</th><th>Status</th><th /></tr></thead>
        <tbody>{users.map((u) => <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}{u.role === "boekhouder" && <div className="small muted">{(u.permissions || []).map((p: string) => PORTAAL[p]).join(", ") || "nog niets vrijgegeven"}</div>}</td><td>{u.totp_enabled ? <Badge s="ok">aan</Badge> : <Badge>uit</Badge>}</td><td><Badge s={u.active ? "actief" : ""}>{u.active ? "actief" : "geblokkeerd"}</Badge></td>
          <td className="r"><button className="btn sm" onClick={() => setE({ ...u, permissions: u.permissions || [], password: "" })}>Wijzigen</button></td></tr>)}</tbody></table>
        <p className="small muted" style={{ marginTop: 10 }}>{Object.entries(ROLLEN).map(([r, t]) => <span key={r}><b>{r}</b>: {t}. </span>)}</p></div>
      {e && <Modal title={e.id ? e.name : "Gebruiker toevoegen"} onClose={() => setE(null)}>
        <Field label="Naam"><input value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field>
        <Field label="E-mail"><input type="email" disabled={!!e.id} value={e.email} onChange={(x) => setE({ ...e, email: x.target.value })} /></Field>
        <Field label="Rol"><select value={e.role} onChange={(x) => setE({ ...e, role: x.target.value })}>{Object.keys(ROLLEN).filter((r) => r !== "medewerker" || e.role === r).map((r) => <option key={r}>{r}</option>)}</select></Field>
        {e.role === "boekhouder" && <><b className="small">Mag bekijken en downloaden</b>{Object.entries(PORTAAL).map(([k, l]) => <label key={k} className="row" style={{ padding: "4px 0" }}><input type="checkbox" checked={e.permissions.includes(k)} onChange={(x) => setE({ ...e, permissions: x.target.checked ? [...e.permissions, k] : e.permissions.filter((p: string) => p !== k) })} /> {l}</label>)}<p className="small muted">De boekhouder stelt bij de eerste keer inloggen verplicht tweestapsverificatie in.</p></>}
        <Field label={e.id ? "Nieuw wachtwoord (leeg = ongewijzigd)" : "Tijdelijk wachtwoord (min. 10 tekens)"}><input type="password" autoComplete="new-password" value={e.password} onChange={(x) => setE({ ...e, password: x.target.value })} /></Field>
        {e.id && <label className="row" style={{ marginBottom: 8 }}><input type="checkbox" checked={e.active} onChange={(x) => setE({ ...e, active: x.target.checked })} /> Mag inloggen</label>}
        {e.id && e.totp_enabled && <label className="row" style={{ marginBottom: 8 }}><input type="checkbox" checked={!!e.reset_2fa} onChange={(x) => setE({ ...e, reset_2fa: x.target.checked })} /> Tweestapsverificatie wissen (telefoon kwijt)</label>}
        <button className="btn primary" style={{ marginTop: 6 }} disabled={!e.name || !e.email || (e.password ? e.password.length < 10 : !e.id)} onClick={save}>Opslaan</button></Modal>}
    </>
  );
}

function Beveiliging({ toast }: { toast: (m: string) => void }) {
  const { data: me, reload } = useApi<any>("/auth/me");
  const { data: b, setData } = useApi<any>("/settings/beveiliging");
  if (!me || !b) return <Loading />;
  const set = async (r: string, on: boolean) => { const v = on ? [...b.tweestaps_rollen, r] : b.tweestaps_rollen.filter((x: string) => x !== r); try { await api("/settings/beveiliging", { method: "PUT", json: { tweestaps_rollen: v } }); setData({ ...b, tweestaps_rollen: v }); toast("Opgeslagen"); } catch (e: any) { toast(e.message); } };
  return (
    <div className="grid g2">
      <TwoFactor user={me} onDone={reload} />
      <div className="card"><h3>Verplicht voor deze rollen</h3><p className="small muted">Wie de rol heeft en nog geen code gebruikt, moet die bij de volgende keer inloggen instellen. Voor de boekhouder is het altijd verplicht.</p>
        {Object.keys(ROLLEN).map((r) => <label key={r} className="row" style={{ padding: "5px 0" }}><input type="checkbox" disabled={r === "boekhouder"} checked={r === "boekhouder" || b.tweestaps_rollen.includes(r)} onChange={(e) => set(r, e.target.checked)} /> {r}</label>)}</div>
    </div>
  );
}
