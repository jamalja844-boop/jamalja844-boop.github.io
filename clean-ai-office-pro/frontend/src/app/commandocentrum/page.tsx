"use client";
import { useEffect, useState } from "react";
import { ApprovalCard } from "@/components/ApprovalCard";
import { Avatar } from "@/components/Avatar";
import { Badge, Empty, Loading, PageHead, Tabs, useToast } from "@/components/ui";
import { api, dt, useApi } from "@/lib/api";

const VOORBEELDEN: [string, string][] = [
  ["☀️ Dagstart", "Dagstart: loop alle dagelijkse taken na"],
  ["🗓️ Rooster volgende week", "Maak het rooster voor volgende week"],
  ["🧾 Maandafsluiting", "Sluit de vorige maand af: controleer de uren en zet de facturen klaar"],
  ["💶 Herinneringen", "Bereid betalingsherinneringen voor"],
  ["📄 Offerte", "Maak een offerte voor een kantoor van … m2, … keer per week, mail naar …"],
  ["📣 Marketingweek", "Marketingweek: berichten voor social media en een SEO-pagina over kantoorschoonmaak in Zeist"],
];
const LOOPT = ["open", "bezig", "wachtend"];

function Taak({ t, actie }: { t: any; actie: (t: any, soort: "opnieuw" | "afhandelen", tekst?: string) => void }) {
  const rondes = t.review?.rondes || [];
  const tekst = t.result?.tekst || "";
  return (
    <li className={`tl ${t.status}`}>
      <Avatar k={t.agent_key} color={t.agent.kleur} size={38} />
      <div className="tl-body">
        <div className="row"><b>{t.title}</b>
          <Badge s={t.status}>{t.wacht_op === "goedkeuring" ? "wacht op goedkeuring" : t.wacht_op === "u" ? "heeft u nodig" : t.wacht_op === "pc" ? "in uitvoering op uw pc" : t.status}</Badge></div>
        <div className="small muted">{t.agent.naam}, {t.agent.titel}
          {rondes.length > 0 && <> · {rondes[rondes.length - 1].akkoord ? "✓ gecontroleerd door " : "✕ niet akkoord van "}{t.controleur}{rondes.length > 1 && rondes[rondes.length - 1].akkoord && " na herstel"}</>}
          {!rondes.length && t.depends_on?.length > 0 && t.status === "open" && " · wacht op de vorige stap"}</div>
        {rondes.length > 1 && <details className="small"><summary>Wat is er hersteld?</summary><ul>{rondes[0].punten.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul></details>}
        {t.error && <div className={`small ${t.status === "mislukt" ? "tl-fout" : ""}`}>{t.error}</div>}
        {tekst && (tekst.length > 180
          ? <details className="small"><summary>{(tekst.split("\n").find((r: string) => r.length > 30) || tekst).slice(0, 160)}</summary><pre className="wrap">{tekst}</pre></details>
          : <pre className="wrap small">{tekst}</pre>)}
        {["mislukt", "afgewezen"].includes(t.status) && <button className="btn sm" onClick={() => actie(t, "opnieuw")}>Opnieuw</button>}
      </div>
    </li>
  );
}

function Aandacht({ t, actie }: { t: any; actie: (t: any, soort: "opnieuw" | "afhandelen", tekst?: string) => void }) {
  const [tekst, setTekst] = useState("");
  return (
    <div className="card aandacht">
      <div className="row"><Avatar k={t.agent_key} color={t.agent.kleur} size={34} /><b>{t.title}</b><Badge s={t.status}>{t.status === "mislukt" ? "mislukt" : "vraag"}</Badge></div>
      <p style={{ margin: "8px 0" }}>{t.error}</p>
      <div className="row">
        {["offerte", "vrij"].includes(t.action) && <input aria-label="Uw aanvulling" style={{ flex: "1 1 220px", width: "auto" }} placeholder="Vul de ontbrekende informatie aan" value={tekst} onChange={(e) => setTekst(e.target.value)} />}
        <button className="btn primary" onClick={() => actie(t, "opnieuw", tekst)}>Opnieuw proberen</button>
        <button className="btn" onClick={() => actie(t, "afhandelen")}>Zelf afgehandeld</button>
      </div>
    </div>
  );
}

export default function Commandocentrum() {
  const { data, error, reload } = useApi<any>("/team/overzicht", 4000);
  const [tekst, setTekst] = useState("");
  const [plan, setPlan] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("lopend");
  const toast = useToast();
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("doel");
    if (id && data) {
      if (!LOOPT.includes(data.doelen.find((d: any) => d.id === +id)?.status)) setTab("klaar");
      setTimeout(() => document.getElementById(`doel-${id}`)?.scrollIntoView({ block: "center" }), 50);
      history.replaceState(null, "", location.pathname);
    }
  }, [data]);
  if (!data) return <Loading error={error} />;

  const doe = async (f: () => Promise<any>, melding: string) => {
    setBusy(true);
    try { await f(); toast(melding); await reload(); return true; }
    catch (e: any) { toast(e.message); return false; }
    finally { setBusy(false); }
  };
  const bekijk = () => api("/team/plan", { method: "POST", json: { tekst } }).then(setPlan).catch((e) => toast(e.message));
  const start = async () => {
    if (await doe(() => api("/team/doelen", { method: "POST", json: { tekst } }), "Het AI-team is aan het werk")) { setTekst(""); setPlan(null); setTab("lopend"); }
  };
  const actie = (t: any, soort: "opnieuw" | "afhandelen", aanvulling?: string) =>
    doe(() => api(`/team/taken/${t.id}/${soort}`, { method: "POST", json: { aanvulling: aanvulling || null } }), soort === "opnieuw" ? "Taak opnieuw gestart" : "Taak afgesloten");

  const k = data.tellers;
  const lopend = data.doelen.filter((d: any) => LOOPT.includes(d.status));
  const doelen = tab === "lopend" ? lopend : data.doelen.filter((d: any) => !LOOPT.includes(d.status));
  return (
    <>
      <PageHead title="AI-commandocentrum" sub="Geef een doel. Het team verdeelt het werk, controleert elkaar en legt het resultaat aan u voor.">
        <label className="switch">
          <input type="checkbox" role="switch" checked={data.autonoom} disabled={busy}
            onChange={(e) => { const aan = e.target.checked; doe(() => api("/team/instelling", { method: "PUT", json: { autonoom: aan } }), aan ? "Het team pakt nieuwe berichten en dagtaken zelf op" : "Het team werkt alleen nog op uw opdracht"); }} />
          <span aria-hidden /> Zelfstandig werken
        </label>
      </PageHead>

      <section className="command">
        <label htmlFor="doel">Wat moet er gebeuren?</label>
        <textarea id="doel" rows={2} maxLength={2000} value={tekst} placeholder="Bijvoorbeeld: maak het rooster voor volgende week"
          onChange={(e) => { setTekst(e.target.value); setPlan(null); }} />
        <div className="chips">{VOORBEELDEN.map(([l, v]) => <button key={l} className="chip" onClick={() => { setTekst(v); setPlan(null); }}>{l}</button>)}</div>
        {plan && <ol className="plan">{plan.stappen.map((s: any, i: number) => (
          <li key={i}><b>{s.titel}</b><span className="small">{data.namen[s.agent]} voert uit, {data.namen[s.controleur]} controleert{s.na.length > 0 && `, na stap ${s.na.map((n: number) => n + 1).join(", ")}`}</span></li>))}</ol>}
        <div className="row">
          <button className="btn primary" disabled={busy || tekst.trim().length < 3} onClick={start}>Geef opdracht</button>
          <button className="btn" disabled={tekst.trim().length < 3} onClick={bekijk}>Bekijk verdeling</button>
          <span className="small">Er wordt niets verstuurd of definitief gemaakt zonder uw goedkeuring.</span>
        </div>
      </section>

      <div className="kpis">
        {[[k.bezig, "Taken in uitvoering"], [k.goedkeuringen, "Wacht op goedkeuring"], [k.wacht_op_u, "Vragen aan u"], [k.fouten, "Fouten"], [k.gereed_7_dagen, "Afgerond, 7 dagen"], [k.hersteld_7_dagen, "Door controle hersteld, 7 dagen"]].map(([v, l]) => (
          <div key={l as string} className="kpi"><div className="v">{v}</div><div className="l">{l}</div></div>))}
      </div>

      {data.aandacht.length > 0 && <section style={{ marginBottom: 20 }}><h2>Hier heeft het team u nodig</h2>
        <div className="grid g2">{data.aandacht.map((t: any) => <Aandacht key={t.id} t={t} actie={actie} />)}</div></section>}

      <div className="grid cc">
        <section>
          <Tabs tabs={[["lopend", `Lopend (${lopend.length})`], ["klaar", "Afgerond"], ["dag", "Dagtaken"]]} value={tab} onChange={setTab} />
          {tab === "dag" ? (data.dagtaken.length === 0 ? <Empty>Nog geen dagtaken. De ochtendbriefing maakt ze automatisch aan.</Empty>
            : <div className="card"><ul className="timeline">{data.dagtaken.map((t: any) => <Taak key={t.id} t={t} actie={actie} />)}</ul></div>)
            : doelen.length === 0 ? <Empty>{tab === "lopend" ? "Geen lopende doelen. Geef hierboven een opdracht." : "Nog niets afgerond."}</Empty>
              : <div className="stack">{doelen.map((d: any) => (
                <article key={d.id} id={`doel-${d.id}`} className="card">
                  <div className="row"><h3 style={{ margin: 0 }}>{d.title}</h3><Badge s={d.status} />
                    <span className="small muted" style={{ marginLeft: "auto" }}>{dt(d.created_at)}</span>
                    {LOOPT.includes(d.status) && <button className="btn sm" disabled={busy} onClick={() => { if (confirm("Dit doel stoppen? Al aangevraagde goedkeuringen blijven staan.")) doe(() => api(`/team/doelen/${d.id}/stop`, { method: "POST" }), "Doel gestopt"); }}>Stoppen</button>}</div>
                  <ul className="timeline">{d.taken.map((t: any) => <Taak key={t.id} t={t} actie={actie} />)}</ul>
                </article>))}</div>}
        </section>
        <section>
          <h2>Uw goedkeuring</h2>
          {data.goedkeuringen.length === 0 ? <Empty>Er wacht niets op u.</Empty>
            : <div className="stack">{data.goedkeuringen.map((a: any) => <ApprovalCard key={a.id} a={a} onDecided={reload} />)}</div>}
        </section>
      </div>
    </>
  );
}
