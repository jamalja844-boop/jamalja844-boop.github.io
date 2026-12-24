// Kantoor: NFC-tags toevoegen, scannen, programmeren, testen, wijzigen, vervangen en uitschakelen.
import React, { useEffect, useRef, useState } from "react";
import { api } from "../common/api";
import { useAuth } from "../common/auth";
import { fmtDate, fmtTime } from "../common/format";
import { Badge, Confirm, ErrorBox, Field, Loading, Modal, errMsg, useApi, useToast } from "../common/ui";
import { NfcTag, useNfc, useNfcButton, writeNfc } from "../nfc";

type Tag = { id: number; label: string; locatie: string; klant: string; location_id: number; active: boolean; eigen_adres: boolean; eind: string;
  programmed_at: string | null; tested_at: string | null; last_scan_at: string | null; replaced_by: number | null };
type Edit = { id?: number; label: string; location_id: number | ""; code?: string; serial?: string };
type Found = { tag: Tag | null; ok: boolean; probleem?: string; locatie: string | null };

const when = (d: string | null) => (d ? `${fmtDate(d)} ${fmtTime(d)}` : "nog niet");
const NO_NFC = "Dit apparaat kan geen NFC-tags lezen of beschrijven. Open deze pagina op uw telefoon: in de Clean-app (Android of iPhone) of in Chrome op Android via https.";

export function NfcTags() {
  const { can } = useAuth();
  const edit = can("klanten");
  useNfc(() => { /* op deze pagina wordt een tag bekeken of beschreven, nooit gebruikt om in te klokken */ });
  const r = useApi(() => api<{ tags: Tag[]; public_url: string; https: boolean; ios: boolean; android: boolean }>("/api/nfc-tags"));
  const toast = useToast();
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Edit | null>(null);
  const [prog, setProg] = useState<Tag | null>(null);
  const [scan, setScan] = useState<{ expect?: Tag; test: boolean } | null>(null);
  const [ask, setAsk] = useState<{ text: string; run: () => Promise<Tag>; next?: (t: Tag) => void } | null>(null);
  const run = async (f: () => Promise<Tag>, next?: (t: Tag) => void) => { try { const x = await f(); r.reload(); next?.(x); } catch (e) { toast(errMsg(e), "error"); } };
  const active = (x: Tag, on: boolean) => api<Tag>(`/api/nfc-tags/${x.id}/active`, { body: { active: on } });
  const shown = (r.data?.tags || []).filter((x) => `${x.label} ${x.klant} ${x.locatie}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack">
      <div className="page-head"><h1>NFC-tags</h1>{edit && <div className="row">
        <button className="primary" onClick={() => setForm({ label: "", location_id: "" })}>+ Nieuwe NFC-tag toevoegen</button>
        <button onClick={() => setScan({ test: false })}>NFC-tag scannen</button>
        <button onClick={() => setScan({ test: true })}>NFC-tag testen</button></div>}</div>
      <ErrorBox error={r.error} />
      {r.data && !r.data.https && <div className="alert amber"><b>Het serveradres is nog {r.data.public_url}.</b> Tags werken nu alleen terwijl de app open is. Zet de server eerst op een vast https-adres; dat adres komt op de tag te staan.</div>}
      {r.data?.https && (!r.data.ios || !r.data.android) && <div className="alert amber">Tags openen de app nog niet vanzelf op {[!r.data.ios && "iPhone", !r.data.android && "Android 16 en nieuwer"].filter(Boolean).join(" en ")}. Vul de gegevens in onder Beheer → App-koppeling.</div>}
      {r.loading && !r.data ? <Loading /> : <>
        {(r.data?.tags.length || 0) > 6 && <input type="search" aria-label="Zoeken" placeholder="Zoek op naam, klant of locatie" value={q} onChange={(e) => setQ(e.target.value)} />}
        {r.data?.tags.length === 0 && <div className="card"><h2>Nog geen NFC-tags</h2><p className="muted">Voeg een tag toe, kies de klant en werklocatie en houd een lege NFC-sticker (NTAG213, 215 of 216) tegen uw telefoon.</p></div>}
        <div className="grid g2">{shown.map((x) => (
          <article key={x.id} className="card stack nfc-tag" data-off={!x.active || undefined}>
            <div className="row between" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}><div><h2 style={{ margin: 0 }}>{x.label || x.locatie}</h2><div>{x.klant} · {x.locatie}</div></div>
              {!x.active ? <Badge color="red">{x.replaced_by ? "vervangen" : "uitgeschakeld"}</Badge> : !x.eigen_adres ? <Badge color="amber">alleen met app open</Badge> : !x.programmed_at ? <Badge color="amber">nog programmeren</Badge> : x.tested_at ? <Badge color="green">actief</Badge> : <Badge color="blue">nog testen</Badge>}</div>
            <dl className="small"><div><dt>Geprogrammeerd</dt><dd>{when(x.programmed_at)}</dd></div><div><dt>Getest</dt><dd>{when(x.tested_at)}</dd></div><div><dt>Laatste scan</dt><dd>{when(x.last_scan_at)}</dd></div></dl>
            {edit && <div className="row">{x.active ? <>
              <button className="small primary" onClick={() => setProg(x)}>Programmeren</button>
              <button className="small" onClick={() => setScan({ expect: x, test: true })}>Testen</button>
              <button className="small" onClick={() => setForm({ id: x.id, label: x.label, location_id: x.location_id })}>Wijzigen</button>
              <button className="small" onClick={() => setAsk({ text: "De huidige sticker werkt daarna direct niet meer. U programmeert meteen een nieuwe sticker voor dezelfde locatie.", run: () => api(`/api/nfc-tags/${x.id}/replace`, { method: "POST" }), next: setProg })}>Vervangen</button>
              <button className="small danger" onClick={() => setAsk({ text: "Medewerkers kunnen met deze tag niet meer in- of uitklokken. U kunt hem later weer inschakelen.", run: () => active(x, false) })}>Deactiveren</button>
            </> : !x.replaced_by && <button className="small" onClick={() => run(() => active(x, true))}>Weer inschakelen</button>}</div>}
          </article>))}</div>
      </>}
      {form && <TagForm init={form} onClose={() => setForm(null)} onSaved={(x, isNew) => { setForm(null); r.reload(); if (isNew) setProg(x); else toast("Opgeslagen", "ok"); }} />}
      {prog && <Program tag={prog} onClose={() => { setProg(null); r.reload(); }} onTest={() => { setScan({ expect: prog, test: true }); setProg(null); r.reload(); }} />}
      {scan && <Scan {...scan} onClose={() => { setScan(null); r.reload(); }} onAdd={(t) => { setScan(null); setForm({ label: "", location_id: "", code: t.code, serial: t.serial }); }} />}
      {ask && <Confirm text={ask.text} danger onNo={() => setAsk(null)} onYes={() => { setAsk(null); run(ask.run, ask.next); }} />}
    </div>
  );
}

function TagForm({ init, onClose, onSaved }: { init: Edit; onClose: () => void; onSaved: (t: Tag, isNew: boolean) => void }) {
  const [f, setF] = useState(init);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const c = useApi(() => api<any[]>("/api/customers"));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    const { id, ...body } = f;
    try { onSaved(await api<Tag>(id ? `/api/nfc-tags/${id}` : "/api/nfc-tags", { method: id ? "PUT" : "POST", body }), !id); } catch (e) { setErr(errMsg(e)); setBusy(false); }
  };
  return (
    <Modal title={init.id ? "NFC-tag wijzigen" : "Nieuwe NFC-tag toevoegen"} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <ErrorBox error={err || c.error} />
        {init.code && <div className="alert">De gescande sticker wordt aan deze locatie gekoppeld.</div>}
        <Field label="Klant en werklocatie"><select required value={f.location_id} onChange={(e) => setF({ ...f, location_id: Number(e.target.value) || "" })}><option value="">Kies…</option>
          {c.data?.map((k) => <optgroup key={k.id} label={k.name}>{k.locaties.filter((l: any) => l.active || l.id === init.location_id).map((l: any) => <option key={l.id} value={l.id}>{k.name} · {l.name}</option>)}</optgroup>)}</select></Field>
        <Field label="Plek van de tag (optioneel)"><input maxLength={100} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Bijv. Voordeur" /></Field>
        <button className="primary" disabled={busy || !f.location_id}>Opslaan</button>
      </form>
    </Modal>
  );
}

function Program({ tag, onClose, onTest }: { tag: Tag; onClose: () => void; onTest: () => void }) {
  const nfc = useNfcButton();
  const a = useApi(() => api<{ url: string; android_app: string }>(`/api/nfc-tags/${tag.id}/program`, { method: "POST" }), [tag.id]);
  const [st, setSt] = useState<"klaar" | "schrijven" | "gelukt">("klaar");
  const [err, setErr] = useState("");
  const ctl = useRef<AbortController | null>(null);
  useEffect(() => () => ctl.current?.abort(), []);
  const write = async () => {
    setErr(""); setSt("schrijven");
    ctl.current = new AbortController();
    try {
      const serial = await writeNfc(a.data!.url, a.data!.android_app, ctl.current.signal);
      await api(`/api/nfc-tags/${tag.id}/programmed`, { body: { serial } });
      setSt("gelukt");
    } catch (e: any) {
      setSt("klaar");
      if (!ctl.current.signal.aborted) setErr(`Programmeren mislukt: ${errMsg(e)}`);
    }
  };
  return (
    <Modal title="NFC-tag programmeren" onClose={onClose}>
      <div className="stack">
        <div><b>{tag.klant} · {tag.locatie}</b><div className="muted small">{tag.label}</div></div>
        <ErrorBox error={err || a.error} />
        {st === "gelukt" ? <><div className="alert green">De tag is geprogrammeerd. Test hem meteen, voordat u hem opplakt.</div><button className="primary" onClick={onTest}>Nu testen</button></>
          : nfc.state === "geen" ? <><div className="alert amber">{NO_NFC}</div>
            {a.data && <Field label="Of zet dit adres met een andere NFC-schrijfapp op de tag, en test hem daarna hier"><input readOnly value={a.data.url} onFocus={(e) => e.target.select()} /></Field>}</>
          : nfc.state === "uit" ? <><div className="alert amber">NFC staat uit op dit toestel.</div><button className="primary" onClick={nfc.start}>NFC inschakelen</button></>
          : st === "schrijven" ? <><div className="alert nfc-wait"><div className="spinner" />Houd de NFC-tag tegen de telefoon en houd hem stil. Bij een iPhone: bovenkant van het toestel.</div><button onClick={() => ctl.current?.abort()}>Annuleren</button></>
          : <><p>De inhoud van de tag wordt vervangen. Een tag die nu voor een ander systeem wordt gebruikt, werkt daar daarna niet meer.</p>
            <button className="primary" disabled={!a.data} onClick={write}>Tag programmeren</button></>}
      </div>
    </Modal>
  );
}

/** Tag uitlezen zonder iemand in of uit te klokken. */
function Scan({ expect, test, onClose, onAdd }: { expect?: Tag; test: boolean; onClose: () => void; onAdd: (t: NfcTag) => void }) {
  const [res, setRes] = useState<{ tag: NfcTag; found: Found } | null>(null);
  const [err, setErr] = useState("");
  const nfc = useNfc(async (tag) => {
    setErr(""); setRes(null);
    navigator.vibrate?.(60);
    if (!tag.code) { setErr("Deze tag is leeg. Voeg een nieuwe NFC-tag toe en programmeer hem."); return; }
    try { setRes({ tag, found: await api<Found>("/api/nfc-tags/lookup", { body: { code: tag.code, serial: tag.serial, test } }) }); } catch (e) { setErr(errMsg(e)); }
  });
  const f = res?.found, x = f?.tag;
  const wrong = x && expect && x.id !== expect.id;
  return (
    <Modal title={test ? "NFC-tag testen" : "NFC-tag scannen"} onClose={onClose}>
      <div className="stack">
        {expect && <div className="muted">Verwacht: <b>{expect.klant} · {expect.locatie}</b> {expect.label && `(${expect.label})`}</div>}
        {nfc.state === "geen" ? <div className="alert amber">{NO_NFC}</div>
          : nfc.state === "aan" ? !res && <div className="alert nfc-wait"><div className="spinner" />Houd de NFC-tag tegen de telefoon.</div>
          : <button className="primary" onClick={nfc.start}>{nfc.state === "uit" ? "NFC inschakelen" : "Scannen starten"}</button>}
        <ErrorBox error={err} />
        {x && <div className={`alert ${f!.ok && !wrong ? "green" : "red"}`}><b>{wrong ? "Dit is een andere tag" : f!.ok ? "Deze tag werkt" : f!.probleem}</b><div>{x.klant} · {x.locatie} {x.label && `(${x.label})`}</div>
          {f!.ok && !x.eigen_adres && <div className="small">Deze tag heeft nog geen eigen adres en werkt alleen met de app open. Kies Programmeren.</div>}
          {test && <div className="small">Er is niemand in- of uitgeklokt.</div>}</div>}
        {f && !x && <><div className="alert amber">{f.locatie ? <>Deze sticker hoort bij {f.locatie}, maar staat nog niet in dit overzicht. Voeg een nieuwe tag toe en programmeer deze sticker opnieuw.</> : "Deze tag is nog niet gekoppeld."}</div>
          {!f.locatie && <button className="primary" onClick={() => onAdd(res!.tag)}>Deze tag toevoegen</button>}</>}
        {res && nfc.state === "aan" && <p className="small muted">Houd een volgende tag tegen de telefoon om verder te gaan.</p>}
      </div>
    </Modal>
  );
}
