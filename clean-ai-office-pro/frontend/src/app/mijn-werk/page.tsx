"use client";
import { useEffect, useRef, useState } from "react";
import QrScanner from "@/components/QrScanner";
import { Badge, Field, Loading, Modal, useToast } from "@/components/ui";
import { addDays, api, iso, TOKEN_KEY, useApi, weekNr, weekStart } from "@/lib/api";
import { TALEN, vertaler } from "@/lib/portaal-i18n";

const qrUit = (s: string) => { try { return new URL(s).searchParams.get("qr"); } catch { return null; } };
const klok = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return [s / 3600, (s / 60) % 60, s % 60].map((x) => String(Math.floor(x)).padStart(2, "0")).join(":"); };

/** Eenmalig de plek opvragen; zonder toestemming of ontvangst klokt de medewerker gewoon in. */
const plek = (vragen: boolean) => new Promise<object>((ok) => {
  if (!vragen || !navigator.geolocation) return ok({});
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, nauwkeurigheid: Math.min(2000, p.coords.accuracy) }), () => ok({}), { timeout: 8000, maximumAge: 30000, enableHighAccuracy: true });
});

export default function MijnWerk() {
  const toast = useToast();
  const { data: ik } = useApi<any>("/auth/me");
  const eersteKeer = ik?.must_change_password;
  const { data: o, error, reload } = useApi<any>(ik && !eersteKeer ? "/mijn/overzicht" : null, 60000);
  const [taal, setTaal] = useState("nl");
  const [tab, setTab] = useState("vandaag");
  const [bezig, setBezig] = useState(false);
  const [scan, setScan] = useState(false);
  const [qr, setQr] = useState<{ code: string; naam: string } | null>(null);
  const [uit, setUit] = useState<any>(null);
  const [ander, setAnder] = useState("");
  const [nu, setNu] = useState(0);
  const verschil = useRef(0); // klok van de telefoon kan verkeerd staan
  const t = vertaler(taal);

  useEffect(() => { const l = localStorage.getItem("cleanoffice_taal"); if (l) setTaal(l); }, []);
  useEffect(() => { if (o && !localStorage.getItem("cleanoffice_taal")) setTaal(o.taal); if (o) { verschil.current = new Date(o.nu).getTime() - Date.now(); setNu(new Date(o.nu).getTime()); } }, [o]);
  useEffect(() => { const id = setInterval(() => setNu(Date.now() + verschil.current), 1000); return () => clearInterval(id); }, []);
  useEffect(() => { document.documentElement.lang = taal; return () => { document.documentElement.lang = "nl"; }; }, [taal]);

  const fout = (e: any) => toast(t(e.message));
  const doe = async (f: () => Promise<any>, ok?: string) => {
    setBezig(true);
    try { await f(); if (ok) toast(t(ok)); return true; } catch (e) { fout(e); return false; } finally { setBezig(false); await reload(); }
  };
  const openQr = async (code: string) => {
    setScan(false); setTab("vandaag");
    try { setQr({ code, naam: (await api(`/mijn/qr/${encodeURIComponent(code)}`)).naam }); } catch (e) { fout(e); }
  };
  const klaar = !!o;
  useEffect(() => { // geopend via de poster
    const code = new URLSearchParams(location.search).get("qr");
    if (klaar && code) { history.replaceState(null, "", "/mijn-werk"); openQr(code); }
  }, [klaar]);
  const klokIn = async (json: object) => { if (await doe(async () => api("/mijn/inklokken", { method: "POST", json: { ...json, ...(await plek(o.locatie_vragen)) } }), "ingeklokt")) { setQr(null); setAnder(""); } };
  const klokUit = async () => {
    if (await doe(async () => api("/mijn/uitklokken", { method: "POST", json: { opmerking: uit.opmerking, ...(uit.eindtijd ? { eindtijd: uit.eindtijd } : await plek(o.locatie_vragen)) } }), "uitgeklokt")) { setUit(null); setQr(null); }
  };
  const kiesTaal = async (l: string) => { setTaal(l); localStorage.setItem("cleanoffice_taal", l); if (o) await api("/mijn/taal", { method: "POST", json: { taal: l } }).catch(() => {}); };
  const dag = (s: string) => new Date(s + "T12:00:00").toLocaleDateString(taal === "ar" ? "ar-u-nu-latn" : taal, { weekday: "long", day: "numeric", month: "long" });
  const kort = (x: Date) => x.toLocaleDateString(taal === "ar" ? "ar-u-nu-latn" : taal, { day: "numeric", month: "short" });
  const uur = (s: string) => new Date(s).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
  const getal = (n: number) => new Intl.NumberFormat(taal === "ar" ? "ar-u-nu-latn" : taal, { maximumFractionDigits: 2 }).format(n);

  const s = o?.sessie;
  const vandaag = o?.diensten.filter((x: any) => x.datum === o.vandaag) ?? [], straks = o?.diensten.filter((x: any) => x.datum > o.vandaag) ?? [];
  const pauzeMs = s ? s.pauze_minuten * 60000 + (s.pauze_sinds ? nu - new Date(s.pauze_sinds).getTime() : 0) : 0;
  const werkMs = s ? nu - new Date(s.start).getTime() - pauzeMs : 0;

  return (
    <div className="portaal" dir={taal === "ar" ? "rtl" : "ltr"}>
      <header className="p-kop">
        <div className="p-balk">
          <img src="/clean-schoonmaakbedrijf-logo-wit.png" alt="Clean Schoonmaakbedrijf" />
          <select aria-label={t("taal")} value={taal} onChange={(e) => kiesTaal(e.target.value)}>{Object.entries(TALEN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button type="button" onClick={() => { localStorage.removeItem(TOKEN_KEY); location.href = "/login?next=/mijn-werk"; }}>{t("uitloggen")}</button>
        </div>
        {o && <><h1>{t("hallo")} {o.naam.split(" ")[0]}</h1><p>{dag(o.vandaag)}</p></>}
      </header>

      <main className="p-inhoud">
        {eersteKeer ? <Wachtwoord t={t} /> : !o ? <Loading error={error} /> : <>
          {tab === "vandaag" && (s ? <>
            <section className={`p-kaart p-timer ${s.pauze_sinds ? "pauze" : ""}`}>
              <span className="p-status"><i />{t(s.pauze_sinds ? "pauze" : "aan_het_werk")}</span>
              <div className="p-klok" dir="ltr">{klok(werkMs)}</div>
              <b>{s.object.naam}</b>
              <p>{t("sinds")} {uur(s.start)}{pauzeMs >= 60000 && ` · ${t("pauze")} ${Math.floor(pauzeMs / 60000)} min`}</p>
              <button className="p-knop rood" disabled={bezig} onClick={() => setUit({ opmerking: "", eindtijd: "" })}>{t("uitklokken")}</button>
              <button className="p-knop licht" disabled={bezig} onClick={() => doe(() => api("/mijn/pauze", { method: "POST", json: { aan: !s.pauze_sinds } }))}>{t(s.pauze_sinds ? "pauze_stop" : "pauze_start")}</button>
            </section>
            {s.taken.length > 0 && <section className="p-kaart">
              <div className="p-titel"><h2>{t("taken")}</h2><Badge s="info">{s.taken.filter((x: any) => x.klaar).length}/{s.taken.length}</Badge></div>
              {s.taken.map((x: any, i: number) => (
                <label key={i} className="p-taak"><input type="checkbox" checked={x.klaar} disabled={bezig} onChange={(e) => doe(() => api("/mijn/taken", { method: "POST", json: { nummer: i, klaar: e.target.checked } }))} />
                  <span><b>{x.taak}</b><small>{x.ruimte}</small></span></label>))}
            </section>}
          </> : <>
            {qr ? <section className="p-kaart p-timer">
              <span className="p-status"><i />QR</span><b className="p-groot">{qr.naam}</b>
              <button className="p-knop" disabled={bezig} onClick={() => klokIn({ qr: qr.code })}>{t("inklokken")}</button>
              <button className="p-knop licht" onClick={() => setQr(null)}>{t("sluiten")}</button>
            </section> : <button className="p-scan" onClick={() => setScan(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8h3v3H8zM13.5 8H16v3h-2.5zM8 13.5h3V16H8zM13.5 13.5H16V16" /></svg>
              <span><b>{t("scan")}</b><small>{t("scan_uitleg")}</small></span></button>}
            <section className="p-kaart"><h2>{t("jouw_diensten")}</h2>
              {!vandaag.length && <p className="muted">{t("geen_dienst")}</p>}
              {vandaag.map((x: any) => <div key={x.id} className="p-dienst"><div><b>{x.object.naam}</b><small><span dir="ltr">{x.start} – {x.eind}</span> · <bdi>{x.object.adres}</bdi></small></div>
                {x.gedaan ? <Badge s="ok">✓ {t("gedaan")}</Badge> : !o.qr_verplicht && <button className="btn primary" disabled={bezig} onClick={() => klokIn({ shift_id: x.id })}>{t("inklokken")}</button>}</div>)}
              {!o.qr_verplicht && o.locaties.length > 0 && <div className="p-ander"><select aria-label={t("ander_object")} value={ander} onChange={(e) => setAnder(e.target.value)}><option value="">{t("ander_object")}…</option>{o.locaties.map((l: any) => <option key={l.id} value={l.id}>{l.naam}</option>)}</select>
                {ander && <button className="btn primary" disabled={bezig} onClick={() => klokIn({ location_id: Number(ander) })}>{t("inklokken")}</button>}</div>}
              {o.qr_verplicht && vandaag.some((x: any) => !x.gedaan) && <p className="small muted">{t("qr_nodig")}</p>}
            </section>
            {straks.length > 0 && <section className="p-kaart"><h2>{t("komend")}</h2>{straks.map((x: any) => <div key={x.id} className="p-dienst"><div><b>{x.object.naam}</b><small>{dag(x.datum)} · <span dir="ltr">{x.start} – {x.eind}</span></small></div></div>)}</section>}
            {o.locatie_vragen && <p className="small muted p-privacy">{t("privacy")}</p>}
          </>)}
          {tab === "uren" && <Uren t={t} dag={dag} getal={getal} kort={kort} locaties={o.locaties} doe={doe} bezig={bezig} vandaag={o.vandaag} />}
          {tab === "verlof" && <Verlof t={t} dag={dag} lijst={o.verlof} vandaag={o.vandaag} doe={doe} bezig={bezig} />}
          <a className="p-bel" href="tel:0302378037">📞 {t("bel")} · <span dir="ltr">030-2378037</span></a>
        </>}
      </main>

      {o && <nav className="p-nav">{[["vandaag", "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18"], ["uren", "M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 14h6"], ["verlof", "M12 3v3M5 6l2 2M19 6l-2 2M12 9a5 5 0 0 1 5 5H7a5 5 0 0 1 5-5M4 18h16"]].map(([k, p]) =>
        <button key={k} className={tab === k ? "on" : ""} aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={p} /></svg>{t(k)}</button>)}</nav>}

      {scan && <QrScanner t={t} accept={qrUit} onResult={openQr} onClose={() => setScan(false)} />}
      {uit && s && <Modal title={t("uitklokken")} onClose={() => setUit(null)}>
        <p><b>{s.object.naam}</b> · <span dir="ltr">{klok(werkMs)}</span></p>
        <Field label={t("opmerking")}><textarea aria-label={t("opmerking")} rows={3} maxLength={1000} value={uit.opmerking} onChange={(e) => setUit({ ...uit, opmerking: e.target.value })} /></Field>
        <Field label={t("vergeten")}><input aria-label={t("vergeten")} type="time" value={uit.eindtijd} onChange={(e) => setUit({ ...uit, eindtijd: e.target.value })} /></Field>
        <button className="p-knop rood" disabled={bezig} onClick={klokUit}>{t("uitklokken")}</button>
      </Modal>}
    </div>
  );
}

function Wachtwoord({ t }: { t: (k: string) => string }) {
  const [w, setW] = useState({ current: "", new: "" });
  const [fout, setFout] = useState(false);
  return (
    <form className="p-kaart" onSubmit={async (e) => { e.preventDefault(); try { await api("/auth/password", { method: "POST", json: w }); location.reload(); } catch { setFout(true); } }}>
      <h2>{t("ww_titel")}</h2>
      <Field label={t("ww_oud")}><input aria-label={t("ww_oud")} type="password" autoComplete="current-password" value={w.current} onChange={(e) => setW({ ...w, current: e.target.value })} /></Field>
      <Field label={t("ww_nieuw")}><input aria-label={t("ww_nieuw")} type="password" autoComplete="new-password" value={w.new} onChange={(e) => setW({ ...w, new: e.target.value })} /></Field>
      {fout && <div className="alert bad" role="alert">{t("ww_fout")}</div>}
      <button className="p-knop" disabled={!w.current || w.new.length < 10}>{t("opslaan")}</button>
    </form>
  );
}

function Uren({ t, dag, getal, kort, locaties, doe, bezig, vandaag }: any) {
  const [ws, setWs] = useState(weekStart());
  const { data, error, reload } = useApi<any>(`/mijn/uren?start=${iso(ws)}`);
  const [n, setN] = useState<any>(null);
  const zet = (k: string) => (e: any) => setN({ ...n, [k]: e.target.value });
  return <>
    <section className="p-kaart">
      <div className="p-titel"><button className="btn" aria-label={t("vorige")} onClick={() => setWs(addDays(ws, -7))}>‹</button><h2>{t("week")} {weekNr(ws)}<small>{kort(ws)} – {kort(addDays(ws, 6))}</small></h2><button className="btn" aria-label={t("volgende")} onClick={() => setWs(addDays(ws, 7))}>›</button></div>
      {!data ? <Loading error={error} /> : <>
        <div className="p-totaal"><b>{getal(data.totaal)}</b> {t("uur")}<small>{t("contract")}: {getal(data.contract)} {t("uur")}</small></div>
        {!data.regels.length && <p className="muted">{t("geen_uren")}</p>}
        {data.regels.map((r: any) => <div key={r.id} className="p-dienst"><div><b>{r.object}</b><small>{dag(r.datum)}{r.in && r.tijdbron !== "rooster" && <> · <bdi style={{ whiteSpace: "nowrap" }}>{r.in} – {r.uit}</bdi></>}</small></div><div className="p-rechts"><b>{getal(r.uren)}</b><Badge s={r.status === "afgekeurd" ? "afgewezen" : r.status === "ingediend" ? "wachtend" : r.status}>{t(r.status)}</Badge></div></div>)}
      </>}
      {locaties.length > 0 && <button className="p-knop licht" onClick={() => setN({ location_id: "", datum: vandaag, start: "", eind: "", pauze: 0, reden: "" })}>+ {t("uren_toevoegen")}</button>}
    </section>
    {n && <Modal title={t("uren_toevoegen")} onClose={() => setN(null)}>
      <form onSubmit={async (e) => { e.preventDefault(); if (await doe(() => api("/mijn/uren", { method: "POST", json: { ...n, location_id: Number(n.location_id), pauze: Number(n.pauze) } }), "verstuurd")) { setN(null); reload(); } }}>
        <Field label={t("kies_object")}><select aria-label={t("kies_object")} required value={n.location_id} onChange={zet("location_id")}><option value="">…</option>{locaties.map((l: any) => <option key={l.id} value={l.id}>{l.naam}</option>)}</select></Field>
        <Field label={t("datum")}><input aria-label={t("datum")} type="date" required max={vandaag} value={n.datum} onChange={zet("datum")} /></Field>
        <div className="form-grid"><Field label={t("begin")}><input aria-label={t("begin")} type="time" required value={n.start} onChange={zet("start")} /></Field><Field label={t("eind")}><input aria-label={t("eind")} type="time" required value={n.eind} onChange={zet("eind")} /></Field></div>
        <Field label={t("pauze_min")}><input aria-label={t("pauze_min")} type="number" min={0} max={240} value={n.pauze} onChange={zet("pauze")} /></Field>
        <Field label={t("reden")}><textarea aria-label={t("reden")} required rows={2} maxLength={500} value={n.reden} onChange={zet("reden")} /></Field>
        <button className="p-knop" disabled={bezig}>{t("versturen")}</button>
      </form></Modal>}
  </>;
}

function Verlof({ t, dag, lijst, vandaag, doe, bezig }: any) {
  const [n, setN] = useState<any>(null);
  return <>
    <section className="p-kaart"><h2>{t("verlof")}</h2>
      {!lijst.length && <p className="muted">{t("geen_verlof")}</p>}
      {lijst.map((a: any) => <div key={a.id} className="p-dienst"><div><b>{t(a.type)}</b><small>{dag(a.start_date)}{a.end_date ? ` – ${dag(a.end_date)}` : ""}</small></div>{a.type !== "ziek" && <Badge s={a.status === "aangevraagd" ? "wachtend" : a.status}>{t(a.status)}</Badge>}</div>)}
      <button className="p-knop" onClick={() => setN({ type: "verlof", start: "", eind: "" })}>{t("verlof_vragen")}</button>
      <button className="p-knop licht" onClick={() => setN({ type: "ziek", start: vandaag, eind: "" })}>{t("ziek_melden")}</button>
    </section>
    {n && <Modal title={t(n.type === "ziek" ? "ziek_melden" : "verlof_vragen")} onClose={() => setN(null)}>
      <form onSubmit={async (e) => { e.preventDefault(); if (await doe(() => api("/mijn/verlof", { method: "POST", json: { ...n, eind: n.eind || null } }), "verstuurd")) setN(null); }}>
        {n.type === "ziek" && <div className="alert">{t("ziek_uitleg")}</div>}
        <div className="form-grid"><Field label={t("begin")}><input aria-label={t("begin")} type="date" required value={n.start} onChange={(e) => setN({ ...n, start: e.target.value })} /></Field>
          <Field label={t(n.type === "ziek" ? "tot_onbekend" : "eind")}><input aria-label={t("eind")} type="date" required={n.type === "verlof"} min={n.start} value={n.eind} onChange={(e) => setN({ ...n, eind: e.target.value })} /></Field></div>
        <button className="p-knop" disabled={bezig}>{t("versturen")}</button>
      </form></Modal>}
  </>;
}
