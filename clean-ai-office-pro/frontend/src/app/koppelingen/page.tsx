"use client";
import { useEffect, useState } from "react";
import { Badge, Loading, PageHead, useToast } from "@/components/ui";
import { api, dt, useApi } from "@/lib/api";

const SECRET_LABEL: Record<string, string> = {
  openai_api_key: "OpenAI API-sleutel", anthropic_api_key: "Claude (Anthropic) API-sleutel", google_client_id: "Google OAuth client-ID",
  google_client_secret: "Google OAuth client-secret", ms_client_id: "Microsoft (Entra) client-ID", ms_client_secret: "Microsoft client-secret",
  whatsapp_token: "WhatsApp Cloud API-token (Meta)", whatsapp_app_secret: "WhatsApp app-geheim (Meta, voor ontvangen)",
  whatsapp_verify_token: "WhatsApp verificatietoken (zelf te kiezen)", wordpress_app_password: "WordPress applicatiewachtwoord", metricool_token: "Metricool API-token",
};

export default function Koppelingen() {
  const { data, reload } = useApi<any>("/integrations");
  const [vals, setVals] = useState<Record<string, string>>({});
  const [cfg, setCfg] = useState<Record<string, any>>({});
  const toast = useToast();
  useEffect(() => {
    const p = new URLSearchParams(location.search).get("gekoppeld");
    if (p) toast(`Koppeling ${p} is geautoriseerd`);
  }, [toast]);

  const saveSecret = async (name: string) => {
    await api("/secrets", { method: "POST", json: { name, value: vals[name] || "" } });
    setVals({ ...vals, [name]: "" }); reload(); toast("Sleutel versleuteld opgeslagen");
  };
  const patch = async (key: string, body: any) => { await api(`/integrations/${key}`, { method: "PATCH", json: body }); reload(); };
  const test = async (key: string) => { const r = await api(`/integrations/${key}/test`, { method: "POST" }); toast(r.ok ? `✅ ${r.bericht}` : `❌ ${r.bericht}`); reload(); };
  const oauth = async (key: string) => {
    try { const r = await api(`/integrations/${key}/oauth/start`); location.href = r.url; } catch (e: any) { toast(e.message); }
  };

  if (!data) return <Loading />;
  return (
    <>
      <PageHead title="Koppelingen" sub="Officiële API's met veilige authenticatie · sleutels worden versleuteld opgeslagen en nooit getoond" />
      {data.dry_run && <div className="alert warn"><b>Simulatiemodus actief (DRY_RUN=true).</b> Ook met werkende koppelingen worden e-mails, WhatsApp-berichten, publicaties en agenda-items alleen gesimuleerd en gelogd. Zet <code>DRY_RUN=false</code> in <code>backend/.env</code> om echt te verzenden (altijd pas na uw goedkeuring per actie).</div>}
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>API-sleutels</h3>
        <table><tbody>{Object.entries(data.secrets).map(([name, masked]: any) => (
          <tr key={name}><td style={{ width: 260 }}>{SECRET_LABEL[name] || name}</td><td className="mono">{masked || <span className="muted">niet ingesteld</span>}</td>
            <td><div className="row" style={{ flexWrap: "nowrap" }}><input type="password" autoComplete="off" placeholder="Nieuwe waarde (leeg = verwijderen)" value={vals[name] || ""} onChange={(e) => setVals({ ...vals, [name]: e.target.value })} />
              <button className="btn sm" onClick={() => saveSecret(name)}>Opslaan</button></div></td></tr>))}</tbody></table>
      </div>
      <div className="grid g2">{data.integrations.map((i: any) => (
        <div key={i.key} className="card">
          <div className="row"><b>{i.name}</b><Badge s={i.status === "gekoppeld" ? "gekoppeld" : i.status === "fout" ? "fout" : ""}>{i.status.replace(/_/g, " ")}</Badge>
            <label className="row small" style={{ marginLeft: "auto" }}><input type="checkbox" checked={i.enabled} onChange={(e) => patch(i.key, { enabled: e.target.checked })} /> Ingeschakeld</label></div>
          {i.note && <p className="small muted">{i.note}</p>}
          <div className="small" style={{ margin: "6px 0" }}>Sleutels: {i.secrets.length === 0 ? "geen" : i.secrets.map((s: string) => <span key={s} style={{ marginRight: 6 }}>{i.secrets_set[s] ? "✅" : "⬜"} {SECRET_LABEL[s] || s}</span>)}</div>
          {i.config_fields.map((f: string) => (
            <div key={f} className="row" style={{ marginBottom: 6 }}><span className="small" style={{ width: 130 }}>{f}</span>
              <input value={cfg[`${i.key}.${f}`] ?? i.config?.[f] ?? ""} onChange={(e) => setCfg({ ...cfg, [`${i.key}.${f}`]: e.target.value })} style={{ flex: 1 }} />
              <button className="btn sm" onClick={() => patch(i.key, { config: { [f]: cfg[`${i.key}.${f}`] ?? i.config?.[f] ?? "" } })}>Opslaan</button></div>))}
          <div className="row" style={{ marginTop: 8 }}>
            {(i.auth === "google" || i.auth === "microsoft") && <button className="btn sm primary" onClick={() => oauth(i.key)}>{i.oauth_connected ? "Opnieuw autoriseren" : "Autoriseren via " + (i.auth === "google" ? "Google" : "Microsoft")}</button>}
            <button className="btn sm" onClick={() => test(i.key)}>Verbinding testen</button>
            {i.last_check && <span className="small muted">{dt(i.last_check)}: {i.last_message}</span>}
          </div>
        </div>))}</div>
      <p className="small muted" style={{ marginTop: 16 }}>Instructies per koppeling staan in <code>docs/KOPPELINGEN.md</code>. OAuth-redirect-URL om te registreren: <code>{"{PUBLIC_URL}"}/api/oauth/callback</code>.</p>
    </>
  );
}
