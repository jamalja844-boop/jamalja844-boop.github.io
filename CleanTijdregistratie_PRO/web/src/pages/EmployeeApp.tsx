// Medewerker-app (telefoon/tablet). Werkt ook offline: acties worden lokaal bewaard en later verzonden.
import React, { useCallback, useEffect, useState } from "react";
import { api, blobUrl } from "../common/api";
import { AccountPage } from "../common/admin";
import { useAuth } from "../common/auth";
import { addDays, fmtDate, fmtHours, fmtTime, isoDate, isoWeek, mondayOf, today, uid } from "../common/format";
import { LANGS, Lang, setLang, t, useLang } from "../common/i18n";
import { queueAdd, queueAll, queueRemove } from "../common/offline";
import { PhotoButton, QrScanner } from "../common/qr";
import { Badge, DataTable, ErrorBox, Field, Link, Loading, Modal, SignaturePad, StatusBadge, errMsg, navigate, usePath, useApi, useCachedApi, useToast } from "../common/ui";

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    addEventListener("online", a); addEventListener("offline", b);
    return () => { removeEventListener("online", a); removeEventListener("offline", b); };
  }, []);
  return on;
}

/** Locatie alleen opvragen als kantoor de locatiecontrole heeft aangezet, en alleen op dit moment. */
function getPosition(mode: string): Promise<{ lat?: number; lon?: number; accuracy?: number }> {
  if (mode === "uit" || !navigator.geolocation) return Promise.resolve({});
  return new Promise((res) => navigator.geolocation.getCurrentPosition(
    (p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }),
    () => res({}), { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }));
}

function tokenFromQr(text: string): string | null {
  const m = text.match(/\/scan\/([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : /^[A-Za-z0-9_-]{16,}$/.test(text) ? text : null;
}

export function EmployeeApp() {
  const path = usePath().split("?")[0];
  const { logout } = useAuth();
  useLang();
  const online = useOnline();
  const [pending, setPending] = useState(0);
  const toast = useToast();
  const sync = useCallback(async () => {
    const q = await queueAll();
    setPending(q.length);
    if (!q.length || !navigator.onLine) return;
    try {
      const res = await api<any[]>("/api/me/sync", { body: q.map(({ label, ...a }: any) => a) });
      for (const r of res) await queueRemove(r.id);
      const bad = res.filter((r) => !r.ok);
      if (bad.length) toast(`${bad.length} offline actie(s) geweigerd: ${bad[0].fout}`, "error");
      else toast(t("synced"), "ok");
      setPending(0);
      window.dispatchEvent(new Event("clean-refresh"));
    } catch { /* later opnieuw */ }
  }, [toast]);
  useEffect(() => { sync(); const i = setInterval(sync, 30000); addEventListener("online", sync); return () => { clearInterval(i); removeEventListener("online", sync); }; }, [sync]);
  const tabs: [string, string, string][] = [["/app", "⏱", t("home")], ["/app/uren", "📋", t("my_hours")], ["/app/planning", "📅", t("planning")], ["/app/verlof", "🌴", t("leave")], ["/app/meer", "☰", t("more")]];
  let page: React.ReactNode;
  if (path === "/app" || path === "/") page = <Home pending={pending} onQueued={sync} />;
  else if (path.startsWith("/app/scan") || path.startsWith("/scan/")) page = <Scan />;
  else if (path === "/app/uren") page = <MyHours />;
  else if (path === "/app/planning") page = <MyPlanning />;
  else if (path === "/app/verlof") page = <Leave />;
  else if (path.startsWith("/app/week")) page = <WeekSheet />;
  else if (path === "/app/taken") page = <Tasks />;
  else if (path === "/app/meldingen") page = <Notifications />;
  else if (path === "/app/account") page = <AccountPage />;
  else page = <More onLogout={() => { localStorage.removeItem("clean_status"); logout(); }} />;
  return (
    <>
      <div className="mobile-top"><img src="/logo-wit.png" alt="Clean" /><div style={{ flex: 1 }} />{!online && <Badge color="amber">offline</Badge>}{pending > 0 && <Badge color="amber">{pending} wachtend</Badge>}</div>
      {!online && <div className="alert amber small" style={{ borderRadius: 0 }}>{t("offline")}</div>}
      <div className="mobile">{page}</div>
      <nav className="tabbar">{tabs.map(([to, ic, l]) => <Link key={to} to={to} className={(to === "/app" ? path === "/app" : path.startsWith(to)) ? "active" : ""}><span style={{ fontSize: 20 }}>{ic}</span>{l}</Link>)}</nav>
    </>
  );
}

function Home({ pending, onQueued }: { pending: number; onQueued: () => void }) {
  const s = useCachedApi("clean_status", () => api("/api/me/status"));
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(false);
  const [out, setOut] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); const f = () => s.reload(); addEventListener("clean-refresh", f); return () => { clearInterval(i); removeEventListener("clean-refresh", f); }; }, []);
  const offlineAction = async (kind: string, extra: any = {}) => {
    await queueAdd({ id: uid(), kind, at: new Date().toISOString(), ...extra });
    toast("Offline opgeslagen; wordt verzonden zodra er verbinding is", "info");
    onQueued();
  };
  const act = async (path: string, body: any, kind: string) => {
    setBusy(true);
    try {
      if (!navigator.onLine) { await offlineAction(kind, body); return; }
      const pos = await getPosition(s.data?.locatiecontrole || "uit");
      await api(path, { body: { ...body, ...pos } });
      s.reload();
    } catch (e: any) {
      if (e?.status === 0) await offlineAction(kind, body);
      else toast(errMsg(e), "error");
    } finally { setBusy(false); }
  };
  if (s.loading && !s.data) return <Loading />;
  if (s.error && !s.data) return <ErrorBox error={s.error} />;
  const d = s.data;
  const a = d.actief;
  const mins = a ? Math.max(0, Math.floor((now - new Date(a.start).getTime()) / 60000)) : 0;
  return (
    <div className="stack">
      <div className="card"><div className="muted small">{t("hello")}</div><h1>{d.medewerker.naam}</h1>
        <div className="row small muted"><span>{t("hours_today")}: <b>{fmtHours(d.uren_vandaag)}</b></span><span>{t("hours_week")}: <b>{fmtHours(d.uren_week)}</b></span></div></div>
      {pending > 0 && <div className="alert amber small">{pending} actie(s) wachten op verbinding.</div>}
      {a ? (
        <>
          <div className="card stack">
            <div className="row between"><b>{a.klant} · {a.locatie}</b>{a.op_pauze ? <Badge color="amber">{t("on_break")}</Badge> : <Badge color="green">{t("at_work")}</Badge>}</div>
            <div className="muted small">{t("working_since")} {fmtTime(a.start)} ({fmtHours(mins / 60)})</div>
            {a.instructies && <div className="alert small">{a.instructies}</div>}
          </div>
          <button className="big-btn red" disabled={busy} onClick={() => setOut(true)}>⏹ {t("clock_out")}</button>
          <button disabled={busy} onClick={() => act(a.op_pauze ? "/api/me/break/end" : "/api/me/break/start", {}, a.op_pauze ? "break_end" : "break_start")} style={{ justifyContent: "center", minHeight: 56 }}>
            ☕ {a.op_pauze ? t("break_end") : t("break_start")}</button>
          <div className="row"><PhotoButton label={t("photo")} onFile={async (f) => { const fd = new FormData(); fd.append("file", f); try { await api(`/api/me/entries/${a.id}/photo`, { form: fd }); toast("Foto opgeslagen", "ok"); } catch (e) { toast(errMsg(e), "error"); } }} />
            <Link to="/app/taken" className="btn">✅ {t("tasks")}</Link></div>
          {a.checklist_items.length > 0 && <Checklist entry={a} onSaved={s.reload} />}
        </>
      ) : (
        <>
          <button className="big-btn green" disabled={busy} onClick={() => navigate("/app/scan")}>▶ {t("clock_in")}</button>
          <div className="row"><button style={{ flex: 1, justifyContent: "center" }} onClick={() => navigate("/app/scan")}>▦ {t("scan_qr")}</button>
            <button style={{ flex: 1, justifyContent: "center" }} onClick={() => setPick(true)}>📍 Locatie kiezen</button></div>
        </>
      )}
      <div className="card stack">
        <h3>Vandaag gepland</h3>
        {d.diensten_vandaag.length === 0 && <div className="muted small">Geen diensten gepland.</div>}
        {d.diensten_vandaag.map((x: any) => (
          <div key={x.id} className="row between"><div><b>{x.start}–{x.eind}</b> {x.klant} · {x.locatie}<div className="small muted">{x.adres} {x.taak && `· ${x.taak}`}</div></div>
            {!a && <button className="small success" disabled={busy} onClick={() => act("/api/me/clock-in", { location_id: x.location_id }, "clock_in")}>Inklokken</button>}</div>
        ))}
      </div>
      {d.locatiecontrole !== "uit" && <p className="small muted">Bij in- en uitklokken wordt eenmalig gecontroleerd of u bij de locatie bent. Uw locatie wordt niet gevolgd en niet opgeslagen.</p>}
      {pick && <PickLocation onClose={() => setPick(false)} onPick={(id) => { setPick(false); act("/api/me/clock-in", { location_id: id }, "clock_in"); }} />}
      {out && <ClockOutModal entry={a} onClose={() => setOut(false)} onDone={async (body) => { setOut(false); await act("/api/me/clock-out", body, "clock_out"); }} />}
    </div>
  );
}

function Checklist({ entry, onSaved }: { entry: any; onSaved: () => void }) {
  const [c, setC] = useState<Record<string, boolean>>(entry.checklist || {});
  return (
    <div className="card stack">
      <h3>{t("checklist")}</h3>
      {entry.checklist_items.map((i: string) => <label key={i} className="row" style={{ fontSize: "1.05rem" }}><input type="checkbox" checked={!!c[i]} onChange={async (e) => { const n = { ...c, [i]: e.target.checked }; setC(n); try { await api("/api/me/checklist", { method: "PUT", body: { checklist: n } }); } catch { /* bij uitklokken opnieuw */ } }} />{i}</label>)}
      <div className="small muted">{Object.values(c).filter(Boolean).length} / {entry.checklist_items.length} gedaan</div>
    </div>
  );
}

function ClockOutModal({ entry, onClose, onDone }: { entry: any; onClose: () => void; onDone: (b: any) => void }) {
  const [remarks, setRemarks] = useState("");
  return (
    <Modal title={t("clock_out")} onClose={onClose}>
      <div className="stack">
        <p>{entry.klant} · {entry.locatie}<br /><span className="muted small">sinds {fmtTime(entry.start)}</span></p>
        <Field label={t("remarks")}><textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Bijv. sleutel teruggelegd, voorraad bijna op" /></Field>
        <button className="big-btn red" style={{ minHeight: 80 }} onClick={() => onDone({ remarks, checklist: entry.checklist })}>⏹ {t("clock_out")}</button>
        <button onClick={onClose}>{t("cancel")}</button>
      </div>
    </Modal>
  );
}

function PickLocation({ onClose, onPick }: { onClose: () => void; onPick: (id: number) => void }) {
  const l = useApi(() => api<any[]>("/api/me/locations"));
  return (
    <Modal title="Locatie kiezen" onClose={onClose}>
      {l.loading ? <Loading /> : l.data?.length ? <div className="stack">{l.data.map((x) => <button key={x.id} onClick={() => onPick(x.id)} style={{ justifyContent: "flex-start" }}><div style={{ textAlign: "start" }}><b>{x.klant}</b> · {x.naam}<div className="small muted">{x.adres}</div></div></button>)}</div>
        : <p className="muted">Geen locaties in uw planning. Scan de QR-code op de locatie.</p>}
    </Modal>
  );
}

function Scan() {
  const path = usePath();
  const toast = useToast();
  const [info, setInfo] = useState<any>(null);
  const [tok, setTok] = useState<string | null>(() => { const m = path.match(/\/scan\/([A-Za-z0-9_-]+)/); return m ? m[1] : null; });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!tok) return;
    if (!navigator.onLine) { setInfo({ offline: true }); return; }
    api(`/api/me/scan/${tok}`).then(setInfo).catch((e) => { toast(errMsg(e), "error"); setTok(null); });
  }, [tok]);
  const go = async (kind: "clock_in" | "clock_out") => {
    setBusy(true);
    try {
      if (!navigator.onLine) {
        await queueAdd({ id: uid(), kind, at: new Date().toISOString(), qr_token: tok });
        toast("Offline opgeslagen", "info");
      } else {
        const st = await api("/api/me/status");
        const pos = await getPosition(st.locatiecontrole);
        await api(kind === "clock_in" ? "/api/me/clock-in" : "/api/me/clock-out", { body: { qr_token: tok, ...pos } });
        toast(kind === "clock_in" ? "Ingeklokt" : "Uitgeklokt", "ok");
      }
      navigate("/app", true);
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  if (!tok) return <div className="stack"><h2>{t("scan_qr")}</h2><QrScanner onResult={(txt) => { const x = tokenFromQr(txt); if (x) setTok(x); else toast("Dit is geen Clean-locatiecode", "error"); }} onCancel={() => navigate("/app")} /></div>;
  if (!info) return <Loading />;
  if (info.offline) return <div className="stack"><div className="alert amber">Offline: locatie kan niet worden gecontroleerd, de actie wordt later verwerkt.</div>
    <button className="big-btn green" onClick={() => go("clock_in")}>▶ {t("clock_in")}</button><button className="big-btn red" onClick={() => go("clock_out")}>⏹ {t("clock_out")}</button></div>;
  return (
    <div className="stack">
      <div className="card"><div className="muted small">{info.klant}</div><h1>{info.locatie}</h1><div className="muted">{info.adres}</div>{info.instructies && <div className="alert small" style={{ marginTop: 8 }}>{info.instructies}</div>}</div>
      {info.actie === "inklokken" && <button className="big-btn green" disabled={busy} onClick={() => go("clock_in")}>▶ {t("clock_in")}</button>}
      {info.actie === "uitklokken" && <button className="big-btn red" disabled={busy} onClick={() => go("clock_out")}>⏹ {t("clock_out")}</button>}
      {info.actie === "andere_locatie" && <div className="alert red">U bent nog ingeklokt bij {info.actief?.locatie}. Klok daar eerst uit.</div>}
      <button onClick={() => navigate("/app")}>{t("back")}</button>
    </div>
  );
}

function MyHours() {
  const [mon, setMon] = useState(mondayOf(new Date()));
  const s = isoDate(mon), e = isoDate(addDays(mon, 6));
  const r = useApi(() => api(`/api/me/entries?start=${s}&end=${e}`), [s]);
  const [manual, setManual] = useState(false);
  const [y, w] = isoWeek(mon);
  return (
    <div className="stack">
      <div className="row between"><button onClick={() => setMon(addDays(mon, -7))}>‹</button><b>Week {w} · {fmtDate(s)}</b><button onClick={() => setMon(addDays(mon, 7))}>›</button></div>
      {r.loading ? <Loading /> : <>
        <div className="card"><div className="row between"><span>{t("total")}</span><b style={{ fontSize: "1.4rem" }}>{fmtHours(r.data.totaal.uren)}</b></div>
          {r.data.totaal.overuren > 0 && <div className="small muted">waarvan overuren {fmtHours(r.data.totaal.overuren)}</div>}</div>
        {r.data.regels.map((x: any) => (
          <div key={x.id} className="card"><div className="row between"><b>{fmtDate(x.datum)}</b><StatusBadge s={x.status} /></div>
            <div>{x.klant} · {x.object}</div><div className="small muted">{fmtTime(x.start)}–{x.eind ? fmtTime(x.eind) : "…"} · pauze {x.pauze_min} min · <b>{fmtHours(x.uren)}</b> {x.bron === "offline" && "· offline"}</div></div>
        ))}
      </>}
      <Link to={`/app/week/${y}/${w}`} className="btn" >📝 {t("weeksheet")} week {w}</Link>
      <button onClick={() => setManual(true)}>✍ {t("manual_hours")}</button>
      {manual && <ManualEntry onClose={() => { setManual(false); r.reload(); }} />}
    </div>
  );
}

function ManualEntry({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ location_id: "", date: today(), start: "08:00", end: "12:00", pause_min: 0, reason: "", remarks: "" });
  const l = useApi(() => api<any[]>("/api/me/locations"));
  const toast = useToast();
  return (
    <Modal title={t("manual_hours")} onClose={onClose}>
      <div className="form">
        <Field label="Locatie" full><select value={f.location_id} onChange={(e) => setF({ ...f, location_id: e.target.value })}><option value="">Kies…</option>{l.data?.map((x) => <option key={x.id} value={x.id}>{x.klant} · {x.naam}</option>)}</select></Field>
        <Field label="Datum"><input type="date" value={f.date} max={today()} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Begin"><input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
        <Field label="Eind"><input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
        <Field label="Pauze (min)"><input type="number" min={0} value={f.pause_min} onChange={(e) => setF({ ...f, pause_min: Number(e.target.value) })} /></Field>
        <Field label="Reden (verplicht)" full><input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="Bijv. telefoon was leeg" /></Field>
        <Field label={t("remarks")} full><textarea value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
      </div>
      <p className="small muted">Handmatige uren tellen pas mee na goedkeuring door uw leidinggevende.</p>
      <button className="primary" disabled={!f.location_id || f.reason.length < 3} onClick={async () => { try { await api("/api/me/manual", { body: { ...f, location_id: Number(f.location_id) } }); toast("Ingediend ter goedkeuring", "ok"); onClose(); } catch (e) { toast(errMsg(e), "error"); } }}>Indienen</button>
    </Modal>
  );
}

function MyPlanning() {
  const s = today(), e = isoDate(addDays(new Date(), 21));
  const r = useApi(() => api<any[]>(`/api/me/shifts?start=${s}&end=${e}`));
  return (
    <div className="stack"><h2>{t("planning")}</h2>
      {r.loading ? <Loading /> : r.data!.length === 0 ? <p className="muted">Geen diensten de komende 3 weken.</p> : r.data!.map((x) => (
        <div key={x.id} className="card"><b>{fmtDate(x.datum)} · {x.start}–{x.eind}</b><div>{x.klant} · {x.locatie}</div><div className="small muted">{x.adres}{x.taak && ` · ${x.taak}`}</div>
          <a className="small" href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(x.adres)}`} target="_blank" rel="noreferrer">Route (OpenStreetMap)</a></div>))}
    </div>
  );
}

function Tasks() {
  const r = useApi(() => api<any[]>("/api/me/tasks"));
  const toast = useToast();
  return (
    <div className="stack"><h2>{t("tasks")}</h2>
      {r.loading ? <Loading /> : r.data!.length === 0 ? <p className="muted">Geen openstaande taken.</p> : r.data!.map((x) => (
        <div key={x.id} className="card row between"><div><b>{x.title}</b><div className="small muted">{x.locatie} {x.due_date && `· vóór ${fmtDate(x.due_date)}`}</div><div className="small">{x.description}</div></div>
          <button className="success small" onClick={async () => { try { await api(`/api/me/tasks/${x.id}/done`, { body: { note: "" } }); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Gedaan</button></div>))}
    </div>
  );
}

function Leave() {
  const r = useApi(() => api<any[]>("/api/me/leave"));
  const toast = useToast();
  const [f, setF] = useState({ kind: "vakantie", date_from: today(), date_to: today(), hours: 8, note: "" });
  const [sick, setSick] = useState({ date_from: today(), note: "" });
  const openSick = r.data?.find((x) => x.kind === "ziek" && x.status === "gemeld");
  return (
    <div className="stack">
      <div className="card stack"><h2>{t("leave")} aanvragen</h2>
        <div className="form">
          <Field label="Soort"><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="vakantie">Vakantie</option><option value="bijzonder">Bijzonder verlof</option><option value="onbetaald">Onbetaald verlof</option></select></Field>
          <Field label={t("from")}><input type="date" value={f.date_from} onChange={(e) => setF({ ...f, date_from: e.target.value })} /></Field>
          <Field label={t("to")}><input type="date" value={f.date_to} onChange={(e) => setF({ ...f, date_to: e.target.value })} /></Field>
          <Field label="Uren"><input type="number" value={f.hours} onChange={(e) => setF({ ...f, hours: Number(e.target.value) })} /></Field>
          <Field label={t("remarks")} full><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <button className="primary" onClick={async () => { try { await api("/api/me/leave", { body: f }); toast("Aangevraagd", "ok"); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Aanvragen</button>
      </div>
      <div className="card stack"><h2>🤒 {t("sick")}</h2>
        {openSick ? <><div className="alert amber">Ziek gemeld sinds {fmtDate(openSick.date_from)}.</div><button className="success" onClick={async () => { await api(`/api/me/sick/${openSick.id}/recovered`, { method: "POST" }); r.reload(); }}>Ik ben hersteld</button></> : <>
          <Field label="Vanaf"><input type="date" value={sick.date_from} onChange={(e) => setSick({ ...sick, date_from: e.target.value })} /></Field>
          <Field label="Praktische informatie voor de planning (optioneel)"><input maxLength={300} value={sick.note} onChange={(e) => setSick({ ...sick, note: e.target.value })} placeholder="Bijv. sleutel ligt bij de receptie" /></Field>
          <p className="small muted">Vermeld géén informatie over uw ziekte of klachten. Dat hoeft en mag uw werkgever niet vragen (AVG).</p>
          <button className="danger" onClick={async () => { try { await api("/api/me/sick", { body: sick }); toast("Ziekmelding verstuurd. Beterschap!", "ok"); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Ziek melden</button></>}
      </div>
      <div className="card"><h3>Mijn aanvragen</h3>
        <DataTable search={false} rows={r.data || []} cols={[{ key: "kind", label: "Soort" }, { key: "date_from", label: t("from"), render: (x) => fmtDate(x.date_from) }, { key: "date_to", label: t("to"), render: (x) => fmtDate(x.date_to) }, { key: "status", label: "Status", render: (x) => <StatusBadge s={x.status} /> }]} /></div>
    </div>
  );
}

function WeekSheet() {
  const m = usePath().match(/\/app\/week\/(\d+)\/(\d+)/);
  const [y, w] = m ? [Number(m[1]), Number(m[2])] : isoWeek(new Date());
  const r = useApi(() => api(`/api/me/weeks/${y}/${w}`), [y, w]);
  const [sig, setSig] = useState<string | null>(null);
  const [remarks, setRemarks] = useState("");
  const toast = useToast();
  if (r.loading) return <Loading />;
  if (r.error) return <ErrorBox error={r.error} />;
  const d = r.data;
  return (
    <div className="stack">
      <h2>{t("weeksheet")} week {w} - {y}</h2>
      <div className="row"><StatusBadge s={d.status} />{d.goedgekeurd_door && <span className="small muted">goedgekeurd door {d.goedgekeurd_door}</span>}</div>
      {d.afkeurreden && <div className="alert red">Afgekeurd: {d.afkeurreden}</div>}
      <div className="card"><DataTable search={false} rows={d.regels} cols={[
        { key: "dag", label: "Dag" }, { key: "klant", label: "Klant", render: (x) => `${x.klant} · ${x.object}` },
        { key: "start", label: "Tijd", render: (x) => `${fmtTime(x.start)}–${fmtTime(x.eind)}` }, { key: "pauze_min", label: "Pauze", num: true },
        { key: "uren", label: "Uren", num: true, render: (x) => fmtHours(x.uren), total: () => fmtHours(d.totaal.uren) },
      ]} /></div>
      {d.wacht_op_goedkeuring_handmatig > 0 && <div className="alert amber small">{d.wacht_op_goedkeuring_handmatig} handmatige registratie(s) wachten nog op goedkeuring en staan niet in het totaal.</div>}
      {(d.status === "open" || d.status === "afgekeurd") && d.regels.length > 0 && (
        <div className="card stack">
          <h3>{t("sign")}</h3>
          <Field label={t("remarks")}><textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
          <SignaturePad onChange={setSig} />
          <button className="primary" disabled={!sig} onClick={async () => { try { await api(`/api/me/weeks/${y}/${w}/sign`, { body: { signature_png_b64: sig, remarks } }); toast("Ondertekend", "ok"); r.reload(); } catch (e) { toast(errMsg(e), "error"); } }}>Weekbriefje ondertekenen</button>
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const r = useApi(() => api<any[]>("/api/me/notifications"));
  useEffect(() => { api("/api/me/notifications/read", { method: "POST" }).catch(() => {}); }, []);
  return <div className="stack"><h2>{t("notifications")}</h2>{r.data?.map((n) => <div key={n.id} className="card"><b>{n.title}</b><div className="small">{n.body}</div><div className="small muted">{fmtDate(n.created_at)}</div></div>)}{r.data?.length === 0 && <p className="muted">Geen meldingen.</p>}</div>;
}

function More({ onLogout }: { onLogout: () => void }) {
  const lang = useLang();
  const changeLang = async (l: Lang) => { setLang(l); try { await api("/api/auth/language", { method: "PUT", body: { language: l } }); } catch { /* offline: alleen lokaal */ } };
  return (
    <div className="stack">
      <Field label={t("language")}><select value={lang} onChange={(e) => changeLang(e.target.value as Lang)}>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Link to="/app/taken" className="btn">✅ {t("tasks")}</Link>
      <Link to="/app/meldingen" className="btn">🔔 {t("notifications")}</Link>
      <Link to="/app/account" className="btn">🔐 Account, pincode en 2FA</Link>
      <button onClick={onLogout}>{t("logout")}</button>
      <p className="small muted">Clean Schoonmaakbedrijf B.V. · Laan van Vollenhove 2081, 3706 GS Zeist · 030-2378037</p>
    </div>
  );
}

export async function photoUrl(id: number) { return blobUrl(`/api/me/files/${id}`); }
