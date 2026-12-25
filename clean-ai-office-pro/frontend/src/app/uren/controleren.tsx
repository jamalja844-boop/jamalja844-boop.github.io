"use client";
import { useEffect, useMemo, useState } from "react";
import { MultiSelect } from "@/components/MultiSelect";
import { Badge, Empty, Field, Kpi, Loading, Modal, useToast } from "@/components/ui";
import { addDays, api, d, download, iso, weekNr, weekStart } from "@/lib/api";

type Soort = "dag" | "week" | "vier" | "maand" | "jaar" | "eigen";
type Filters = { medewerkers: number[]; klanten: number[]; objecten: number[]; statussen: string[] };
const LEEG: Filters = { medewerkers: [], klanten: [], objecten: [], statussen: [] };
const PER: [string, string][] = [["medewerker", "Medewerker"], ["klant", "Klant"], ["object", "Object"], ["dag", "Dag"], ["week", "Week"], ["maand", "Maand"]];
const BRON: Record<string, string> = { geklokt: "Geklokt", zelf: "Door de medewerker ingevuld", rooster: "Volgens het rooster, niet geklokt" };
const STAP = 250;

const uur = (v?: number | null) => (v == null ? "–" : v.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const dagNaam = (s: string) => new Date(s + "T12:00:00").toLocaleDateString("nl-NL", { weekday: "long" });
const Tijd = ({ r, k }: { r: any; k: "in" | "uit" }) => <td title={BRON[r.tijdbron]}>{!r[k] ? "–" : r.tijdbron === "rooster" ? <i className="muted">{r[k]}</i> : <b>{r[k]}</b>}</td>;

/** Maandag van week 1 van een ISO-jaar: de week waarin 4 januari valt. */
const week1 = (jaar: number) => weekStart(new Date(jaar, 0, 4, 12));

/** Begin, einde en omschrijving. Vierwekelijks: periode 1 = week 1 t/m 4; periode 13 loopt tot het einde van het weekjaar (week 52 of 53). */
export function grenzen(soort: Soort, dag: Date): [Date, Date, string] {
  const j = dag.getFullYear(), m = dag.getMonth(), ma = weekStart(dag);
  if (soort === "week") return [ma, addDays(ma, 6), `Week ${weekNr(ma)}`];
  if (soort === "maand") { const s = dag.toLocaleDateString("nl-NL", { month: "long", year: "numeric" }); return [new Date(j, m, 1, 12), new Date(j, m + 1, 0, 12), s[0].toUpperCase() + s.slice(1)]; }
  if (soort === "jaar") return [new Date(j, 0, 1, 12), new Date(j, 11, 31, 12), String(j)];
  if (soort === "vier") {
    const wj = addDays(ma, 3).getFullYear(), nr = Math.min(13, Math.ceil(weekNr(ma) / 4));
    const a = addDays(week1(wj), (nr - 1) * 28), b = nr === 13 ? addDays(week1(wj + 1), -1) : addDays(a, 27);
    return [a, b, `Periode ${nr} van ${wj} · week ${weekNr(a)} t/m ${weekNr(b)}`];
  }
  return [dag, dag, `${dag.toLocaleDateString("nl-NL", { weekday: "long" })} · week ${weekNr(dag)}`];
}

/** Haalt met de gekozen filters op; een ouder antwoord overschrijft nooit een nieuwer. */
function usePost(path: string, body: any) {
  const [data, setData] = useState<any>(null), [error, setError] = useState(""), [bezig, setBezig] = useState(true), [n, setN] = useState(0);
  const sleutel = JSON.stringify(body);
  useEffect(() => {
    let geldig = true;
    setBezig(true);
    api(path, { method: "POST", body: sleutel, headers: { "Content-Type": "application/json" } })
      .then((r) => { if (geldig) { setData(r); setError(""); setBezig(false); } }, (e) => { if (geldig) { setError(e.message); setBezig(false); } });
    return () => { geldig = false; };
  }, [path, sleutel, n]);
  return { data, error, bezig, reload: () => setN((x) => x + 1) };
}

export function Controleren({ doe }: { doe: (f: () => Promise<any>, ok: string | ((r: any) => string), na: () => void) => Promise<any> }) {
  const toast = useToast();
  const [soort, setSoort] = useState<Soort>("week");
  const [dag, setDag] = useState(() => new Date());
  const [eigen, setEigen] = useState({ a: iso(new Date()), b: iso(new Date()) });
  const [f, setF] = useState<Filters>(LEEG);
  const [vink, setVink] = useState<Set<number>>(new Set());
  const [omvangKeuze, setOmvang] = useState("gefilterd");
  const [toon, setToon] = useState(STAP);
  const [per, setPer] = useState("medewerker");
  const [rap, setRap] = useState("uitgebreid");
  const [kol, setKol] = useState<Record<string, string[]>>({});
  const [apart, setApart] = useState("");
  const [laadt, setLaadt] = useState("");
  const [pas, setPas] = useState<any>(null);

  const [van, tot, naam] = grenzen(soort, dag);
  const start = soort === "eigen" ? eigen.a : iso(van), end = soort === "eigen" ? eigen.b : iso(tot);
  const keuze = { start, end, ...f };
  const { data, error, bezig, reload } = usePost("/klok/uren/overzicht", keuze);
  const regels: any[] = useMemo(() => data?.regels ?? [], [data]);
  const gekozen = useMemo(() => regels.filter((r) => vink.has(r.id)).map((r) => r.id as number), [regels, vink]);
  const omvang = omvangKeuze === "selectie" && !gekozen.length ? "gefilterd" : omvangKeuze; // vinkjes vielen buiten het filter
  const vraag = { ...keuze, omvang, regels: omvang === "selectie" ? gekozen : [] };
  const { data: t, error: eT, bezig: telt, reload: rT } = usePost("/klok/uren/totalen", vraag);
  const klaar = () => { reload(); rT(); };
  const beheer = !!data?.mag_beheren;
  const k = data?.keuzes;
  const rapport = data?.rapporten.find((x: any) => x.id === rap);
  const kolommen = kol[rap] ?? rapport?.kolommen.filter((x: any) => x.aan).map((x: any) => x.id) ?? [];

  const periode = (s: Soort, x = new Date()) => { setSoort(s); setDag(x); setToon(STAP); };
  const zet = (v: Partial<Filters>) => {
    const n = { ...f, ...v };
    // Objecten van een klant die niet meer is gekozen, vallen weg
    if (v.klanten?.length) n.objecten = n.objecten.filter((o) => v.klanten!.includes(k.objecten.find((x: any) => x.id === o)?.klant_id));
    setF(n);
    setToon(STAP);
  };
  const vinken = (s: Set<number>) => { setVink(s); setOmvang(s.size ? "selectie" : "gefilterd"); };
  const wissel = (id: number) => { const s = new Set(gekozen); s.has(id) ? s.delete(id) : s.add(id); vinken(s); };
  const haal = async (ext: "xlsx" | "pdf") => {
    setLaadt(ext);
    try {
      await download("/klok/uren/export", (b) => `uren-${rap}-${start}-${end}.${b.type.includes("zip") ? "zip" : ext}`, { ...vraag, soort: ext, rapport: rap, kolommen, apart });
    } catch (e: any) { toast(e.message); }
    setLaadt("");
  };
  const status = (r: any, s: string, ok: string) => {
    if (s === "goedgekeurd" && r.afwijkingen.length && !confirm(`Let op bij ${r.medewerker}, ${d(r.datum)}:\n\n${r.afwijkingen.join("\n")}\n\nToch goedkeuren? De uren zelf veranderen niet.`)) return;
    doe(() => api(`/timesheets/${r.id}?status=${s}`, { method: "PATCH" }), ok, klaar);
  };
  const vandaag = new Date();
  const knoppen: [string, Soort, Date][] = [["Vandaag", "dag", vandaag], ["Deze week", "week", vandaag], ["Vorige week", "week", addDays(vandaag, -7)], ["Deze maand", "maand", vandaag],
    ["Vorige maand", "maand", new Date(vandaag.getFullYear(), vandaag.getMonth() - 1, 1, 12)], ["Vierwekelijkse periode", "vier", vandaag], ["Dit jaar", "jaar", vandaag], ["Eigen periode", "eigen", vandaag]];
  const isNu = (s: Soort, x: Date) => s === soort && (s === "eigen" || iso(grenzen(s, x)[0]) === start);
  const objecten = (k?.objecten || []).filter((o: any) => !f.klanten.length || f.klanten.includes(o.klant_id));
  const gefilterd = Object.values(f).some((x) => x.length);
  const allesAan = regels.length > 0 && gekozen.length === regels.length;
  const wat: Record<string, string> = { selectie: "aangevinkt", gefilterd: gefilterd ? "met dit filter" : "in deze periode", alles: "in de hele periode, zonder filter" };

  if (!data) return <Loading error={error} />;
  return (
    <>
      <div className="card uren-filter">
        <div className="period" role="group" aria-label="Periode">
          {knoppen.map(([l, s, x]) => <button key={l} type="button" className="chip" aria-pressed={isNu(s, x)} onClick={() => { if (s === "eigen") setEigen({ a: start, b: end }); periode(s, x); }}>{l}</button>)}
        </div>
        <div className="uren-periode">
          {soort === "eigen" ? <>
            <label>Begindatum<input type="date" value={eigen.a} max={eigen.b} onChange={(e) => e.target.value && setEigen({ a: e.target.value, b: e.target.value > eigen.b ? e.target.value : eigen.b })} /></label>
            <label>Einddatum<input type="date" value={eigen.b} min={eigen.a} onChange={(e) => e.target.value && setEigen({ a: e.target.value < eigen.a ? e.target.value : eigen.a, b: e.target.value })} /></label>
            <span className="muted">Week {weekNr(new Date(eigen.a + "T12:00:00"))} t/m {weekNr(new Date(eigen.b + "T12:00:00"))}</span>
          </> : <>
            <button type="button" className="btn" aria-label="Vorige periode" onClick={() => periode(soort, addDays(van, -1))}>‹</button>
            <span><b>{naam}</b><small>{start === end ? d(start) : `${d(start)} – ${d(end)}`}</small></span>
            <button type="button" className="btn" aria-label="Volgende periode" onClick={() => periode(soort, addDays(tot, 1))}>›</button>
          </>}
        </div>
        <div className="uren-keuzes">
          <MultiSelect label="Medewerkers" leeg="Alle medewerkers" opties={k.medewerkers} value={f.medewerkers} onChange={(v) => zet({ medewerkers: v })} />
          <MultiSelect label="Klanten" leeg="Alle klanten" opties={k.klanten} value={f.klanten} onChange={(v) => zet({ klanten: v })} />
          <MultiSelect label="Objecten" leeg={f.klanten.length ? "Alle objecten van deze klanten" : "Alle objecten"} opties={objecten} value={f.objecten} onChange={(v) => zet({ objecten: v })} />
          <MultiSelect label="Status" leeg="Alle statussen" opties={k.statussen} value={f.statussen} onChange={(v) => zet({ statussen: v })} />
        </div>
      </div>

      {error || eT ? <div className="alert bad" role="alert">{error || eT}</div> : <>
      {t && <div className={`uren-telling ${telt || bezig ? "bezig" : ""}`} aria-live="polite">
        <div className="kpis"><Kpi v={t.medewerkers} l="Medewerkers" /><Kpi v={t.klanten} l="Klanten" /><Kpi v={t.regels} l={`Urenregels ${wat[omvang]}`} /><Kpi v={uur(t.uren)} l="Totaal uren" /></div>
        <p className="small muted uren-extra"><span>Goedgekeurd <b>{uur(t.goedgekeurd)}</b></span><span>Te controleren <b>{uur(t.ingediend)}</b></span><span>Gepland <b>{uur(t.gepland)}</b></span><span>Geklokt <b>{uur(t.geklokt)}</b></span><span>Handmatig gecorrigeerd <b>{uur(t.gecorrigeerd)}</b></span>
          {t.afgekeurd > 0 && <span>Afgekeurd (telt niet mee) <b>{uur(t.afgekeurd)}</b></span>}{t.met_afwijking > 0 && <Badge s="waarschuwing">⚠ {t.met_afwijking} met een afwijking</Badge>}</p>
      </div>}

      <div className="card uren-balk">
        <div className="row">
          <button type="button" className="btn" disabled={!regels.length || allesAan} onClick={() => vinken(new Set(regels.map((r) => r.id)))}>☑ Alles aanvinken</button>
          <button type="button" className="btn" disabled={!gefilterd && !gekozen.length} onClick={() => { setF(LEEG); vinken(new Set()); }}>Selectie wissen</button>
          {beheer && <button type="button" className="btn" disabled={!t?.zonder_signaal || telt} onClick={() => confirm(`${t.zonder_signaal} urenregel(s) ${wat[omvang]} goedkeuren? Regels met een signaal of afwijking blijven open staan.`)
            && doe(() => api(`/klok/uren/goedkeuren?start=${start}&end=${end}`, { method: "POST", json: vraag }), (r) => `${r.goedgekeurd} regel(s) goedgekeurd`, klaar)}>Zonder signaal goedkeuren{t ? ` (${t.zonder_signaal})` : ""}</button>}
        </div>
        {beheer ? <div className="uren-export">
          <Field label="Wat downloaden"><select aria-label="Wat downloaden" value={omvang} onChange={(e) => setOmvang(e.target.value)}><option value="selectie" disabled={!gekozen.length}>Geselecteerde uren ({gekozen.length})</option><option value="gefilterd">Alle gefilterde uren ({regels.length})</option><option value="alles">Alle uren in de periode</option></select></Field>
          <Field label="Rapport"><select aria-label="Rapport" value={rap} onChange={(e) => setRap(e.target.value)}>{data.rapporten.map((x: any) => <option key={x.id} value={x.id}>{x.naam}</option>)}</select></Field>
          <Field label="Verdelen"><select aria-label="Verdelen" value={apart} onChange={(e) => setApart(e.target.value)}><option value="">Eén overzicht</option><option value="medewerker">Apart per medewerker</option><option value="klant">Apart per klant</option><option value="object">Apart per object</option></select></Field>
          <MultiSelect label="Kolommen" leeg="Standaard" alleTekst="Alle kolommen" opties={rapport.kolommen} value={kolommen} onChange={(v) => setKol({ ...kol, [rap]: v.length ? v : ["uren"] })} />
          <div className="uren-knoppen"><button type="button" className="btn primary" disabled={!t?.regels || telt || !!laadt} onClick={() => haal("xlsx")}>{laadt === "xlsx" ? "Bezig…" : "⬇ Excel downloaden"}</button>
            <button type="button" className="btn primary" disabled={!t?.regels || telt || !!laadt} onClick={() => haal("pdf")}>{laadt === "pdf" ? "Bezig…" : "⬇ PDF downloaden"}</button></div>
        </div> : <p className="small muted" style={{ margin: "10px 0 0" }}>Downloaden, goedkeuren en aanpassen kan met een account voor administratie of directie.</p>}
        {beheer && apart && <p className="small muted" style={{ margin: "8px 0 0" }}>PDF: een apart bestand per {apart}, samen in één zip-bestand. Excel: een extra werkblad per {apart}.</p>}
      </div>

      <div className={`card table-wrap ${bezig ? "bezig" : ""}`} aria-busy={bezig}>
        <h3>Uren per dag</h3>
        {!regels.length ? <Empty>Geen uren met deze keuze</Empty> : <table>
          <thead><tr><th><input type="checkbox" aria-label="Alle regels aanvinken" checked={allesAan} ref={(e) => { if (e) e.indeterminate = gekozen.length > 0 && !allesAan; }} onChange={() => vinken(allesAan ? new Set() : new Set(regels.map((r) => r.id)))} /></th><th>Week</th><th>Dag</th><th>Datum</th><th>Medewerker</th><th>Klant en object</th><th>In</th><th>Uit</th><th className="r">Pauze</th><th className="r">Uren</th><th>Bijzonderheden</th><th>Status</th><th></th></tr></thead>
          <tbody>{regels.slice(0, toon).map((r) => <tr key={r.id} className={vink.has(r.id) ? "sel" : ""}><td><input type="checkbox" aria-label={`${r.medewerker}, ${d(r.datum)}, ${r.object}`} checked={vink.has(r.id)} onChange={() => wissel(r.id)} /></td><td>{r.week}</td><td>{dagNaam(r.datum)}</td><td style={{ whiteSpace: "nowrap" }}>{d(r.datum)}</td><td><b>{r.medewerker}</b></td><td>{r.object}<div className="small muted">{r.klant}</div></td><Tijd r={r} k="in" /><Tijd r={r} k="uit" /><td className="r">{r.pauze == null ? "–" : `${r.pauze} min`}</td>
            <td className="r"><b>{uur(r.uren)}</b>{r.gepland != null && <div className="small muted">gepland {uur(r.gepland)}</div>}{r.geklokt != null && <div className="small muted">geklokt {uur(r.geklokt)}</div>}{r.gecorrigeerd != null && <div className="small muted">gecorrigeerd</div>}</td>
            <td className="small">{r.signalen.map((x: string) => <Badge key={x} s="waarschuwing">⚠ {x}</Badge>)}{r.afwijkingen.map((x: string) => <div key={x} className="afwijking">⚠ {x}</div>)}<div className="muted">{r.notitie.replace(/^(Geklokt|Zelf ingevuld) [\d:]+-[\d:]+(, pauze \d+ min)?(\. |$)/, "")}</div>{r.taken.length > 0 && <details><summary>Taken {r.taken.filter((x: any) => x.klaar).length}/{r.taken.length}</summary>{r.taken.map((x: any, i: number) => <div key={i}>{x.klaar ? "✅" : "⬜"} {x.ruimte}: {x.taak}</div>)}</details>}</td>
            <td><Badge s={r.status === "afgekeurd" ? "afgewezen" : r.status === "ingediend" ? "wachtend" : r.status}>{r.status === "ingediend" ? "te controleren" : r.status}</Badge></td>
            <td>{beheer && <div className="row" style={{ flexWrap: "nowrap" }}>{r.status === "ingediend" ? <>
              <button className="btn sm ok" onClick={() => status(r, "goedgekeurd", "Goedgekeurd")}>Goedkeuren</button>
              {!r.extern && <button className="btn sm" onClick={() => setPas({ ...r, reden: "" })}>Aanpassen</button>}
              <button className="btn sm" onClick={() => status(r, "afgekeurd", "Afgekeurd")}>Afkeuren</button></>
              : !r.extern && <button className="btn sm ghost" onClick={() => status(r, "ingediend", "Staat weer open voor controle")}>Heropenen</button>}</div>}</td></tr>)}</tbody></table>}
        {regels.length > toon && <p style={{ textAlign: "center" }}><button type="button" className="btn" onClick={() => setToon(toon + STAP)}>Toon meer regels ({toon} van {regels.length})</button></p>}
        {regels.some((r) => r.tijdbron === "rooster") && <p className="small muted" style={{ marginTop: 10 }}><i>Grijs en schuin</i>: niet geklokt, dit is de tijd uit het rooster. Vet: echt in- en uitgeklokt of door de medewerker ingevuld.</p>}
      </div>

      {t && t.regels > 0 && <div className="card" style={{ marginTop: 14 }}>
        <h3>Totalen</h3>
        <div className="period" role="group" aria-label="Totaal per">{PER.map(([id, l]) => <button key={id} type="button" className="chip" aria-pressed={per === id} onClick={() => setPer(id)}>Per {l.toLowerCase()}</button>)}</div>
        <div className="table-wrap"><table><thead><tr><th>{PER.find(([id]) => id === per)![1]}</th><th className="r">Regels</th><th className="r">Goedgekeurd</th><th className="r">Uren</th></tr></thead>
          <tbody>{t.per[per].map((x: any) => <tr key={x.naam}><td>{x.naam}</td><td className="r">{x.regels}</td><td className="r">{uur(x.goedgekeurd)}</td><td className="r">{uur(x.uren)}</td></tr>)}
            <tr className="tot big"><td>Totaal {wat[omvang]}</td><td className="r">{t.regels}</td><td className="r">{uur(t.goedgekeurd)}</td><td className="r">{uur(t.uren)}</td></tr></tbody></table></div>
      </div>}
      </>}

      {pas && <Modal title="Uren aanpassen" onClose={() => setPas(null)}>
        <p>{pas.medewerker} · {pas.object} · {d(pas.datum)}</p>
        <Field label="Uren"><input aria-label="Uren" type="number" step="0.25" min="0.25" max="14" value={pas.uren} onChange={(e) => setPas({ ...pas, uren: e.target.value })} /></Field>
        <Field label="Reden (de medewerker kan de aanpassing zien)"><input aria-label="Reden" value={pas.reden} onChange={(e) => setPas({ ...pas, reden: e.target.value })} /></Field>
        <button className="btn primary" disabled={!(Number(pas.uren) > 0) || pas.reden.trim().length < 3} onClick={() => doe(() => api(`/klok/uren/${pas.id}/aanpassen`, { method: "POST", json: { uren: Number(pas.uren), reden: pas.reden } }), "Aangepast", () => { setPas(null); klaar(); })}>Opslaan</button></Modal>}
    </>
  );
}
