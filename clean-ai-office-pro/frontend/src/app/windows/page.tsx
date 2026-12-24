"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type RFB from "@novnc/novnc";
import { Badge, Empty, Field, Loading, Modal, PageHead, Progress, Tabs, useToast } from "@/components/ui";
import { api, download, useApi } from "@/lib/api";

const B = "/winapps";
const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toLocaleString("nl-NL", { maximumFractionDigits: 1 })} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
const when = (t: number) => new Date(t * 1000).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" });
const post = (p: string, json: any = {}) => api(`${B}${p}`, { method: "POST", json });
type T = (m: string) => void;

export default function Windows() {
  const { data: me } = useApi<any>("/auth/me");
  const { data: cfg, error, reload } = useApi<any>(me?.totp_enabled ? `${B}/settings` : null);
  const [tab, setTab] = useState("programmas");
  const toast = useToast();
  const linked = cfg?.url && cfg?.sleutel_ingesteld;
  const { data: st, error: down, reload: refresh } = useApi<any>(linked ? `${B}/status` : null, 5000);
  const head = <PageHead title="Windows-programma's" sub="Installeer en gebruik uw Windows-programma's op de server, ook als uw eigen computer uit staat" />;
  if (!me || (me.totp_enabled && !cfg)) return <>{head}<Loading error={error} /></>;
  if (!me.totp_enabled) return <>{head}<div className="card" style={{ maxWidth: 560 }}><h3>Zet eerst tweestapsverificatie aan</h3><p className="small">Vanaf deze pagina bedient u een complete server. Daarom is naast uw wachtwoord een code van uw telefoon verplicht.</p><a className="btn primary" href="/mijn-account">Tweestapsverificatie aanzetten</a></div></>;
  if (!linked) return <>{head}<Verbinden cfg={cfg} toast={toast} onDone={reload} /></>;
  return (
    <>
      {head}
      {down && <div className="alert bad">{down}</div>}
      {st && tab !== "scherm" && <div className="grid g3" style={{ marginBottom: 16 }}>
        <Meter l="Processor" pct={st.cpu} t={`${st.cpu_aantal} kernen`} />
        <Meter l="Werkgeheugen" pct={(st.ram_gebruikt / st.ram_totaal) * 100} t={`${size(st.ram_gebruikt)} van ${size(st.ram_totaal)}`} />
        <Meter l="Opslag" pct={(st.schijf_gebruikt / st.schijf_totaal) * 100} t={`${size(st.schijf_gebruikt)} van ${size(st.schijf_totaal)}`} />
      </div>}
      <Tabs tabs={[["programmas", "Programma's"], ["scherm", "Scherm"], ["bestanden", "Bestanden"], ["backups", "Back-ups"], ["server", "Server"]]} value={tab} onChange={setTab} />
      {tab === "programmas" && (st ? <Programmas st={st} toast={toast} refresh={refresh} open={() => setTab("scherm")} /> : !down && <Loading />)}
      {tab === "scherm" && <Scherm st={st} toast={toast} />}
      {tab === "bestanden" && <Bestanden toast={toast} open={() => setTab("scherm")} />}
      {tab === "backups" && <Backups st={st} toast={toast} refresh={refresh} />}
      {tab === "server" && <><Verbinden cfg={cfg} toast={toast} onDone={() => { reload(); refresh(); }} st={st} /><Logboek /></>}
    </>
  );
}

function Meter({ l, pct, t }: { l: string; pct: number; t: string }) {
  const lvl = pct >= 90 ? "bad" : pct >= 75 ? "warn" : "";
  return <div className="card meter-card"><div className="row"><b>{l}</b><span style={{ marginLeft: "auto" }}>{Math.round(pct)}%{lvl && ` · ${lvl === "bad" ? "bijna vol" : "druk"}`}</span></div><div className={`meter ${lvl}`}><Progress v={pct} /></div><div className="small muted" style={{ marginTop: 6 }}>{t}</div></div>;
}

function Verbinden({ cfg, toast, onDone, st }: { cfg: any; toast: T; onDone: () => void; st?: any }) {
  const [f, setF] = useState({ url: cfg.url || "", token: "" });
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await api(`${B}/settings`, { method: "PUT", json: f }); toast("Server gekoppeld"); setF({ ...f, token: "" }); onDone(); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  return (
    <div className="card" style={{ maxWidth: 720, marginBottom: 14 }}><h3>{cfg.sleutel_ingesteld ? "Gekoppelde server" : "Koppel uw server"}</h3>
      {st && <p className="small">{st.systeem}{st.modus === "wine" && " met Wine"}, actief sinds {when(st.sinds)}.</p>}
      {!cfg.sleutel_ingesteld && <p className="small muted">Installeer eerst het hulpprogramma op de server met uw Windows-programma's. De handleiding staat in docs/WINDOWS-PROGRAMMAS.md. Aan het eind ziet u daar het adres en de sleutel.</p>}
      <div className="form-grid"><Field label="Adres"><input placeholder="http://localhost:8770" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
        <Field label={`Sleutel${cfg.sleutel_ingesteld ? " (leeg = ongewijzigd)" : ""}`}><input type="password" autoComplete="off" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} /></Field></div>
      <button className="btn primary" disabled={busy || !f.url || (!f.token && !cfg.sleutel_ingesteld)} onClick={save}>{busy ? "Bezig…" : "Koppelen en testen"}</button></div>
  );
}

// ------------------------------------------------------------------ programma's
function Programmas({ st, toast, refresh, open }: { st: any; toast: T; refresh: () => void; open: () => void }) {
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState<any>(null);
  const run = async (p: any, a: string) => {
    if (a === "stop" && !confirm(`${p.naam} stoppen? Sla uw werk eerst op in het programma.`)) return false;
    if (a === "restart" && !confirm(`${p.naam} herstarten? Niet opgeslagen werk kan verloren gaan.`)) return false;
    setBusy(p.id);
    try { await post(`/programs/${p.id}/${a}`); toast(`${p.naam} is ${{ start: "gestart", stop: "gestopt", restart: "herstart" }[a]}`); return true; } catch (e: any) { toast(e.message); return false; } finally { setBusy(""); refresh(); }
  };
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><button className="btn primary" onClick={() => setEdit({})}>+ Programma toevoegen</button></div>
      {st.programmas.length === 0 ? <div className="card"><Empty>Nog geen programma's. Upload een installatiebestand bij Bestanden, installeer het en voeg het programma daarna hier toe.</Empty></div> :
        <div className="apps">{st.programmas.map((p: any) => <div key={p.id} className="card app">
          <div className="row"><span className="name">{p.naam}</span><span style={{ marginLeft: "auto" }}>{p.aanwezig ? <Badge s={p.actief ? "actief" : ""}>{p.actief ? "Actief" : "Gestopt"}</Badge> : <Badge s="fout">Niet gevonden</Badge>}</span></div>
          <div className="path">{p.pad}</div>
          <div className="small muted" style={{ marginBottom: 12 }}>{p.actief ? `${size(p.geheugen)} geheugen` : "Gebruikt geen geheugen"}{p.autostart && " · start automatisch"}{p.datamappen.length > 0 && " · in back-up"}</div>
          <div className="row">
            <button className="btn primary sm" disabled={busy === p.id || !p.aanwezig} onClick={async () => { if (p.actief || await run(p, "start")) open(); }}>{busy === p.id ? "Bezig…" : "Openen"}</button>
            {p.actief ? <><button className="btn sm" disabled={busy === p.id} onClick={() => run(p, "stop")}>Stoppen</button><button className="btn sm" disabled={busy === p.id} onClick={() => run(p, "restart")}>Herstarten</button></>
              : <button className="btn sm" disabled={busy === p.id || !p.aanwezig} onClick={() => run(p, "start")}>Starten</button>}
            <button className="btn sm ghost" onClick={() => setEdit(p)}>Instellen</button></div></div>)}</div>}
      {edit && <Program p={edit} toast={toast} onClose={() => setEdit(null)} onDone={() => { setEdit(null); refresh(); }} />}
    </>
  );
}

function Program({ p, toast, onClose, onDone }: { p: any; toast: T; onClose: () => void; onDone: () => void }) {
  const { data: found, error } = useApi<any[]>(p.id ? null : `${B}/discover`);
  const [f, setF] = useState({ naam: p.naam || "", pad: p.pad || "", argumenten: p.argumenten || "", autostart: p.autostart ?? true, datamappen: (p.datamappen || []).join("\n") });
  const act = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast(msg); onDone(); } catch (e: any) { toast(e.message); } };
  return (
    <Modal title={p.id ? p.naam : "Programma toevoegen"} onClose={onClose}>
      {!p.id && (found ? <Field label="Gevonden op de server"><select value={f.pad} onChange={(e) => { const x = found.find((y) => y.pad === e.target.value); setF({ ...f, pad: e.target.value, naam: x?.naam || f.naam }); }}><option value="">{found.length ? "Kies een programma…" : "Niets nieuws gevonden"}</option>{found.map((x) => <option key={x.pad} value={x.pad}>{x.map} – {x.naam}</option>)}</select></Field> : <Loading error={error} />)}
      <Field label="Naam"><input value={f.naam} onChange={(e) => setF({ ...f, naam: e.target.value })} /></Field>
      <Field label="Plaats op de server (.exe)"><input value={f.pad} onChange={(e) => setF({ ...f, pad: e.target.value })} /></Field>
      <Field label="Extra opstartopties (meestal leeg)"><input value={f.argumenten} onChange={(e) => setF({ ...f, argumenten: e.target.value })} /></Field>
      <Field label="Mappen met gegevens voor de back-up, één per regel"><textarea rows={2} style={{ minHeight: 60 }} placeholder={"C:\\Mijn administratie"} value={f.datamappen} onChange={(e) => setF({ ...f, datamappen: e.target.value })} /></Field>
      <label className="row" style={{ marginBottom: 14 }}><input type="checkbox" checked={f.autostart} onChange={(e) => setF({ ...f, autostart: e.target.checked })} /> Automatisch starten na een herstart van de server</label>
      <div className="row"><button className="btn primary" disabled={!f.naam.trim() || !f.pad.trim()} onClick={() => act(() => api(`${B}/programs${p.id ? `/${p.id}` : ""}`, { method: p.id ? "PUT" : "POST", json: { ...f, datamappen: f.datamappen.split("\n").map((x: string) => x.trim()).filter(Boolean) } }), "Programma opgeslagen")}>Opslaan</button>
        {p.id && <button className="btn ghost" onClick={() => confirm(`${p.naam} uit deze lijst halen? Het programma en de gegevens blijven op de server staan.`) && act(() => api(`${B}/programs/${p.id}`, { method: "DELETE" }), "Uit de lijst gehaald")}>Uit de lijst halen</button>}</div>
    </Modal>
  );
}

// ------------------------------------------------------------------ scherm
const keysym = (ch: string) => { const c = ch.codePointAt(0)!; return c < 0x100 ? c : 0x01000000 | c; };

function Scherm({ st, toast }: { st: any; toast: T }) {
  const box = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null), keys = useRef<HTMLInputElement>(null), rfb = useRef<RFB | null>(null);
  const [state, setState] = useState("Verbinden…");
  const [n, setN] = useState(0);
  const connect = useCallback(() => setN((x) => x + 1), []);
  useEffect(() => {
    let gone = false, r: RFB | null = null;
    setState("Verbinden…");
    (async () => {
      try {
        const [{ default: Rfb }, t] = await Promise.all([import("@novnc/novnc"), post("/screen-ticket")]);
        if (gone || !view.current) return;
        const u = new URL(`/api${B}/screen`, location.href);
        u.protocol = u.protocol.replace("http", "ws");
        u.searchParams.set("ticket", t.ticket);
        r = rfb.current = new Rfb(view.current, u.href, { credentials: { password: t.wachtwoord } });
        r.scaleViewport = true;
        r.background = "#0b1520";
        r.addEventListener("connect", () => setState(""));
        r.addEventListener("disconnect", () => { if (!gone) setState("De verbinding met het scherm is verbroken. Uw programma's draaien gewoon door."); });
        r.addEventListener("securityfailure", () => setState("Het schermwachtwoord op de server klopt niet."));
      } catch (e: any) { if (!gone) setState(e.message); }
    })();
    return () => { gone = true; rfb.current = null; r?.disconnect(); };
  }, [n]);
  const press = (...k: [number, string][]) => { const r = rfb.current; if (!r) return; k.forEach(([s, c]) => r.sendKey(s, c, true)); [...k].reverse().forEach(([s, c]) => r.sendKey(s, c, false)); r.focus(); };
  const paste = async () => { try { rfb.current?.clipboardPasteFrom(await navigator.clipboard.readText()); toast("Gekopieerde tekst staat klaar. Druk in het programma op Ctrl+V."); } catch { toast("De browser geeft geen toegang tot het klembord"); } };
  return (
    <div className="screen" ref={box}>
      <div className="bar">
        <span className="small">{st ? `${st.programmas.filter((p: any) => p.actief).length} actief` : ""}</span>
        <button className="btn sm" onClick={() => press([0xffe9, "AltLeft"], [0xff09, "Tab"])}>Wissel programma</button>
        <button className="btn sm" onClick={() => keys.current?.focus()}>Toetsenbord</button>
        <button className="btn sm" onClick={paste}>Plakken</button>
        {st?.modus === "windows" && <button className="btn sm" onClick={() => rfb.current?.sendCtrlAltDel()}>Ctrl+Alt+Del</button>}
        <button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.())}>Volledig scherm</button>
      </div>
      {/* Onzichtbaar invoerveld: alleen hiermee opent het toetsenbord van een telefoon of tablet */}
      <input ref={keys} className="keys" aria-label="Typen in het programma" autoCapitalize="off" autoComplete="off" autoCorrect="off" value=""
        onChange={(e) => { for (const ch of e.target.value) rfb.current?.sendKey(keysym(ch), null); }}
        onKeyDown={(e) => { const k = ({ Enter: 0xff0d, Backspace: 0xff08, Tab: 0xff09, Escape: 0xff1b, ArrowLeft: 0xff51, ArrowUp: 0xff52, ArrowRight: 0xff53, ArrowDown: 0xff54 } as Record<string, number>)[e.key]; if (k) { e.preventDefault(); rfb.current?.sendKey(k, e.key); } }} />
      {state && <div className="empty" style={{ color: "#cfe0ee" }}><p role="status">{state}</p>{state !== "Verbinden…" && <button className="btn" onClick={connect}>Opnieuw verbinden</button>}</div>}
      <div className="view" ref={view} />
    </div>
  );
}

// ------------------------------------------------------------------ bestanden en back-ups
function Bestanden({ toast, open }: { toast: T; open: () => void }) {
  const { data, error, reload } = useApi<any[]>(`${B}/files`);
  const [up, setUp] = useState<string | null>(null);
  const [inst, setInst] = useState<any>(null);
  const upload = async (f: File) => {
    setUp(f.name);
    try { await api(`${B}/files/${encodeURIComponent(f.name)}`, { method: "PUT", body: f }); toast(`${f.name} staat op de server`); reload(); } catch (e: any) { toast(e.message); } finally { setUp(null); }
  };
  const act = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast(msg); reload(); } catch (e: any) { toast(e.message); } };
  return (
    <div className="card table-wrap">
      <div className="row" style={{ marginBottom: 10 }}><label className="btn primary" aria-disabled={!!up}>{up ? `${up} wordt geüpload…` : "Bestand uploaden"}<input type="file" hidden disabled={!!up} onChange={(e) => { if (e.target.files?.[0]) upload(e.target.files[0]); e.target.value = ""; }} /></label></div>
      <p className="small muted">Installeer alleen programma's van de officiële website van de maker, en controleer of uw licentie gebruik op een server toestaat.</p>
      {!data ? <Loading error={error} /> : data.length === 0 ? <Empty>Nog geen bestanden.</Empty> : <table><thead><tr><th>Naam</th><th className="r">Grootte</th><th>Geplaatst</th><th /></tr></thead>
        <tbody>{data.map((f) => <tr key={f.naam}><td style={{ overflowWrap: "anywhere" }}><b>{f.naam}</b></td><td className="r">{size(f.grootte)}</td><td>{when(f.gewijzigd)}</td><td className="r">
          {/\.(exe|msi)$/i.test(f.naam) && <><button className="btn sm primary" onClick={() => setInst({ naam: f.naam, argumenten: "" })}>Installeren</button> </>}
          <button className="btn sm" onClick={() => download(`${B}/files/${encodeURIComponent(f.naam)}/download`, f.naam).catch((e) => toast(e.message))}>Downloaden</button>{" "}
          <button className="btn sm ghost" onClick={() => confirm(`${f.naam} verwijderen van de server?`) && act(() => api(`${B}/files/${encodeURIComponent(f.naam)}`, { method: "DELETE" }), "Bestand verwijderd")}>Verwijderen</button></td></tr>)}</tbody></table>}
      {inst && <Modal title={`${inst.naam} installeren`} onClose={() => setInst(null)}>
        <p>Het installatieprogramma start op de server. U klikt de stappen door op het tabblad Scherm.</p>
        <Field label="Installatieopties (meestal leeg)"><input value={inst.argumenten} onChange={(e) => setInst({ ...inst, argumenten: e.target.value })} /></Field>
        <button className="btn primary" onClick={() => act(async () => { await post("/install", inst); setInst(null); open(); }, "Installatie gestart")}>Installeren</button></Modal>}
    </div>
  );
}

function Backups({ st, toast, refresh }: { st: any; toast: T; refresh: () => void }) {
  const { data, error, reload } = useApi<any[]>(`${B}/backups`);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<string>) => { setBusy(true); try { toast(await fn()); reload(); refresh(); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  return (
    <div className="card table-wrap">
      <div className="row" style={{ marginBottom: 10 }}><button className="btn primary" disabled={busy} onClick={() => act(async () => { await post("/backups"); return "Back-up gemaakt"; })}>{busy ? "Bezig…" : "Nu back-up maken"}</button>
        {st && <label className="row">Elke dag om <select style={{ width: "auto" }} value={st.backup_uur ?? ""} onChange={(e) => act(async () => { await api(`${B}/backup-settings`, { method: "PUT", json: { uur: e.target.value === "" ? null : Number(e.target.value) } }); return "Opgeslagen"; })}><option value="">nooit</option>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select></label>}</div>
      <p className="small muted">In de back-up zitten de gegevensmappen die u per programma hebt ingesteld. Ze staan op dezelfde server: download er regelmatig een naar een andere plek.</p>
      {!data ? <Loading error={error} /> : data.length === 0 ? <Empty>Nog geen back-ups.</Empty> : <table><thead><tr><th>Gemaakt</th><th className="r">Grootte</th><th /></tr></thead><tbody>{data.map((b) => <tr key={b.naam}><td>{when(b.gewijzigd)}<div className="small muted">{b.naam}</div></td><td className="r">{size(b.grootte)}</td><td className="r">
        <button className="btn sm" onClick={() => download(`${B}/backups/${b.naam}/download`, b.naam).catch((e) => toast(e.message))}>Downloaden</button>{" "}
        <button className="btn sm ghost" disabled={busy} onClick={() => act(async () => `Teruggezet in een nieuwe map: ${(await post(`/backups/${b.naam}/restore`)).map}. Uw huidige gegevens zijn niet gewijzigd.`)}>Terugzetten</button></td></tr>)}</tbody></table>}
    </div>
  );
}

function Logboek() {
  const { data } = useApi<any>(`${B}/log`, 10000);
  return <div className="card"><h3>Logboek van de server</h3>{!data?.regels.length ? <Empty>Nog geen regels.</Empty> : <pre className="wrap small">{data.regels.join("\n")}</pre>}</div>;
}
