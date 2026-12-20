"use client";
import { useState } from "react";
import { Badge, Empty, Loading, PageHead, useToast } from "@/components/ui";
import { api, download, dt, useApi } from "@/lib/api";

export default function Documenten() {
  const { data: docs, reload } = useApi<any[]>("/documents");
  const { data: kb } = useApi<any[]>("/knowledge");
  const [cat, setCat] = useState("alle");
  const [roles, setRoles] = useState("directeur");
  const toast = useToast();
  const cats = Array.from(new Set((docs || []).map((x) => x.category)));
  const upload = async (files: FileList) => {
    for (const f of Array.from(files)) {
      const fd = new FormData(); fd.append("file", f); fd.append("category", "upload"); fd.append("roles", roles);
      try { await api("/documents/upload", { method: "POST", body: fd }); } catch (e: any) { toast(e.message); }
    }
    reload(); toast("Upload voltooid");
  };
  const cloud = async (id: number) => { const r = await api(`/documents/${id}/upload-cloud`, { method: "POST" }); toast(r.geupload ? `Geüpload via ${r.via}` : r.reden || r.melding || "Niet geüpload"); };
  return (
    <>
      <PageHead title="Documenten" sub="Offertes, rapportages, exports en uploads · toegang per rol">
        <select value={cat} onChange={(e) => setCat(e.target.value)} style={{ width: 160 }}><option value="alle">Alle categorieën</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={roles} onChange={(e) => setRoles(e.target.value)} style={{ width: 210 }}><option value="directeur">Alleen directeur</option><option value="directeur,administratie">+ administratie</option><option value="directeur,hr">+ HR</option><option value="directeur,planner,kantoor,administratie,hr">Iedereen</option></select>
        <label className="btn primary">⬆ Uploaden<input type="file" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} /></label>
      </PageHead>
      {!docs ? <Loading /> : docs.length === 0 ? <Empty>Nog geen documenten</Empty> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Naam</th><th>Categorie</th><th>Grootte</th><th>Gemaakt door</th><th>Datum</th><th>Toegang</th><th></th></tr></thead>
          <tbody>{docs.filter((x) => cat === "alle" || x.category === cat).map((x) => (
            <tr key={x.id}><td>{x.name}</td><td><Badge>{x.category}</Badge></td><td>{Math.round(x.size / 1024)} KB</td><td>{x.created_by}</td><td>{dt(x.created_at)}</td><td className="small">{(x.access_roles || []).join(", ")}</td>
              <td className="row" style={{ flexWrap: "nowrap" }}><button className="btn sm" onClick={() => download(`/documents/${x.id}/download`, x.name)}>Downloaden</button><button className="btn sm" onClick={() => cloud(x.id)}>Naar cloud</button></td></tr>))}</tbody></table></div>
      )}
      <h2 style={{ marginTop: 24 }}>Kennisbank</h2>
      <p className="small muted">Centrale kennis voor de AI-medewerkers. Elk item heeft toegangsrechten: een agent ziet alleen de kennis van zijn eigen domein.</p>
      <div className="grid g2">{(kb || []).map((k) => <div key={k.id} className="card"><div className="row"><b>{k.title}</b><Badge>{k.category}</Badge><span className="small muted" style={{ marginLeft: "auto" }}>🔒 {k.access_scopes.join(", ")}</span></div><pre className="wrap small" style={{ marginTop: 6 }}>{k.content}</pre></div>)}</div>
    </>
  );
}
