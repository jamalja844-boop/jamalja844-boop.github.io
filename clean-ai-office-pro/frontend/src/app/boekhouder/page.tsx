"use client";
import { useState } from "react";
import { Badge, Empty, Loading, PageHead, Tabs, useToast } from "@/components/ui";
import { Exports, OpenItems, Period, PeriodPicker, presets, ProfitLoss, VatReport } from "@/components/Finance";
import { d, download, eur, useApi } from "@/lib/api";

const BASE = "/accountant";
const PATH: Record<string, string> = { verkoop: "sales", inkoop: "purchases", bank: "bank", btw: "vat", rapportages: "profit-loss" };

/** Portaal voor de externe boekhouder: alleen lezen, alleen de vrijgegeven onderdelen. */
export default function Boekhouder() {
  const { data: o, error } = useApi<any>(`${BASE}/overview`);
  const [tab, setTab] = useState("");
  const [period, setPeriod] = useState<Period>(presets()[1][1]);
  const cur = tab || o?.onderdelen[0]?.code;
  const kind = cur === "verkoop" ? "debiteuren" : cur === "inkoop" ? "crediteuren" : null;
  const { data, error: err } = useApi<any>(cur ? `${BASE}/${PATH[cur]}?start=${period.start}&end=${period.end}` : null);
  const { data: open } = useApi<any>(kind ? `${BASE}/open-items/${kind}` : null);
  const toast = useToast();
  if (!o) return <Loading error={error} />;
  const ok = (e: any) => toast(e.message);
  const exp = (name: string) => <Exports base={BASE} name={name} period={period} toast={toast} />;
  // Bij wisselen van tabblad is de vorige lijst nog even geladen; toon alleen gegevens van de juiste soort
  const list = Array.isArray(data) ? data : null;
  return (
    <>
      <PageHead title="Boekhoudersportaal" sub={`${o.bedrijf} · U kunt alles bekijken en downloaden, niets wijzigen.`} />
      {o.onderdelen.length === 0 ? <div className="card"><Empty>Er zijn nog geen onderdelen voor u vrijgegeven.</Empty></div> : <>
        <Tabs tabs={o.onderdelen.map((x: any) => [x.code, x.naam])} value={cur} onChange={setTab} />
        <PeriodPicker value={period} onChange={setPeriod} />
        {err && <div className="alert bad">{err}</div>}
        {cur === "btw" && (data?.rubrieken ? <VatReport v={data} actions={exp("btw")} /> : <Loading />)}
        {cur === "rapportages" && (data?.maanden ? <ProfitLoss p={data} actions={exp("winst-verlies")} /> : <Loading />)}
        {cur === "verkoop" && <div className="card table-wrap"><div className="row head"><h3>Verkoopfacturen</h3>{exp("verkoop")}</div>{!list ? <Loading /> : list.length === 0 ? <Empty>Geen facturen in deze periode.</Empty> : <table>
          <thead><tr><th>Nummer</th><th>Klant</th><th>Datum</th><th className="r">Excl.</th><th className="r">Btw</th><th className="r">Incl.</th><th className="r">Betaald</th><th>Status</th><th /></tr></thead>
          <tbody>{list.map((i) => <tr key={i.id}><td><b>{i.number}</b>{i.vat_reverse && <div className="small muted">btw verlegd</div>}</td><td>{i.customer}</td><td>{d(i.invoice_date)}</td><td className="r">{eur(i.amount_excl)}</td><td className="r">{eur(i.vat_amount)}</td><td className="r">{eur(i.amount_incl)}</td><td className="r">{eur(i.paid_amount)}</td><td><Badge s={i.status} /></td>
            <td className="r"><button className="btn sm" onClick={() => download(`${BASE}/sales/${i.id}/pdf`, `${i.number}.pdf`).catch(ok)}>PDF</button></td></tr>)}</tbody></table>}</div>}
        {cur === "inkoop" && <div className="card table-wrap"><div className="row head"><h3>Inkoopfacturen</h3>{exp("inkoop")}</div>{!list ? <Loading /> : list.length === 0 ? <Empty>Geen facturen in deze periode.</Empty> : <table>
          <thead><tr><th>Nummer</th><th>Leverancier</th><th>Datum</th><th className="r">Excl.</th><th className="r">Btw</th><th className="r">Incl.</th><th>Status</th><th /></tr></thead>
          <tbody>{list.map((p) => <tr key={p.id}><td><b>{p.number}</b><div className="small muted">{p.invoice_number}</div></td><td>{p.supplier}</td><td>{d(p.invoice_date)}</td><td className="r">{eur(p.amount_excl)}</td><td className="r">{eur(p.vat_amount)}</td><td className="r">{eur(p.amount_incl)}</td><td><Badge s={p.status} /></td>
            <td className="r">{p.heeft_bestand && <button className="btn sm" onClick={() => download(`${BASE}/purchases/${p.id}/file`, p.file_name).catch(ok)}>Bestand</button>}</td></tr>)}</tbody></table>}</div>}
        {cur === "bank" && <div className="card table-wrap"><div className="row head"><h3>Banktransacties</h3>{exp("bank")}</div>{!list ? <Loading /> : list.length === 0 ? <Empty>Geen transacties in deze periode.</Empty> : <table>
          <thead><tr><th>Datum</th><th>Naam en omschrijving</th><th className="r">Bedrag</th><th>Status</th></tr></thead>
          <tbody>{list.map((t) => <tr key={t.id}><td>{d(t.date)}</td><td><b>{t.counterparty}</b><div className="small muted" style={{ overflowWrap: "anywhere" }}>{t.description}</div></td><td className="r">{eur(t.amount)}</td><td><Badge s={t.status} /></td></tr>)}</tbody></table>}</div>}
        {kind && open && <div style={{ marginTop: 14 }}><OpenItems key={kind} o={open} actions={exp(kind)} /></div>}
      </>}
    </>
  );
}
