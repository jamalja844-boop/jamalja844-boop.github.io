"use client";
import { useState } from "react";
import { Badge, Empty, Field, Kpi, Loading, Modal, PageHead, Tabs, useToast } from "@/components/ui";
import { addDays, api, d, download, dt, iso, num, useApi, weekNr, weekStart } from "@/lib/api";

const MANIER: Record<string, string> = { qr: "QR-code", rooster: "Rooster", zelf_gekozen: "Zelf gekozen" };
const duur = (r: any) => {
  const min = (Date.now() - new Date(r.start).getTime()) / 60000 - r.pauze_minuten - (r.pauze_sinds ? (Date.now() - new Date(r.pauze_sinds).getTime()) / 60000 : 0);
  return `${Math.floor(Math.max(0, min) / 60)} u ${String(Math.floor(Math.max(0, min) % 60)).padStart(2, "0")}`;
};
const Signalen = ({ l }: { l: string[] }) => <>{l.map((x) => <Badge key={x} s="waarschuwing">⚠ {x}</Badge>)}</>;

const dagNaam = (s: string) => new Date(s + "T12:00:00").toLocaleDateString("nl-NL", { weekday: "long" });
const BRON: Record<string, string> = { geklokt: "Geklokt", zelf: "Door de medewerker ingevuld", rooster: "Volgens het rooster, niet geklokt" };
const Tijd = ({ r, k }: { r: any; k: "in" | "uit" }) => <td title={BRON[r.tijdbron]}>{!r[k] ? "–" : r.tijdbron === "rooster" ? <i className="muted">{r[k]}</i> : <b>{r[k]}</b>}</td>;

export default function Uren() {
  const [tab, setTab] = useState("nu");
  const [ws, setWs] = useState(weekStart());
  const [filter, setFilter] = useState("");
  const start = iso(ws), end = iso(addDays(ws, 6)), p = `start=${start}&end=${end}`;
  const { data: nu, error: eNu, reload: rNu } = useApi<any>(tab === "nu" ? "/klok/nu" : null, 20000);
  const { data: uren, error: eU, reload: rU } = useApi<any[]>(tab === "uren" ? `/klok/uren?${p}` : null);
  const { data: verlof, error: eV, reload: rV } = useApi<any[]>("/klok/verlof", 60000);
  const { data: obj, error: eO, reload: rO } = useApi<any>(tab === "qr" ? "/klok/objecten" : null);
  const { data: acc, error: eA, reload: rA } = useApi<any[]>(tab === "accounts" ? "/klok/accounts" : null);
  const [sluit, setSluit] = useState<any>(null);
  const [pas, setPas] = useState<any>(null);
  const [nieuw, setNieuw] = useState<any>(null);
  const toast = useToast();
  const doe = async (f: () => Promise<any>, ok: string | ((r: any) => string), na: () => void) => {
    try { const r = await f(); toast(typeof ok === "string" ? ok : ok(r)); na(); return r; } catch (e: any) { toast(e.message); }
  };
  const regels = (uren || []).filter((r) => !filter || String(r.employee_id) === filter);
  const namen = [...new Map((uren || []).map((r) => [r.employee_id, r.medewerker])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const som = (st: string) => regels.filter((r) => r.status === st).reduce((a, r) => a + r.uren, 0);

  return (
    <>
      <PageHead title="Inklokken & uren" sub="Wie werkt er nu, uren controleren, verlof, QR-codes en accounts voor het medewerkersportaal">
        {tab === "uren" && <>
          <button className="btn" aria-label="Vorige week" onClick={() => setWs(addDays(ws, -7))}>‹</button><span className="small" style={{ alignSelf: "center" }}><b>Week {weekNr(ws)}</b> · {d(start)} – {d(end)}</span><button className="btn" aria-label="Volgende week" onClick={() => setWs(addDays(ws, 7))}>›</button>
          <button className="btn" onClick={() => download(`/klok/export?${p}&soort=xlsx`, `uren-${start}.xlsx`).catch((e) => toast(e.message))}>⬇ Excel</button>
          <button className="btn" onClick={() => download(`/klok/export?${p}&soort=pdf`, `uren-${start}.pdf`).catch((e) => toast(e.message))}>⬇ PDF</button>
          <button className="btn primary" onClick={() => doe(() => api(`/klok/uren/goedkeuren?${p}`, { method: "POST" }), (r) => `${r.goedgekeurd} regel(s) zonder signaal goedgekeurd`, rU)}>Alles zonder signaal goedkeuren</button></>}
        {tab === "qr" && <button className="btn primary" onClick={() => download("/klok/qr", "qr-codes-alle-objecten.pdf").catch((e) => toast(e.message))}>⬇ Alle QR-posters</button>}
      </PageHead>
      <Tabs tabs={[["nu", "Nu aan het werk"], ["uren", "Uren controleren"], ["verlof", `Verlofaanvragen${verlof?.length ? ` (${verlof.length})` : ""}`], ["qr", "QR-codes"], ["accounts", "Accounts medewerkers"]]} value={tab} onChange={setTab} />

      {tab === "nu" && (!nu ? <Loading error={eNu} /> : <>
        <div className="kpis"><Kpi v={nu.bezig.length} l="Nu ingeklokt" /><Kpi v={nu.te_laat.length} l="Nog niet ingeklokt" /><Kpi v={nu.straks.length} l="Begint later vandaag" /><Kpi v={nu.klaar} l="Vandaag uitgeklokt" /></div>
        {nu.te_laat.length > 0 && <div className="card aandacht" style={{ marginBottom: 14 }}><h3>Had al moeten beginnen</h3><div className="table-wrap"><table><tbody>{nu.te_laat.map((r: any) => <tr key={r.shift_id}><td><b>{r.medewerker}</b></td><td>{r.object}</td><td>{r.tijd}</td><td>{r.telefoon && <a href={`tel:${r.telefoon}`}>📞 {r.telefoon}</a>}</td></tr>)}</tbody></table></div></div>}
        <div className="card table-wrap"><h3>Nu ingeklokt</h3>{!nu.bezig.length ? <Empty>Er is op dit moment niemand ingeklokt</Empty> : <table>
          <thead><tr><th>Medewerker</th><th>Object</th><th>Sinds</th><th>Gewerkt</th><th>Manier</th><th>Taken</th><th></th></tr></thead>
          <tbody>{nu.bezig.map((r: any) => <tr key={r.id}><td><b>{r.medewerker}</b> <Badge s={r.pauze_sinds ? "wachtend" : "ok"}>{r.pauze_sinds ? "pauze" : "aan het werk"}</Badge> <Signalen l={r.signalen} /></td><td>{r.object}</td><td>{dt(r.start)}</td><td>{duur(r)}</td><td>{MANIER[r.manier]}</td><td>{r.taken_klaar}/{r.taken}</td>
            <td><button className="btn sm" onClick={() => { const x = new Date(); setSluit({ ...r, datum: iso(x), tijd: x.toTimeString().slice(0, 5) }); }}>Uitklokken</button></td></tr>)}</tbody></table>}</div>
      </>)}

      {tab === "uren" && (!uren ? <Loading error={eU} /> : <>
        <div className="kpis"><Kpi v={num(som("ingediend"), 2)} l="Uren te controleren" /><Kpi v={num(som("goedgekeurd"), 2)} l="Uren goedgekeurd" /><Kpi v={regels.filter((r) => r.status === "ingediend" && r.signalen.length).length} l="Regels met een signaal" /></div>
        <div className="card table-wrap">
          <div className="row head"><h3>Uren per dag</h3><select aria-label="Medewerker" style={{ width: 220 }} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Alle medewerkers</option>{namen.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></div>
          {!regels.length ? <Empty>Geen uren in deze week</Empty> : <table>
            <thead><tr><th>Week</th><th>Dag</th><th>Datum</th><th>Medewerker</th><th>Object</th><th>In</th><th>Uit</th><th className="r">Pauze</th><th className="r">Uren</th><th>Bijzonderheden</th><th>Status</th><th></th></tr></thead>
            <tbody>{regels.map((r) => <tr key={r.id}><td>{r.week}</td><td>{dagNaam(r.datum)}</td><td style={{ whiteSpace: "nowrap" }}>{d(r.datum)}</td><td><b>{r.medewerker}</b></td><td>{r.object}</td><Tijd r={r} k="in" /><Tijd r={r} k="uit" /><td className="r" style={{ whiteSpace: "nowrap" }}>{r.pauze == null ? "–" : `${r.pauze} min`}</td><td className="r">{num(r.uren, 2)}</td>
              <td className="small"><Signalen l={r.signalen} /><div className="muted">{r.notitie.replace(/^(Geklokt|Zelf ingevuld) [\d:]+-[\d:]+(, pauze \d+ min)?(\. |$)/, "")}</div>{r.taken.length > 0 && <details><summary>Taken {r.taken.filter((x: any) => x.klaar).length}/{r.taken.length}</summary>{r.taken.map((x: any, i: number) => <div key={i}>{x.klaar ? "✅" : "⬜"} {x.ruimte}: {x.taak}</div>)}</details>}</td>
              <td><Badge s={r.status === "afgekeurd" ? "afgewezen" : r.status === "ingediend" ? "wachtend" : r.status}>{r.status}</Badge></td>
              <td><div className="row" style={{ flexWrap: "nowrap" }}>{r.status === "ingediend" ? <>
                <button className="btn sm ok" onClick={() => doe(() => api(`/timesheets/${r.id}?status=goedgekeurd`, { method: "PATCH" }), "Goedgekeurd", rU)}>Goedkeuren</button>
                {!r.extern && <button className="btn sm" onClick={() => setPas({ ...r, reden: "" })}>Aanpassen</button>}
                <button className="btn sm" onClick={() => doe(() => api(`/timesheets/${r.id}?status=afgekeurd`, { method: "PATCH" }), "Afgekeurd", rU)}>Afkeuren</button></>
                : !r.extern && <button className="btn sm ghost" onClick={() => doe(() => api(`/timesheets/${r.id}?status=ingediend`, { method: "PATCH" }), "Staat weer open voor controle", rU)}>Heropenen</button>}</div></td></tr>)}</tbody></table>}
          {regels.some((r) => r.tijdbron === "rooster") && <p className="small muted" style={{ marginTop: 10 }}><i>Grijs en schuin</i>: niet geklokt, dit is de tijd uit het rooster. Vet: echt in- en uitgeklokt of door de medewerker ingevuld.</p>}
        </div></>)}

      {tab === "verlof" && (!verlof ? <Loading error={eV} /> : <div className="card table-wrap"><h3>Wacht op uw antwoord</h3>{!verlof.length ? <Empty>Geen openstaande verlofaanvragen</Empty> : <table><tbody>{verlof.map((a) => <tr key={a.id}><td><b>{a.medewerker}</b></td><td>{d(a.start_date)} – {d(a.end_date)}</td>
        <td><div className="row">{[["goedgekeurd", "Goedkeuren"], ["afgewezen", "Afwijzen"]].map(([st, l]) => <button key={st} className={`btn sm ${st === "goedgekeurd" ? "ok" : ""}`} onClick={() => doe(() => api(`/hr/absences/${a.id}?status=${st}`, { method: "PATCH" }), `Verlof ${st}`, rV)}>{l}</button>)}</div></td></tr>)}</tbody></table>}
        <p className="small muted" style={{ marginTop: 10 }}>Goedgekeurd verlof telt direct mee in de planning. Een ziekmelding hoeft u niet goed te keuren; het voorstel voor vervanging staat in het Goedkeuringscentrum.</p></div>)}

      {tab === "qr" && (!obj ? <Loading error={eO} /> : <>
        {obj.alleen_deze_pc && <div className="alert warn"><b>Deze codes werken nu alleen op deze computer.</b> Ze verwijzen naar {obj.adres}. Telefoons kunnen daar niet bij. Hang de posters pas op als het programma op uw server met een eigen webadres draait en maak ze dan opnieuw.</div>}
        <Instellingen begin={obj.instellingen} klaar={rO} doe={doe} />
        <div className="card table-wrap"><h3>Poster per object</h3><table><thead><tr><th>Object</th><th>Klant</th><th>Adres</th><th>Afstandscontrole</th><th></th></tr></thead><tbody>{obj.objecten.map((l: any) => <tr key={l.id}><td><b>{l.naam}</b></td><td>{l.klant}</td><td>{l.adres}</td><td>{l.gps ? <Badge s="ok">kan</Badge> : <Badge>geen coördinaten</Badge>}</td>
          <td><div className="row" style={{ flexWrap: "nowrap" }}><button className="btn sm" onClick={() => download(`/klok/qr?location_id=${l.id}`, `qr-${l.naam}.pdf`).catch((e) => toast(e.message))}>⬇ Poster</button>
            <button className="btn sm ghost" onClick={() => confirm(`Nieuwe code voor ${l.naam}? De poster die er nu hangt werkt dan niet meer.`) && doe(() => api(`/klok/qr/${l.id}/vernieuwen`, { method: "POST" }), "Nieuwe code gemaakt. Print de poster opnieuw.", rO)}>Nieuwe code</button></div></td></tr>)}</tbody></table></div>
      </>)}

      {tab === "accounts" && (!acc ? <Loading error={eA} /> : <div className="card table-wrap"><h3>Toegang tot het medewerkersportaal</h3>
        <p className="small muted">Een medewerker ziet alleen de eigen diensten, uren en aanvragen. Nieuwe medewerkers voegt u toe bij <a href="/personeel">Personeel & HR</a>.</p>
        <table><thead><tr><th>Medewerker</th><th>E-mail (inlognaam)</th><th>Toegang</th><th></th></tr></thead><tbody>{acc.map((a) => <tr key={a.employee_id}><td><b>{a.medewerker}</b></td><td>{a.email || "–"}</td><td><Badge s={a.account === "actief" ? "actief" : a.account === "geblokkeerd" ? "afgewezen" : a.account ? "wachtend" : ""}>{a.account || "geen account"}</Badge></td>
          <td><div className="row" style={{ flexWrap: "nowrap" }}><button className={`btn sm ${a.account ? "" : "primary"}`} onClick={() => setNieuw({ ...a, email: a.email || "", klaar: null })}>{a.account === "geblokkeerd" ? "Weer toegang geven" : a.account ? "Nieuw wachtwoord" : "Account maken"}</button>
            {a.account && a.account !== "geblokkeerd" && <button className="btn sm ghost" onClick={() => confirm(`Toegang van ${a.medewerker} blokkeren? De uren blijven bewaard.`) && doe(() => api(`/klok/accounts/${a.employee_id}/blokkeren`, { method: "POST" }), "Toegang geblokkeerd", rA)}>Blokkeren</button>}</div></td></tr>)}</tbody></table></div>)}

      {sluit && <Modal title={`${sluit.medewerker} uitklokken`} onClose={() => setSluit(null)}>
        <p>Ingeklokt op {dt(sluit.start)} bij {sluit.object}. Vul de echte eindtijd in; de uren komen daarna bij Uren controleren met een signaal.</p>
        <div className="form-grid"><Field label="Datum"><input aria-label="Datum" type="date" value={sluit.datum} onChange={(e) => setSluit({ ...sluit, datum: e.target.value })} /></Field><Field label="Eindtijd"><input aria-label="Eindtijd" type="time" value={sluit.tijd} onChange={(e) => setSluit({ ...sluit, tijd: e.target.value })} /></Field></div>
        <button className="btn primary" disabled={!sluit.tijd || !sluit.datum} onClick={() => doe(() => api(`/klok/sessies/${sluit.id}/uitklokken`, { method: "POST", json: { datum: sluit.datum, tijd: sluit.tijd } }), "Uitgeklokt", () => { setSluit(null); rNu(); })}>Uitklokken</button></Modal>}
      {pas && <Modal title="Uren aanpassen" onClose={() => setPas(null)}>
        <p>{pas.medewerker} · {pas.object} · {d(pas.datum)}</p>
        <Field label="Uren"><input aria-label="Uren" type="number" step="0.25" min="0.25" max="14" value={pas.uren} onChange={(e) => setPas({ ...pas, uren: e.target.value })} /></Field>
        <Field label="Reden (de medewerker kan de aanpassing zien)"><input aria-label="Reden" value={pas.reden} onChange={(e) => setPas({ ...pas, reden: e.target.value })} /></Field>
        <button className="btn primary" disabled={!(Number(pas.uren) > 0) || pas.reden.trim().length < 3} onClick={() => doe(() => api(`/klok/uren/${pas.id}/aanpassen`, { method: "POST", json: { uren: Number(pas.uren), reden: pas.reden } }), "Aangepast", () => { setPas(null); rU(); })}>Opslaan</button></Modal>}
      {nieuw && <Modal title={`Account voor ${nieuw.medewerker}`} onClose={() => { setNieuw(null); rA(); }}>
        {!nieuw.klaar ? <><Field label="E-mailadres (inlognaam)"><input aria-label="E-mailadres" type="email" value={nieuw.email} onChange={(e) => setNieuw({ ...nieuw, email: e.target.value })} /></Field>
          <p className="small muted">U krijgt een tijdelijk wachtwoord te zien. Er wordt niets verstuurd; geef het zelf door.{nieuw.account && " Het huidige wachtwoord werkt daarna niet meer."}</p>
          <button className="btn primary" disabled={!nieuw.email.includes("@")} onClick={async () => { const r = await doe(() => api(`/klok/accounts/${nieuw.employee_id}`, { method: "POST", json: { email: nieuw.email } }), "Account klaar", () => {}); if (r) setNieuw({ ...nieuw, klaar: r }); }}>Tijdelijk wachtwoord maken</button></>
          : <><div className="alert ok">Klaar. Geef deze gegevens aan {nieuw.medewerker}. Het wachtwoord is maar één keer te zien.</div>
            <table><tbody><tr><td>Webadres</td><td className="mono">{nieuw.klaar.adres}</td></tr><tr><td>E-mail</td><td className="mono">{nieuw.klaar.email}</td></tr><tr><td>Tijdelijk wachtwoord</td><td className="mono"><b>{nieuw.klaar.wachtwoord}</b></td></tr></tbody></table>
            <p className="small muted" style={{ marginTop: 10 }}>Bij de eerste keer inloggen kiest de medewerker zelf een wachtwoord.</p></>}
      </Modal>}
    </>
  );
}

function Instellingen({ begin, klaar, doe }: any) {
  const [i, setI] = useState(begin);
  return (
    <div className="card" style={{ marginBottom: 14 }}><h3>Regels voor inklokken</h3>
      <div className="row" style={{ gap: 22, marginBottom: 12 }}>
        <label className="switch"><input type="checkbox" checked={i.qr_verplicht} onChange={(e) => setI({ ...i, qr_verplicht: e.target.checked })} /><span />Alleen inklokken met de QR-code</label>
        <label className="switch"><input type="checkbox" checked={i.locatie_vragen} onChange={(e) => setI({ ...i, locatie_vragen: e.target.checked })} /><span />Afstand tot het object controleren</label>
        <label className="row small">Signaal vanaf <input type="number" min={50} max={5000} step={50} style={{ width: 90 }} value={i.max_afstand_m} onChange={(e) => setI({ ...i, max_afstand_m: e.target.value })} /> meter</label>
        <button className="btn primary" onClick={() => doe(() => api("/klok/instellingen", { method: "PUT", json: { ...i, max_afstand_m: Number(i.max_afstand_m) } }), "Regels opgeslagen", klaar)}>Opslaan</button></div>
      <p className="small muted">Alleen de afstand wordt bewaard, geen plek op de kaart. Informeer uw medewerkers vooraf over deze controle. Een grote afstand blokkeert niemand; u ziet een signaal bij de uren.</p></div>
  );
}
