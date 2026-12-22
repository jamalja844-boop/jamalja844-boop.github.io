"use client";
import { useEffect, useState } from "react";
import { Field, Loading, PageHead, Tabs, useToast } from "@/components/ui";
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
const SECTIONS: [string, string][] = [["bedrijf", "Bedrijfsgegevens"], ["tarieven", "Tarieven"], ["productiviteit_m2_per_uur", "Productiviteit (m²/uur)"], ["btw", "Btw"], ["planning", "Planning"], ["debiteuren", "Debiteuren"], ["offertes", "Offertes"], ["llm", "AI"], ["website", "Website"], ["microsoft", "Microsoft"], ["gebruikers", "Gebruikers"], ["wachtwoord", "Wachtwoord"]];

export default function Instellingen() {
  const [tab, setTab] = useState("tarieven");
  const isSetting = !["gebruikers", "wachtwoord"].includes(tab);
  const { data } = useApi<any>(isSetting ? `/settings/${tab}` : null);
  const [form, setForm] = useState<any>(null);
  const { data: users, reload: reloadU } = useApi<any[]>(tab === "gebruikers" ? "/users" : null);
  const { data: agents, reload: reloadA } = useApi<any[]>(tab === "llm" ? "/agents" : null);
  const [nu, setNu] = useState({ email: "", name: "", role: "planner", password: "" });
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
      {tab === "gebruikers" && (
        <div className="grid g2">
          <div className="card"><h3>Gebruikers</h3><table><tbody>{(users || []).map((u) => <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.active ? "actief" : "inactief"}</td></tr>)}</tbody></table>
            <p className="small muted">Rollen: <b>directeur</b> (alles), <b>planner</b> (planning, klanten, kwaliteit), <b>hr</b> (personeelsdossiers, planning), <b>administratie</b> (financieel, uren, klanten), <b>kantoor</b> (klanten, klantenservice).</p></div>
          <div className="card"><h3>Gebruiker toevoegen</h3>
            <Field label="Naam"><input value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} /></Field>
            <Field label="E-mail"><input value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} /></Field>
            <Field label="Rol"><select value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value })}>{["planner", "hr", "administratie", "kantoor", "directeur"].map((r) => <option key={r}>{r}</option>)}</select></Field>
            <Field label="Tijdelijk wachtwoord (min. 10 tekens)"><input type="password" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} /></Field>
            <button className="btn primary" disabled={!nu.email || nu.password.length < 10} onClick={async () => { try { await api("/users", { method: "POST", json: nu }); setNu({ email: "", name: "", role: "planner", password: "" }); reloadU(); toast("Gebruiker toegevoegd"); } catch (e: any) { toast(e.message); } }}>Toevoegen</button></div>
        </div>
      )}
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
