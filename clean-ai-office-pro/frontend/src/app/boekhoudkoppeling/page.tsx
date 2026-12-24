"use client";
import { ReactNode, useEffect, useState } from "react";
import { Badge, Empty, Field, Loading, PageHead, Tabs, useToast } from "@/components/ui";
import { api, dt, useApi } from "@/lib/api";

const SOORT: Record<string, string> = { klant: "Klanten", leverancier: "Leveranciers", verkoop: "Verkoopfacturen", inkoop: "Inkoopfacturen", betaling: "Betalingen", inkoopbetaling: "Betalingen aan leveranciers", document: "Documenten" };

function Stap({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return <section className="card" style={{ marginBottom: 14 }}><h2 className="steps-title"><span>{n}</span>{title}</h2>{children}</section>;
}

export default function Koppeling() {
  const { data: c, error, reload, setData } = useApi<any>("/accounting");
  const [tab, setTab] = useState("instellen");
  const toast = useToast();
  useEffect(() => {
    const v = new URLSearchParams(location.search).get("verbonden");
    if (v) { toast(v === "1" ? "Toestemming ontvangen. Kies nu uw administratie." : "Koppelen is niet gelukt. Probeer het opnieuw."); window.history.replaceState(null, "", location.pathname); }
  }, [toast]);
  if (!c) return <Loading error={error} />;
  const p = c.pakketten.find((x: any) => x.key === c.actief);
  const put = async (body: any, msg = "Opgeslagen") => { try { setData(await api("/accounting", { method: "PUT", json: body })); toast(msg); return true; } catch (e: any) { toast(e.message); return false; } };
  return (
    <>
      <PageHead title="Boekhoudkoppeling" sub="Stuur facturen, relaties, betalingen en documenten automatisch naar uw boekhoudpakket" />
      {c.simulatie && <div className="alert warn"><b>Simulatiestand.</b> U kunt alles instellen, maar er gaat niets naar een echt boekhoudpakket. Testen, koppelen en synchroniseren werkt pas in uw eigen omgeving met DRY_RUN=false.</div>}
      <Tabs tabs={[["instellen", "Instellen"], ["status", "Synchronisatie"], ["relaties", "Relaties"], ["logboek", "Logboek"]]} value={tab} onChange={setTab} />
      {tab === "instellen" && <>
        <Stap n={1} title="Kies uw boekhoudpakket">
          <div className="packs">{c.pakketten.map((x: any) => <button key={x.key} className="pack" aria-pressed={x.key === c.actief} onClick={() => x.key !== c.actief && put({ provider: x.key }, `${x.naam} gekozen`)}><b>{x.naam}</b><span className="small muted">{x.methode === "oauth" ? "Inloggen (OAuth)" : "API-sleutel"}</span>{x.verbonden && <div style={{ marginTop: 6 }}><Badge s="gekoppeld">{x.methode === "oauth" ? "gekoppeld" : "sleutel ingesteld"}</Badge></div>}</button>)}</div>
          {p && <div className="small" style={{ marginTop: 12 }}><p><b>Nodig:</b> {p.nodig}</p><p><b>Gaat mee:</b> {p.soorten.map((s: string) => SOORT[s].toLowerCase()).join(", ")}.</p>{p.beperkingen && <p className="muted">{p.beperkingen}</p>}</div>}
        </Stap>
        {p && <Verbinden key={p.key} p={p} c={c} put={put} toast={toast} reload={reload} />}
        {p && <Rekeningen key={`r${p.key}`} p={p} c={c} put={put} toast={toast} />}
        {p && <Auto c={c} put={put} />}
      </>}
      {tab === "status" && (p ? <Status c={c} p={p} toast={toast} reload={reload} /> : <Kies />)}
      {tab === "relaties" && (p ? <Relaties toast={toast} /> : <Kies />)}
      {tab === "logboek" && <Logboek />}
    </>
  );
}

const Kies = () => <div className="card"><Empty>Kies eerst uw boekhoudpakket bij Instellen.</Empty></div>;
type Put = (b: any, m?: string) => Promise<boolean>;

function Verbinden({ p, c, put, toast, reload }: { p: any; c: any; put: Put; toast: (m: string) => void; reload: () => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  return (
    <Stap n={2} title={`Verbinding met ${p.naam}`}>
      <div className="form-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))" }}>{p.velden.map((f: any) => <Field key={f.naam} label={`${f.label}${f.geheim && f.ingesteld ? " (ingesteld)" : ""}`}>
        <input type={f.geheim ? "password" : "text"} autoComplete="off" placeholder={f.geheim && f.ingesteld ? "Leeg laten = ongewijzigd" : ""} value={v[f.naam] ?? f.waarde} onChange={(e) => setV({ ...v, [f.naam]: e.target.value })} />{f.uitleg && <div className="small muted">{f.uitleg}</div>}</Field>)}</div>
      {p.methode === "oauth" && <p className="small">Vul bij uw app-registratie dit retouradres in: <code style={{ overflowWrap: "anywhere" }}>{c.redirect_uri}</code></p>}
      <p className="small muted">Sleutels worden versleuteld opgeslagen en nooit meer getoond.</p>
      <div className="row">
        <button className="btn primary" disabled={busy || !Object.values(v).some((x) => x !== "")} onClick={() => run(async () => { if (await put({ velden: Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== "" || !p.velden.find((f: any) => f.naam === k).geheim)) })) setV({}); })}>Opslaan</button>
        {p.methode === "oauth" && <button className="btn" disabled={busy || c.simulatie} onClick={() => run(async () => { location.href = (await api("/accounting/oauth/start", { method: "POST" })).url; })}>{p.verbonden ? "Opnieuw toestemming geven" : `Inloggen bij ${p.naam}`}</button>}
        <button className="btn" disabled={busy || c.simulatie} onClick={() => run(async () => { setRes(await api("/accounting/test", { method: "POST" })); })}>Verbinding testen</button>
        {p.verbonden && <button className="btn ghost" disabled={busy} onClick={() => confirm(`Verbinding met ${p.naam} verbreken? De sleutels worden gewist. Wat al in ${p.naam} staat, blijft daar staan.`) && run(async () => { await api("/accounting/disconnect", { method: "POST" }); toast("Verbinding verbroken"); setRes(null); reload(); })}>Verbreken</button>}
      </div>
      {res && <div className={`alert small ${res.ok ? "ok" : "bad"}`} style={{ margin: "12px 0 0" }}>{res.ok ? "Verbinding werkt: " : "Verbinding mislukt: "}{res.melding}</div>}
    </Stap>
  );
}

function Rekeningen({ p, c, put, toast }: { p: any; c: any; put: Put; toast: (m: string) => void }) {
  const [admin, setAdmin] = useState<string>(p.administratie);
  const [m, setM] = useState<Record<string, string>>(p.mapping);
  const [o, setO] = useState<any>(null);
  const [more, setMore] = useState(Object.keys(p.mapping).some((k) => k.startsWith("kosten:")));
  const lists = p.administraties || p.instellingen.some((i: any) => i.lijst);
  const load = async () => { try { setO(await api("/accounting/options")); } catch (e: any) { toast(e.message); } };
  const field = (key: string, label: string, list: string, req: boolean, val: string, set: (v: string) => void) => {
    const opts = o?.[list];
    return <Field key={key} label={`${label}${req ? " *" : ""}`}>{opts?.length ? <select value={val} onChange={(e) => set(e.target.value)}><option value="">Kies…</option>{opts.map((x: any) => <option key={x.id} value={x.id}>{x.naam}</option>)}{val && !opts.some((x: any) => String(x.id) === val) && <option value={val}>{val}</option>}</select>
      : <input value={val} onChange={(e) => set(e.target.value)} placeholder={list ? "Haal eerst de keuzes op" : ""} />}</Field>;
  };
  const kosten = p.instellingen.find((i: any) => i.sleutel === "kosten");
  return (
    <Stap n={3} title="Administratie en rekeningen">
      <p className="small muted">Vraag uw boekhouder welke rekeningen en btw-codes u moet kiezen. Velden met een ster zijn verplicht.</p>
      {lists && <button className="btn sm" disabled={c.simulatie} style={{ marginBottom: 12 }} onClick={load}>Keuzes ophalen uit {p.naam}</button>}
      <div className="form-grid">
        {p.administraties && field("admin", "Administratie", "administraties", true, admin, setAdmin)}
        {p.instellingen.map((i: any) => field(i.sleutel, i.label, i.lijst, i.verplicht, m[i.sleutel] || "", (v) => setM({ ...m, [i.sleutel]: v })))}
      </div>
      {kosten && (more ? <><h3 style={{ marginTop: 10 }}>Eigen kostenrekening per categorie</h3><div className="form-grid">{c.categorieen.filter((x: any) => x.soort === "kosten").map((x: any) => field(`kosten:${x.code}`, x.naam, kosten.lijst, false, m[`kosten:${x.code}`] || "", (v) => setM({ ...m, [`kosten:${x.code}`]: v })))}</div></>
        : <button className="link small" onClick={() => setMore(true)}>Per kostensoort een eigen rekening kiezen</button>)}
      <div className="row" style={{ marginTop: 12 }}><button className="btn primary" onClick={async () => { const nieuw = admin !== p.administratie; if (await put({ administratie: admin, mapping: m }) && nieuw && p.administraties && !c.simulatie) load(); }}>Opslaan</button></div>
      {p.administraties && <p className="small muted" style={{ marginTop: 8 }}>Kies en bewaar eerst de administratie; daarna staan de rekeningen van die administratie in de lijst.</p>}
    </Stap>
  );
}

function Auto({ c, put }: { c: any; put: Put }) {
  const [f, setF] = useState({ vanaf: c.vanaf || "", auto: c.auto, interval: c.interval });
  return (
    <Stap n={4} title="Automatisch synchroniseren">
      <div className="form-grid">
        <Field label="Facturen vanaf deze datum *"><input type="date" value={f.vanaf} onChange={(e) => setF({ ...f, vanaf: e.target.value })} /></Field>
        <Field label="Hoe vaak"><select value={f.interval} onChange={(e) => setF({ ...f, interval: Number(e.target.value) })}>{[[15, "Elk kwartier"], [60, "Elk uur"], [240, "Elke 4 uur"], [1440, "Elke dag"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      </div>
      <p className="small muted">Oudere facturen worden nooit verstuurd. Kies de eerste dag die nog niet door uw boekhouder is verwerkt, dan ontstaan er geen dubbele boekingen.</p>
      <label className="row" style={{ marginBottom: 12 }}><input type="checkbox" checked={f.auto} onChange={(e) => setF({ ...f, auto: e.target.checked })} /> Automatisch synchroniseren</label>
      <button className="btn primary" disabled={!f.vanaf} onClick={() => put(f)}>Opslaan</button>
    </Stap>
  );
}

function Status({ c, p, toast, reload }: { c: any; p: any; toast: (m: string) => void; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  const sync = async () => { setBusy(true); try { setRes(await api("/accounting/sync", { method: "POST" })); reload(); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  const resolve = async (x: any, yes: boolean) => { try { await api(`/accounting/links/${x.id}/resolve?staat_erin=${yes}`, { method: "POST" }); toast(yes ? "Gemarkeerd als verwerkt" : "Wordt bij de volgende keer opnieuw verstuurd"); reload(); } catch (e: any) { toast(e.message); } };
  const s = c.status, last = c.laatste;
  return (
    <>
      <div className="grid g2" style={{ marginBottom: 14 }}>
        <div className="card"><h3>{p.naam}</h3>
          <p className="small muted">{last ? `Laatst gesynchroniseerd op ${dt(last.tijd)}` : "Nog niet gesynchroniseerd"}. {c.auto ? `Automatisch elke ${c.interval} minuten.` : "Automatisch staat uit."}</p>
          <button className="btn primary" disabled={busy || c.simulatie} onClick={sync}>{busy ? "Bezig met synchroniseren…" : "Nu synchroniseren"}</button>
          {res && <div className={`alert small ${res.fouten ? "bad" : "ok"}`} style={{ margin: "12px 0 0" }}>{Object.entries(res).filter(([, v]) => typeof v === "number" && v).map(([k, v]) => `${SOORT[k]?.toLowerCase() || (k === "fouten" ? "mislukt" : k.replace(/_/g, " "))}: ${v}`).join(", ") || "Alles was al bijgewerkt"}.{res.fouten > 0 && " Zie het logboek voor de oorzaak."}</div>}</div>
        <div className="card"><h3>Verwerkt</h3><table><tbody>
          {p.soorten.map((k: string) => <tr key={k}><td>{SOORT[k]}</td><td className="r">{s.per_soort[k] || 0}</td><td className="r small muted">{s.open[k] ? `${s.open[k]} wacht` : ""}</td></tr>)}</tbody></table></div>
      </div>
      {s.controleren.length > 0 && <div className="card"><h3>Controleer in {p.naam}</h3>
        <p className="small muted">Bij deze regels viel de verbinding weg voordat er een antwoord kwam. Kijk in {p.naam} of ze er staan. Zo voorkomt u dubbele boekingen.</p>
        <div className="table-wrap"><table><tbody>{s.controleren.map((x: any) => <tr key={x.id}><td>{SOORT[x.soort] || x.soort}</td><td><b>{x.ref}</b></td><td>{dt(x.sinds)}</td><td className="r"><button className="btn sm" onClick={() => resolve(x, true)}>Staat erin</button> <button className="btn sm" onClick={() => resolve(x, false)}>Staat er niet in</button></td></tr>)}</tbody></table></div></div>}
    </>
  );
}

function Relaties({ toast }: { toast: (m: string) => void }) {
  const { data, error, reload } = useApi<any[]>("/accounting/relations");
  if (!data) return <Loading error={error} />;
  const save = async (r: any, nummer: string) => { if (nummer === r.nummer) return; try { await api("/accounting/relations", { method: "PUT", json: { soort: r.soort, id: r.id, nummer } }); toast("Koppeling opgeslagen"); } catch (e: any) { toast(e.message); } reload(); };
  return (
    <div className="card table-wrap"><p className="small muted">Staat een klant of leverancier al in uw boekhoudpakket? Vul hier het nummer daarvan in, dan maakt de koppeling geen tweede aan. Leeg laten mag: dan zoekt of maakt de koppeling de relatie zelf.</p>
      {data.length === 0 ? <Empty>Nog geen klanten of leveranciers.</Empty> : <table><thead><tr><th>Naam</th><th>Soort</th><th>Nummer in het pakket</th></tr></thead>
        <tbody>{data.map((r) => <tr key={`${r.soort}${r.id}`}><td>{r.naam}</td><td>{r.soort}</td><td><input aria-label={`Nummer van ${r.naam}`} defaultValue={r.nummer} style={{ maxWidth: 260 }} onBlur={(e) => save(r, e.target.value.trim())} /></td></tr>)}</tbody></table>}</div>
  );
}

function Logboek() {
  const [fout, setFout] = useState(false);
  const { data, error } = useApi<any[]>(`/accounting/log${fout ? "?status=fout" : ""}`, 15000);
  return (
    <div className="card table-wrap">
      <div className="row" style={{ marginBottom: 10 }}><button className="chip" aria-pressed={!fout} onClick={() => setFout(false)}>Alles</button><button className="chip" aria-pressed={fout} onClick={() => setFout(true)}>Alleen fouten</button></div>
      {!data ? <Loading error={error} /> : data.length === 0 ? <Empty>{fout ? "Geen fouten." : "Nog geen activiteit."}</Empty> : <table><thead><tr><th>Tijd</th><th>Soort</th><th>Onderdeel</th><th>Resultaat</th><th>Melding</th></tr></thead>
        <tbody>{data.map((l) => <tr key={l.id}><td>{dt(l.ts)}</td><td>{SOORT[l.kind] || l.provider}</td><td>{l.ref}</td><td><Badge s={l.status} /></td><td className="small" style={{ overflowWrap: "anywhere" }}>{l.message}</td></tr>)}</tbody></table>}
    </div>
  );
}
