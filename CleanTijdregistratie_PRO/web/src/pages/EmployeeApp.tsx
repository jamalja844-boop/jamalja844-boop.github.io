// Medewerker-app (telefoon/tablet). Werkt ook offline: acties worden lokaal bewaard en later verzonden.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, blobUrl } from "../common/api";
import { AccountPage } from "../common/admin";
import { useAuth } from "../common/auth";
import { addDays, fmtDate, fmtHours, fmtTime, isoDate, isoWeek, mondayOf, today } from "../common/format";
import { LANGS, Lang, setLang, t, useLang } from "../common/i18n";
import { queueAll, queueRemove } from "../common/offline";
import { PhotoButton, QrButton, QrScanner } from "../common/qr";
import { parseCode, useNfcButton } from "../nfc";
import { announce, Done, DoneCard, enqueue, isEcho, myId, offlineGuess, remember } from "../register";
import { WorkBadge, WorkList, WorkRing } from "../work";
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

const ICONS: Record<string, string> = {
  video: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  photo: "M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7",
  home: "M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8M10 20v-5.5h4V20", hours: "M12 7v5l3.2 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  plan: "M4 6h16v14H4zM4 10.5h16M8 3.5V7M16 3.5V7", leave: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  more: "M4 7h16M4 12h16M4 17h16", qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5M20 14v3M14 20h3M20 20v.01",
  nfc: "M6 8.5a7 7 0 0 1 0 7M10 6a12 12 0 0 1 0 12M14 3.8a16.5 16.5 0 0 1 0 16.4", pin: "M12 21s7-6.3 7-11.500a7 7 0 1 0-14 0C5 14.7 12 21 12 21M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  pause: "M9 5v14M15 5v14", play: "M8 5l11 7-11 7z", stop: "M6.5 6.500h11v11h-11z", tasks: "M4 6.500l1.5 1.500L8 5.500M4 13l1.5 1.500L8 12M4 19.500l1.5 1.500L8 18.500M12 7h8M12 13.500h8M12 20h8",
};
const Icon = ({ n }: { n: string }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[n]} /></svg>;

const confirmDone = (kind: "clock_in" | "clock_out", entry: any) =>
  window.dispatchEvent(new CustomEvent("clean-done", { detail: { kind: kind === "clock_in" ? "in" : "uit", entry } }));

/** Afgevinkt werk; staat ook op het toestel zodat vinkjes zonder bereik niet verloren gaan. */
const workKey = (id: number) => `clean_work_${id}`;
const savedWork = (e: any): Record<string, boolean> => ({ ...e.checklist, ...JSON.parse(localStorage.getItem(workKey(e.id)) || "{}") });

export function EmployeeApp() {
  const full = usePath();
  const path = full.split("?")[0];
  const { logout } = useAuth();
  const lang = useLang();
  const online = useOnline();
  const [pending, setPending] = useState(0);
  const toast = useToast();
  const [done, setDone] = useState<Done | null>(null);
  const show = useCallback((d: Done) => { setDone(d); announce(d, lang); }, [lang]);
  const running = useRef<Promise<void>>(Promise.resolve());
  const sync = useCallback(() => (running.current = running.current.then(async () => {
    const q = (await queueAll()).filter((a: any) => !a.emp || a.emp === myId());
    setPending(q.length);
    if (!q.length || !navigator.onLine) return;
    try {
      const res = await api<any[]>("/api/me/sync", { body: q.map(({ emp, ...a }: any) => ({ ...a, age_s: (Date.now() - Date.parse(a.at)) / 1000 })) });
      for (const r of res) await queueRemove(r.id);
      const by = new Map<string, any>(q.map((a: any) => [a.id, a]));
      const tap = res.filter((r) => by.get(r.id)?.kind === "nfc_tap"), rest = res.filter((r) => by.get(r.id)?.kind !== "nfc_tap");
      const bad = rest.filter((r) => !r.ok);
      if (bad.length) toast(`${bad.length} offline actie(s) geweigerd: ${bad[0].fout}`, "error");
      else if (rest.length) toast(t("synced"), "ok");
      for (const r of tap) {
        if (r.actie === "uitgeklokt") localStorage.removeItem(workKey(r.registratie.id));
        if (r.ok) remember(by.get(r.id).qr_token, r.registratie);
      }
      const r = tap.find((x) => !x.ok) || tap.at(-1);
      if (r) show(r.ok ? { kind: r.actie === "ingeklokt" ? "in" : r.actie === "uitgeklokt" ? "uit" : "dubbel", entry: r.registratie } : { kind: "fout", msg: r.fout });
      setPending(0);
      window.dispatchEvent(new Event("clean-refresh"));
    } catch { /* later opnieuw */ }
  }).catch(() => { /* opslag niet beschikbaar; volgende ronde opnieuw */ })), [toast, show]);
  useEffect(() => { sync(); const i = setInterval(sync, 30000); addEventListener("online", sync); return () => { clearInterval(i); removeEventListener("online", sync); }; }, [sync]);
  /** NFC-scan: meteen in- of uitklokken, zonder verdere handelingen. */
  const tap = useCallback(async (code: string, serial: string, at: number) => {
    if (isEcho({ code })) return;
    if (Date.now() - at > 15 * 60000) { toast(t("scan_again"), "error"); return; }
    setDone({ kind: "bezig" });
    const st = JSON.parse(localStorage.getItem("clean_status") || "{}");
    const pos = await getPosition(st.locatiecontrole || "uit");
    const iso = new Date(at).toISOString();
    try { await enqueue({ kind: "nfc_tap", at: iso, qr_token: code, serial, ...pos, ...(st.actief?.id ? { checklist: savedWork(st.actief) } : {}) }); }
    catch { show({ kind: "fout", msg: t("reg_storage") }); return; }
    const mine = async () => (await queueAll()).some((a: any) => a.kind === "nfc_tap" && a.at === iso);
    await sync();
    if (await mine()) { show(offlineGuess(code, iso)); window.dispatchEvent(new Event("clean-refresh")); }
  }, [sync, show, toast]);
  useEffect(() => {
    // het adres gaat meteen weg: vernieuwen of terugbladeren mag nooit opnieuw registreren
    const m = location.pathname.match(/^\/nfc\/([A-Za-z0-9_-]{8,100})$/);
    if (!m) return;
    const q = new URLSearchParams(location.search);
    navigate("/app", true);
    tap(m[1], q.get("s") || "", Number(q.get("t")) || Date.now());
  }, [full, tap]);
  useEffect(() => { const f = (e: any) => show(e.detail); addEventListener("clean-done", f); return () => removeEventListener("clean-done", f); }, [show]);
  const tabs: [string, string, string][] = [["/app", "home", t("home")], ["/app/uren", "hours", t("my_hours")], ["/app/planning", "plan", t("planning")], ["/app/verlof", "leave", t("leave")], ["/app/meer", "more", t("more")]];
  let page: React.ReactNode;
  if (path === "/app" || path === "/") page = <Home pending={pending} onQueued={sync} />;
  else if (path.startsWith("/app/scan") || path.startsWith("/scan/")) page = <Scan key={path} />;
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
      {done && <DoneCard done={done} onClose={() => setDone(null)}>
        {done.kind === "uit" && done.entry.checklist_items.length > 0 && <Work key={done.entry.id} entry={done.entry} />}
      </DoneCard>}
      <nav className="tabbar">{tabs.map(([to, ic, l]) => <Link key={to} to={to} className={(to === "/app" ? path === "/app" : path.startsWith(to)) ? "active" : ""}><Icon n={ic} />{l}</Link>)}</nav>
    </>
  );
}

function Home({ pending, onQueued }: { pending: number; onQueued: () => void }) {
  const s = useCachedApi("clean_status", () => api("/api/me/status"));
  const toast = useToast();
  const nfc = useNfcButton();
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(false);
  const [out, setOut] = useState(false);
  useEffect(() => { const f = () => s.reload(); addEventListener("clean-refresh", f); return () => removeEventListener("clean-refresh", f); }, []);
  const offlineAction = async (kind: string, extra: any = {}) => {
    await enqueue({ kind, ...extra });
    toast(t("saved_offline"), "info");
    onQueued();
  };
  const act = async (path: string, body: any, kind: string) => {
    setBusy(true);
    try {
      if (!navigator.onLine) { await offlineAction(kind, body); return true; }
      const pos = await getPosition(s.data?.locatiecontrole || "uit");
      const entry = await api(path, { body: { ...body, ...pos } });
      if (kind === "clock_in" || kind === "clock_out") confirmDone(kind, entry);
      s.reload();
      return true;
    } catch (e: any) {
      if (e?.status === 0) { await offlineAction(kind, body); return true; }
      toast(errMsg(e), "error");
      return false;
    } finally { setBusy(false); }
  };
  const upload = async (id: number, f: File, ok: string) => {
    const video = f.type.startsWith("video/");
    if (f.size > (video ? 100 : 20) * 1024 * 1024) { toast(`Dit bestand is te groot (maximaal ${video ? 100 : 20} MB)`, "error"); return; }
    setBusy(true);
    toast("Bezig met verzenden…", "info");
    try { const fd = new FormData(); fd.append("file", f); await api(`/api/me/entries/${id}/photo`, { form: fd }); toast(ok, "ok"); }
    catch (e) { toast(errMsg(e), "error"); }
    finally { setBusy(false); }
  };
  if (s.loading && !s.data) return <Loading />;
  if (s.error && !s.data) return <ErrorBox error={s.error} />;
  const d = s.data;
  const a = d.actief;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="hero">
        {a ? <>
          <div className="row between"><span className={`pill ${a.op_pauze ? "pause" : ""}`}>{a.op_pauze ? t("on_break") : t("at_work")}</span><span className="sub">{t("working_since")} {fmtTime(a.start)}</span></div>
          <Timer entry={a} />
          <b>{a.klant}</b><div className="sub">{a.locatie}{a.adres && ` · ${a.adres}`}</div>
        </> : <><div className="sub">{t("hello")}</div><h1>{d.medewerker.naam}</h1></>}
        <div className="kpis"><div>{t("hours_today")}<b>{fmtHours(d.uren_vandaag)}</b></div><div>{t("hours_week")}<b>{fmtHours(d.uren_week)}</b></div></div>
      </div>
      {pending > 0 && <div className="alert amber small">{pending} actie(s) wachten op verbinding.</div>}
      {a ? (
        <>
          {a.instructies && <div className="alert">{a.instructies}</div>}
          <button className="clock-btn out" disabled={busy} onClick={() => setOut(true)}><Icon n="stop" />{t("clock_out")}</button>
          <QrButton disabled={busy} onClick={() => navigate("/app/scan")} />
          <div className="tiles">
            <button disabled={busy} onClick={() => act(a.op_pauze ? "/api/me/break/end" : "/api/me/break/start", {}, a.op_pauze ? "break_end" : "break_start")}><Icon n={a.op_pauze ? "play" : "pause"} />{a.op_pauze ? t("break_end") : t("break_start")}</button>
            <PhotoButton icon={<Icon n="photo" />} label={t("photo")} onFile={(f) => upload(a.id, f, "Foto opgeslagen")} />
            <PhotoButton video icon={<Icon n="video" />} label={t("video")} onFile={(f) => upload(a.id, f, "Video opgeslagen")} />
            <Link to="/app/taken" className="btn"><Icon n="tasks" />{t("tasks")}</Link>
          </div>
          {a.checklist_items.length > 0 && !out && <div className="card"><Work key={a.id} entry={a} /></div>}
        </>
      ) : (
        <>
          <button className="clock-btn in" disabled={busy} onClick={() => navigate("/app/scan")}><Icon n="play" />{t("clock_in")}</button>
          <QrButton disabled={busy} onClick={() => navigate("/app/scan")} />
          <div className="tiles">{nfc.state !== "geen" && <button onClick={() => (nfc.state === "aan" ? toast(t("nfc_ready"), "info") : nfc.start())}><Icon n="nfc" />NFC</button>}
            <button onClick={() => setPick(true)}><Icon n="pin" />{t("choose_location")}</button></div>
        </>
      )}
      <div className="card stack">
        <h3>{t("today_planned")}</h3>
        {d.diensten_vandaag.length === 0 && <div className="muted small">{t("no_shifts")}</div>}
        {d.diensten_vandaag.map((x: any) => (
          <div key={x.id} className="row between"><div><b>{x.start}–{x.eind}</b> {x.klant} · {x.locatie}<div className="small muted">{x.adres} {x.taak && `· ${x.taak}`}</div></div>
            {!a && <button className="small success" disabled={busy} onClick={() => act("/api/me/clock-in", { location_id: x.location_id }, "clock_in")}>Inklokken</button>}</div>
        ))}
      </div>
      {d.locatiecontrole !== "uit" && <p className="small muted">Bij in- en uitklokken wordt eenmalig gecontroleerd of u bij de locatie bent. Uw locatie wordt niet gevolgd en niet opgeslagen.</p>}
      {pick && <PickLocation onClose={() => setPick(false)} onPick={(id) => { setPick(false); act("/api/me/clock-in", { location_id: id }, "clock_in"); }} />}
      {out && a && <Modal title={t("finish")} onClose={() => setOut(false)}><Finish entry={a} busy={busy} onDone={async (body) => { if (await act("/api/me/clock-out", body, "clock_out")) { localStorage.removeItem(workKey(a.id)); setOut(false); } }} /></Modal>}
    </div>
  );
}

function Timer({ entry }: { entry: any }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const ms = (x: string | null) => (x ? new Date(x).getTime() : now);
  const pause = entry.pauzes.reduce((n: number, p: any) => n + ms(p.eind) - ms(p.start), 0);
  const sec = Math.max(0, Math.floor((now - ms(entry.start) - pause) / 1000));
  const p2 = (n: number) => String(n).padStart(2, "0");
  return <div className="timer" role="timer">{p2(Math.floor(sec / 3600))}:{p2(Math.floor(sec / 60) % 60)}:{p2(sec % 60)}</div>;
}

function Work({ entry }: { entry: any }) {
  const toast = useToast();
  const [c, setC] = useState(() => savedWork(entry));
  const n = entry.checklist_items.filter((i: string) => c[i]).length, total = entry.checklist_items.length;
  const toggle = (i: string) => {
    const next = { ...c, [i]: !c[i] };
    setC(next);
    localStorage.setItem(workKey(entry.id), JSON.stringify(next));
    api("/api/me/checklist", { method: "PUT", body: { checklist: next, entry_id: entry.eind ? entry.id : undefined } })
      .then(() => { if (entry.eind) localStorage.removeItem(workKey(entry.id)); })
      .catch((e) => { if (entry.eind) { localStorage.removeItem(workKey(entry.id)); setC(c); toast(errMsg(e), "error"); } /* tijdens het werk gaat de lijst bij uitklokken alsnog mee */ });
  };
  return (
    <div className="stack">
      <div className="row between" style={{ flexWrap: "nowrap" }}><div><h3>{t("worklist")}</h3><div className="small muted">{n === total ? t("all_done") : t("resume_hint")}</div></div><WorkRing done={n} total={total} /></div>
      <WorkList items={entry.checklist_items} done={c} onToggle={toggle} />
    </div>
  );
}

/** Afronden: werklijst nalopen, opmerking, uitklokken. Zowel vanaf het startscherm als na scannen. */
function Finish({ entry, busy, onDone }: { entry: any; busy: boolean; onDone: (b: any) => void }) {
  const [remarks, setRemarks] = useState("");
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div><b>{entry.klant} · {entry.locatie}</b><div className="muted small">{t("working_since")} {fmtTime(entry.start)}</div></div>
      {entry.checklist_items.length > 0 && <Work entry={entry} />}
      <Field label={t("remarks")}><textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Bijv. sleutel teruggelegd, voorraad bijna op" /></Field>
      <button className="clock-btn out" disabled={busy} onClick={() => onDone({ remarks, checklist: savedWork(entry) })}><Icon n="stop" />{t("clock_out")}</button>
    </div>
  );
}

function PickLocation({ onClose, onPick }: { onClose: () => void; onPick: (id: number) => void }) {
  const l = useApi(() => api<any[]>("/api/me/locations"));
  return (
    <Modal title={t("choose_location")} onClose={onClose}>
      {l.loading ? <Loading /> : l.data?.length ? <div className="stack">{l.data.map((x) => <button key={x.id} onClick={() => onPick(x.id)} style={{ justifyContent: "flex-start" }}><div style={{ textAlign: "start" }}><b>{x.klant}</b> · {x.naam}<div className="small muted">{x.adres}</div></div></button>)}</div>
        : <p className="muted">Geen locaties in uw planning. Scan de QR-code op de locatie.</p>}
    </Modal>
  );
}

function Scan() {
  // de tag zelf wordt in App.tsx opgevangen; hier alleen de stand van NFC en de startknop
  const nfc = useNfcButton();
  const path = usePath();
  const toast = useToast();
  const tok = path.match(/\/scan\/([A-Za-z0-9_-]+)/)?.[1];
  const [info, setInfo] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!tok) return;
    if (!navigator.onLine) { setInfo({ offline: true }); return; }
    api(`/api/me/scan/${tok}`).then(setInfo).catch((e) => { if (e?.status === 0) setInfo({ offline: true }); else { toast(errMsg(e), "error"); navigate("/app/scan", true); } });
  }, [tok]);
  const go = async (kind: "clock_in" | "clock_out", extra: any = {}) => {
    setBusy(true);
    const offline = async () => { await enqueue({ kind, qr_token: tok, ...extra }); toast(t("saved_offline"), "info"); };
    try {
      if (info.offline || !navigator.onLine) await offline();
      else {
        const st = await api("/api/me/status");
        const pos = await getPosition(st.locatiecontrole);
        confirmDone(kind, await api(kind === "clock_in" ? "/api/me/clock-in" : "/api/me/clock-out", { body: { qr_token: tok, ...extra, ...pos } }));
      }
    } catch (e: any) {
      if (e?.status !== 0) { toast(errMsg(e), "error"); setBusy(false); return; }
      await offline();
    }
    const id = info.actief?.id;
    if (kind === "clock_out" && id) localStorage.removeItem(workKey(id));
    navigate("/app", true);
  };
  if (!tok) return (
    <QrScanner accept={parseCode} onResult={(x) => navigate(`/app/scan/${x}`, true)} onCancel={() => navigate("/app", true)}>
      {nfc.state === "aan" ? <span className="small">{t("nfc_ready")}</span> : nfc.state !== "geen" && <button onClick={nfc.start}><Icon n="nfc" />{t(nfc.state === "uit" ? "nfc_enable" : "nfc_scan")}</button>}
    </QrScanner>
  );
  if (!info) return <Loading />;
  if (info.offline) {
    // zonder bereik is de laatst bekende stand van het toestel het enige houvast
    const last = JSON.parse(localStorage.getItem("clean_status") || "{}").actief;
    return <div className="stack" style={{ gap: 14 }}><div className="alert amber">Offline: locatie kan niet worden gecontroleerd, de actie wordt later verwerkt.</div>
      <button className="clock-btn in" disabled={busy} onClick={() => go("clock_in")}><Icon n="play" />{t("clock_in")}</button>
      <button className="clock-btn out" disabled={busy} onClick={() => go("clock_out", last ? { checklist: savedWork(last) } : {})}><Icon n="stop" />{t("clock_out")}</button></div>;
  }
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="hero"><span className="pill">QR</span><h1 style={{ marginTop: 12 }}>{info.locatie}</h1><div className="sub">{info.klant}{info.adres && ` · ${info.adres}`}</div></div>
      {info.instructies && <div className="alert">{info.instructies}</div>}
      {info.actie === "inklokken" && <button className="clock-btn in" disabled={busy} onClick={() => go("clock_in")}><Icon n="play" />{t("clock_in")}</button>}
      {info.actie === "uitklokken" && <div className="card"><Finish entry={info.actief} busy={busy} onDone={(b) => go("clock_out", b)} /></div>}
      {info.actie === "andere_locatie" && <div className="alert red">U bent nog ingeklokt bij {info.actief?.locatie}. Klok daar eerst uit.</div>}
      <button style={{ justifyContent: "center" }} onClick={() => navigate("/app")}>{t("back")}</button>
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
          <div key={x.id} className="card"><div className="row between"><b>{fmtDate(x.datum)}</b><span className="row"><WorkBadge done={x.werk_gedaan} total={x.werk_totaal} /><StatusBadge s={x.status} /></span></div>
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
      <Link to="/app/taken" className="btn"><Icon n="tasks" />{t("tasks")}</Link>
      <Link to="/app/meldingen" className="btn">🔔 {t("notifications")}</Link>
      <Link to="/app/account" className="btn">🔐 Account, pincode en 2FA</Link>
      <button onClick={onLogout}>{t("logout")}</button>
      <p className="small muted">Clean Schoonmaakbedrijf B.V. · Laan van Vollenhove 2081, 3706 GS Zeist · 030-2378037</p>
    </div>
  );
}

export async function photoUrl(id: number) { return blobUrl(`/api/me/files/${id}`); }
