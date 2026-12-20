"use client";
import { useState } from "react";
import { Badge, Kpi, Loading, PageHead, Tabs, useToast } from "@/components/ui";
import { addDays, api, d, download, eur, iso, num, useApi, weekStart } from "@/lib/api";

export default function Administratie() {
  const [tab, setTab] = useState("weekbriefjes");
  const [ws, setWs] = useState(addDays(weekStart(), -7));
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [ym, setYm] = useState(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`);
  const [y, m] = ym.split("-").map(Number);
  const start = iso(ws), end = iso(addDays(ws, 6));
  const { data: check, reload: reloadC } = useApi<any>(tab === "weekbriefjes" ? `/admin/timesheet-check?start=${start}&end=${end}` : null);
  const { data: ts, reload: reloadT } = useApi<any[]>(tab === "weekbriefjes" ? `/timesheets?start=${start}&end=${end}` : null);
  const { data: mon } = useApi<any>(tab !== "weekbriefjes" ? `/admin/monthly?year=${y}&month=${m}` : null);
  const toast = useToast();

  const approveAll = async () => {
    const r = await api(`/admin/timesheet-check?start=${start}&end=${end}&approve=true`);
    toast(`${r.automatisch_goedgekeurd} regel(s) zonder afwijking goedgekeurd; ${r.afwijkingen.length} afwijking(en) ter beoordeling`); reloadC(); reloadT();
  };
  const review = async (id: number, status: string) => { await api(`/timesheets/${id}?status=${status}`, { method: "PATCH" }); reloadT(); reloadC(); };
  const exportMonth = async () => { const doc = await api(`/admin/export?year=${y}&month=${m}`, { method: "POST" }); await download(`/documents/${doc.id}/download`, doc.name); };
  const exportCust = async () => { const doc = await api(`/admin/export-customers`, { method: "POST" }); await download(`/documents/${doc.id}/download`, doc.name); };

  return (
    <>
      <PageHead title="Administratie" sub="Weekbriefjes, gepland vs. gewerkt, factureerbare uren, maandrapportage en salarisvoorbereiding">
        {tab === "weekbriefjes" ? <>
          <button className="btn" onClick={() => setWs(addDays(ws, -7))}>‹</button><span className="small">week {d(start)} – {d(end)}</span><button className="btn" onClick={() => setWs(addDays(ws, 7))}>›</button>
          <button className="btn primary" onClick={approveAll}>Controleren & goedkeuren</button>
        </> : <>
          <input type="month" value={ym} onChange={(e) => setYm(e.target.value)} style={{ width: 160 }} />
          <button className="btn primary" onClick={exportMonth}>⬇ Excel-export maand</button>
          <button className="btn" onClick={exportCust}>⬇ Klantenlijst Excel</button>
        </>}
      </PageHead>
      <Tabs tabs={[["weekbriefjes", "Weekbriefjes"], ["factureerbaar", "Factureerbare uren"], ["salaris", "Salarisvoorbereiding"]]} value={tab} onChange={setTab} />

      {tab === "weekbriefjes" && (!check || !ts ? <Loading /> : <>
        <div className="kpis"><Kpi v={check.regels} l="Regels" /><Kpi v={num(check.totaal_gepland)} l="Uren gepland" /><Kpi v={num(check.totaal_gewerkt)} l="Uren gewerkt" /><Kpi v={check.afwijkingen.length} l="Afwijkingen" /></div>
        {check.afwijkingen.length > 0 && <div className="card" style={{ marginBottom: 14 }}><h3>Afwijkingen gepland vs. gewerkt</h3><table>
          <thead><tr><th>Datum</th><th>Medewerker</th><th>Locatie</th><th>Gepland</th><th>Gewerkt</th><th>Verschil</th><th>Soort</th></tr></thead>
          <tbody>{check.afwijkingen.map((a: any, i: number) => <tr key={i}><td>{d(a.date)}</td><td>{a.employee}</td><td>{a.location}</td><td>{num(a.gepland)}</td><td>{num(a.gewerkt)}</td><td>{num(a.verschil)}</td><td><Badge s={a.soort === "niet_gepland" || a.soort === "niet_ingediend" ? "waarschuwing" : ""}>{a.soort.replace(/_/g, " ")}</Badge></td></tr>)}</tbody></table></div>}
        <div className="card table-wrap"><h3>Ingediende uren</h3><table>
          <thead><tr><th>Datum</th><th>Medewerker</th><th>Locatie</th><th>Uren</th><th>Status</th><th></th></tr></thead>
          <tbody>{ts.map((t) => <tr key={t.id}><td>{d(t.date)}</td><td>{t.employee}</td><td>{t.location}</td><td>{num(t.hours, 2)}</td><td><Badge s={t.status} /></td>
            <td>{t.status === "ingediend" && <div className="row"><button className="btn sm" onClick={() => review(t.id, "goedgekeurd")}>Goedkeuren</button><button className="btn sm" onClick={() => review(t.id, "afgekeurd")}>Afkeuren</button></div>}</td></tr>)}</tbody></table></div>
      </>)}

      {tab === "factureerbaar" && (!mon ? <Loading /> : <>
        <div className="kpis"><Kpi v={eur(mon.omzet_excl)} l={`Factureerbaar ${mon.maand} excl. btw`} /><Kpi v={num(mon.weekbriefjes.totaal_gewerkt)} l="Uren gewerkt" /><Kpi v={mon.afwijkingen} l="Afwijkingen" /></div>
        <div className="card table-wrap"><table>
          <thead><tr><th>Locatie</th><th>Klant</th><th>Gewerkt (goedgekeurd)</th><th>Contracturen</th><th>Factureerbaar</th><th>Meerwerk ter beoordeling</th><th>Tarief</th><th>Bedrag excl.</th></tr></thead>
          <tbody>{mon.factureerbaar.map((b: any) => <tr key={b.location_id}><td>{b.location}</td><td>{b.customer}</td><td>{num(b.gewerkt_goedgekeurd, 2)}</td><td>{num(b.contracturen, 2)}</td><td>{num(b.factureerbaar, 2)}</td><td>{b.meerwerk_ter_beoordeling ? <Badge s="waarschuwing">{num(b.meerwerk_ter_beoordeling, 2)}</Badge> : "–"}</td><td>{eur(b.uurtarief)}</td><td><b>{eur(b.bedrag_excl)}</b></td></tr>)}</tbody></table></div>
      </>)}

      {tab === "salaris" && (!mon ? <Loading /> : <>
        <div className="alert small">Indicatie ter voorbereiding van de loonverwerking. Definitieve berekening (loonheffing, cao-toeslagen) gebeurt in uw salarispakket of door uw accountant.</div>
        <div className="card table-wrap"><table>
          <thead><tr><th>Medewerker</th><th>Contract/wk</th><th>Totaal uren</th><th>Regulier</th><th>Weekend</th><th>Uurloon</th><th>Bruto-indicatie</th><th>Niet goedgekeurd</th></tr></thead>
          <tbody>{mon.salaris.map((s: any) => <tr key={s.employee_id}><td>{s.name}</td><td>{num(s.contracturen_week)}</td><td>{num(s.totaal_uren, 2)}</td><td>{num(s.reguliere_uren, 2)}</td><td>{num(s.weekenduren, 2)}</td><td>{eur(s.uurloon)}</td><td>{eur(s.bruto_indicatie)}</td><td>{s.nog_niet_goedgekeurd ? <Badge s="waarschuwing">{num(s.nog_niet_goedgekeurd, 2)}</Badge> : "–"}</td></tr>)}</tbody></table></div>
      </>)}
    </>
  );
}
