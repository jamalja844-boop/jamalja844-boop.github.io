"use client";
import { useState } from "react";
import { Badge, Empty, Field, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { api, d, eur, useApi } from "@/lib/api";

const PLATFORMS: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", website: "Website (SEO)" };

export default function Marketing() {
  const [tab, setTab] = useState("posts");
  const { data: posts, reload } = useApi<any[]>("/marketing/posts");
  const { data: comps, reload: reloadC } = useApi<any[]>("/marketing/competitors");
  const [edit, setEdit] = useState<any>(null);
  const [seo, setSeo] = useState({ city: "Utrecht", service_name: "kantoorschoonmaak" });
  const [nc, setNc] = useState<any>(null);
  const [ana, setAna] = useState<any>(null);
  const now = new Date();
  const nm = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const [ym, setYm] = useState(`${nm.getFullYear()}-${String(nm.getMonth() + 1).padStart(2, "0")}`);
  const toast = useToast();

  const newPost = async (platform: string) => { const p = await api(`/marketing/posts?platform=${platform}&theme=${Math.floor(Math.random() * 10)}`, { method: "POST" }); reload(); setEdit(p); };
  const plan = async () => { const [y, m] = ym.split("-"); const r = await api(`/marketing/plan?year=${y}&month=${Number(m)}`, { method: "POST" }); toast(`${r.length} posts ingepland als concept`); reload(); };
  const mkSeo = async () => { const p = await api(`/marketing/seo?city=${encodeURIComponent(seo.city)}&service_name=${encodeURIComponent(seo.service_name)}`, { method: "POST" }); reload(); setEdit(p); };
  const save = async () => { await api(`/marketing/posts/${edit.id}`, { method: "PATCH", json: { title: edit.title, body: edit.body, scheduled_for: edit.scheduled_for || null } }); reload(); toast("Opgeslagen"); };
  const publish = async () => { await save(); await api(`/marketing/posts/${edit.id}/request-publish`, { method: "POST" }); toast("Publicatie ter goedkeuring aangeboden"); setEdit(null); reload(); };
  const addC = async () => { await api("/marketing/competitors", { method: "POST", json: { ...nc, services: nc.services.split(",").map((s: string) => s.trim()).filter(Boolean), price_indication: Number(nc.price_indication) || null } }); setNc(null); reloadC(); };

  return (
    <>
      <PageHead title="Marketing" sub="Social posts, SEO-teksten, contentplanning en concurrentieanalyse · altijd met het officiële logo">
        {Object.entries(PLATFORMS).slice(0, 3).map(([k, l]) => <button key={k} className="btn" onClick={() => newPost(k)}>+ {l}-post</button>)}
      </PageHead>
      <div className="alert small">Er wordt niets gepubliceerd zonder uw goedkeuring. Publiceren loopt via WordPress (als concept) of Metricool zodra die gekoppeld zijn.</div>
      <Tabs tabs={[["posts", "Content"], ["plan", "Contentplanning"], ["seo", "SEO-teksten"], ["concurrenten", "Concurrenten"]]} value={tab} onChange={setTab} />

      {tab === "posts" && (!posts ? <Loading /> : posts.length === 0 ? <Empty>Nog geen content</Empty> : (
        <div className="grid g3">{posts.map((p) => (
          <div key={p.id} className="card clickable" style={{ cursor: "pointer" }} onClick={() => setEdit(p)}>
            <div className="row"><Badge>{PLATFORMS[p.platform] || p.platform}</Badge><Badge s={p.status} /><span className="small muted" style={{ marginLeft: "auto" }}>{d(p.scheduled_for)}</span></div>
            <img src="/clean-schoonmaakbedrijf-logo.png" alt="Logo Clean Schoonmaakbedrijf" style={{ height: 28, margin: "10px 0 4px" }} />
            <b>{p.title}</b>
            <pre className="wrap small muted" style={{ maxHeight: 90, overflow: "hidden" }}>{p.body}</pre>
          </div>))}</div>
      ))}

      {tab === "plan" && (
        <div className="card"><h3>Maandelijkse contentplanning</h3>
          <p className="small muted">De Marketing-agent maakt twee posts per week (dinsdag en vrijdag) met wisselende thema's. Alles blijft concept tot u publicatie goedkeurt.</p>
          <div className="row"><input type="month" value={ym} onChange={(e) => setYm(e.target.value)} style={{ width: 170 }} /><button className="btn primary" onClick={plan}>Plan maken</button></div>
          <table style={{ marginTop: 12 }}><tbody>{(posts || []).filter((p) => p.scheduled_for?.startsWith(ym)).map((p) => <tr key={p.id}><td>{d(p.scheduled_for)}</td><td>{PLATFORMS[p.platform]}</td><td>{p.title}</td><td><Badge s={p.status} /></td></tr>)}</tbody></table>
        </div>
      )}

      {tab === "seo" && (
        <div className="card"><h3>SEO-tekst voor de website</h3>
          <div className="form-grid"><Field label="Plaats"><input value={seo.city} onChange={(e) => setSeo({ ...seo, city: e.target.value })} /></Field>
            <Field label="Dienst"><input value={seo.service_name} onChange={(e) => setSeo({ ...seo, service_name: e.target.value })} /></Field></div>
          <button className="btn primary" onClick={mkSeo}>Tekst maken</button>
          <table style={{ marginTop: 12 }}><tbody>{(posts || []).filter((p) => p.platform === "website").map((p) => <tr key={p.id} className="clickable" onClick={() => setEdit(p)}><td>{p.title}</td><td className="small">{(p.keywords || []).join(", ")}</td><td><Badge s={p.status} /></td></tr>)}</tbody></table>
        </div>
      )}

      {tab === "concurrenten" && (
        <div className="card table-wrap"><div className="row"><h3 style={{ margin: 0 }}>Concurrentieanalyse</h3><button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setNc({ name: "", website: "", region: "", services: "", price_indication: "", strengths: "", weaknesses: "" })}>+ Concurrent</button></div>
          <table><thead><tr><th>Naam</th><th>Regio</th><th>Diensten</th><th>Prijsindicatie</th><th>Sterk</th><th>Zwak</th><th></th></tr></thead>
            <tbody>{(comps || []).map((c) => <tr key={c.id}><td><b>{c.name}</b><div className="small muted">{c.website}</div></td><td>{c.region}</td><td className="small">{c.services.join(", ")}</td><td>{eur(c.price_indication)}/u</td><td className="small">{c.strengths}</td><td className="small">{c.weaknesses}</td>
              <td><button className="btn sm" disabled={!c.website} onClick={async () => setAna(await api(`/marketing/competitors/${c.id}/analyse`, { method: "POST" }))}>Website analyseren</button></td></tr>)}</tbody></table>
          <p className="small muted">De analyse leest alleen de openbare homepage (titel, beschrijving, genoemde diensten).</p>
        </div>
      )}

      {edit && (
        <Modal title={`${PLATFORMS[edit.platform] || edit.platform}: concept`} onClose={() => setEdit(null)}>
          <img src="/clean-schoonmaakbedrijf-logo.png" alt="Logo" style={{ height: 34, marginBottom: 8 }} />
          <Field label="Titel"><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
          <Field label="Tekst"><textarea rows={10} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
          {edit.hashtags?.length > 0 && <p className="small muted">{edit.hashtags.join(" ")}</p>}
          <Field label="Geplande datum"><input type="date" value={edit.scheduled_for || ""} onChange={(e) => setEdit({ ...edit, scheduled_for: e.target.value })} /></Field>
          <div className="row"><button className="btn" onClick={save}>Opslaan</button>
            {["concept", "afgewezen"].includes(edit.status) && <button className="btn primary" onClick={publish}>Publicatie aanvragen</button>}</div>
        </Modal>
      )}
      {nc && (
        <Modal title="Concurrent toevoegen" onClose={() => setNc(null)}>
          <div className="form-grid">{[["name", "Naam *"], ["website", "Website"], ["region", "Regio"], ["services", "Diensten (komma's)"], ["price_indication", "Uurprijs-indicatie"]].map(([k, l]) =>
            <Field key={k} label={l}><input value={nc[k]} onChange={(e) => setNc({ ...nc, [k]: e.target.value })} /></Field>)}</div>
          <Field label="Sterke punten"><input value={nc.strengths} onChange={(e) => setNc({ ...nc, strengths: e.target.value })} /></Field>
          <Field label="Zwakke punten"><input value={nc.weaknesses} onChange={(e) => setNc({ ...nc, weaknesses: e.target.value })} /></Field>
          <button className="btn primary" disabled={!nc.name} onClick={addC}>Opslaan</button>
        </Modal>
      )}
      {ana && (
        <Modal title={`Analyse ${ana.naam}`} onClose={() => setAna(null)}>
          {ana.bereikbaar === false ? <div className="alert bad">Website niet bereikbaar: {ana.fout}</div> : <table><tbody>
            <tr><td>HTTP-status</td><td>{ana.http_status}</td></tr><tr><td>Titel</td><td>{ana.titel}</td></tr><tr><td>Beschrijving</td><td>{ana.meta_description}</td></tr>
            <tr><td>Koppen</td><td>{(ana.h1 || []).join(" · ")}</td></tr><tr><td>Diensten genoemd</td><td>{(ana.diensten_genoemd || []).join(", ")}</td></tr><tr><td>Offerteformulier</td><td>{ana.heeft_offerteformulier ? "ja" : "nee"}</td></tr></tbody></table>}
        </Modal>
      )}
    </>
  );
}
