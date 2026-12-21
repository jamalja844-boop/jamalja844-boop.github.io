// E-maileditor: blokken slepen (drag-and-drop) of eigen HTML, met live voorbeeld op mobiel- en desktopbreedte.
// Het voorbeeld wordt door de server opgebouwd (dezelfde code als bij verzending) en getoond in een sandbox-iframe.
import React, { useEffect, useRef, useState } from "react";
import { api } from "../common/api";
import { Field, Modal, Tabs, errMsg, useApi, useToast } from "../common/ui";

export type Block = { type: string; [k: string]: any };
const PALETTE: [string, string, Block][] = [
  ["logo", "🏷 Logo", { type: "logo", uitlijning: "left" }],
  ["kop", "🔠 Kop", { type: "kop", tekst: "Nieuwe kop", niveau: 1, uitlijning: "left" }],
  ["tekst", "📝 Tekst", { type: "tekst", tekst: "Beste {{voornaam}},\n\nTyp hier uw tekst.", uitlijning: "left" }],
  ["afbeelding", "🖼 Afbeelding", { type: "afbeelding", url: "", alt: "", breedte: 100, link: "" }],
  ["knop", "🔘 Knop", { type: "knop", tekst: "Lees meer", url: "https://www.cleanschoonmaakbedrijf.nl", kleur: "#16A34A", uitlijning: "center" }],
  ["kolommen", "▥ Twee kolommen", { type: "kolommen", links: "Linkerkolom", rechts: "Rechterkolom" }],
  ["scheiding", "➖ Scheidingslijn", { type: "scheiding" }],
  ["ruimte", "↕ Witruimte", { type: "ruimte", hoogte: 24 }],
  ["html", "</> HTML-fragment", { type: "html", html: "<p>Eigen HTML</p>" }],
];
const LABEL: Record<string, string> = Object.fromEntries(PALETTE.map(([k, l]) => [k, l]));
const FIELDS_HELP = "Velden: {{voornaam}} {{achternaam}} {{naam}} {{bedrijf}} {{email}} {{afmeldlink}} · Opmaak: **vet**, *cursief*, [tekst](https://…)";

function summary(b: Block) {
  const s = b.tekst || b.html || b.url || b.links || "";
  return String(s).replace(/<[^>]+>/g, "").slice(0, 70);
}

export function Preview({ mode, blocks, html, subject, campaign = true }: { mode: string; blocks: Block[]; html: string; subject: string; campaign?: boolean }) {
  const [device, setDevice] = useState("desktop");
  const [out, setOut] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      api("/api/render", { body: { mode, blocks, html, subject, campaign } }).then((r) => { setOut(r); setErr(""); }).catch((e) => setErr(errMsg(e)));
    }, 350);
    return () => clearTimeout(t);
  }, [mode, JSON.stringify(blocks), html, subject, campaign]);
  return (
    <div className="stack">
      <div className="row between">
        <Tabs tabs={[["desktop", "🖥 Desktop"], ["mobiel", "📱 Mobiel"], ["tekst", "Tekstversie"]]} value={device} onChange={setDevice} />
        {out && <span className="muted small">{out.grootte_kb} kB {out.grootte_kb > 100 ? "· groter dan 100 kB: Gmail kort het bericht in" : ""}</span>}
      </div>
      {err && <div className="alert red small">{err}</div>}
      {out && <div className="small"><b>Onderwerp:</b> {out.subject || <i className="muted">(leeg)</i>}</div>}
      {out && device === "tekst" && <pre className="card small" style={{ whiteSpace: "pre-wrap", maxHeight: 640, overflow: "auto" }}>{out.text}</pre>}
      {out && device !== "tekst" && (
        <div style={{ background: "var(--bg2, #eef2f7)", padding: 12, borderRadius: 8, display: "flex", justifyContent: "center" }}>
          <iframe title="Voorbeeld e-mail" sandbox="" srcDoc={out.html}
            style={{ width: device === "mobiel" ? 375 : 700, maxWidth: "100%", height: 640, border: "1px solid #d0d7e2", borderRadius: device === "mobiel" ? 24 : 6, background: "#fff" }} />
        </div>
      )}
      <div className="muted small">Voorbeeld met fictieve ontvanger ("Voornaam"). Er worden geen trackingpixels of omgeleide links toegevoegd.</div>
    </div>
  );
}

function ImagePicker({ value, onChange }: { value: string; onChange: (u: string) => void }) {
  const [open, setOpen] = useState(false);
  const imgs = useApi(() => (open ? api<any[]>("/api/images") : Promise.resolve([])), [open]);
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const upload = async (f: File) => {
    const fd = new FormData();
    fd.append("file", f);
    try { const r = await api("/api/images", { form: fd }); onChange(r.url); toast("Afbeelding geüpload (openbaar bereikbaar voor ontvangers)", "ok"); } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <div className="stack">
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://…" />
      <div className="row">
        <button type="button" onClick={() => ref.current?.click()}>⬆ Uploaden</button>
        <button type="button" onClick={() => setOpen(true)}>Kies geüploade</button>
        <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </div>
      {open && <Modal title="Afbeeldingen" onClose={() => setOpen(false)} wide>
        <div className="grid g3">{(imgs.data || []).map((i) => <button key={i.id} type="button" className="card" onClick={() => { onChange(i.url); setOpen(false); }}>
          <img src={i.url} alt={i.filename} style={{ maxWidth: "100%", maxHeight: 120 }} /><div className="small muted">{i.filename}</div></button>)}</div>
        {imgs.data?.length === 0 && <div className="muted">Nog geen afbeeldingen geüpload.</div>}
      </Modal>}
    </div>
  );
}

function BlockProps({ b, set }: { b: Block; set: (b: Block) => void }) {
  const f = (k: string) => (e: any) => set({ ...b, [k]: e.target.type === "number" ? Number(e.target.value) : e.target.value });
  const align = <Field label="Uitlijning"><select value={b.uitlijning || "left"} onChange={f("uitlijning")}><option value="left">Links</option><option value="center">Midden</option><option value="right">Rechts</option></select></Field>;
  switch (b.type) {
    case "kop": return <div className="form"><Field label="Tekst" full><input value={b.tekst} onChange={f("tekst")} /></Field>
      <Field label="Grootte"><select value={b.niveau} onChange={f("niveau")}><option value={1}>Groot</option><option value={2}>Middel</option></select></Field>{align}</div>;
    case "tekst": return <div className="form"><Field label="Tekst" full><textarea rows={8} value={b.tekst} onChange={f("tekst")} /></Field>{align}
      <div className="muted small full">{FIELDS_HELP}</div></div>;
    case "afbeelding": return <div className="form"><Field label="Afbeelding" full><ImagePicker value={b.url} onChange={(u) => set({ ...b, url: u })} /></Field>
      <Field label="Alternatieve tekst (verplicht voor toegankelijkheid)" full><input value={b.alt} onChange={f("alt")} /></Field>
      <Field label="Breedte (%)"><input type="number" min={10} max={100} value={b.breedte} onChange={f("breedte")} /></Field>
      <Field label="Link (optioneel)"><input value={b.link} onChange={f("link")} placeholder="https://…" /></Field></div>;
    case "knop": return <div className="form"><Field label="Tekst"><input value={b.tekst} onChange={f("tekst")} /></Field>
      <Field label="Link"><input value={b.url} onChange={f("url")} /></Field>
      <Field label="Kleur"><input type="color" value={b.kleur || "#16A34A"} onChange={f("kleur")} /></Field>{align}</div>;
    case "kolommen": return <div className="form"><Field label="Links"><textarea rows={6} value={b.links} onChange={f("links")} /></Field>
      <Field label="Rechts"><textarea rows={6} value={b.rechts} onChange={f("rechts")} /></Field><div className="muted small full">Op mobiel komen de kolommen onder elkaar. {FIELDS_HELP}</div></div>;
    case "ruimte": return <Field label="Hoogte (px)"><input type="number" min={4} max={120} value={b.hoogte} onChange={f("hoogte")} /></Field>;
    case "html": return <Field label="HTML (scripts en event-handlers worden verwijderd)"><textarea rows={10} style={{ fontFamily: "monospace" }} value={b.html} onChange={f("html")} /></Field>;
    case "logo": return <div className="form">{align}<div className="muted small full">Officieel logo van Clean Schoonmaakbedrijf B.V.</div></div>;
    default: return <div className="muted small">Geen instellingen.</div>;
  }
}

export function EmailEditor({ mode, blocks, html, subject, onChange, campaign = true }: {
  mode: string; blocks: Block[]; html: string; subject: string; campaign?: boolean;
  onChange: (v: { mode?: string; blocks?: Block[]; html?: string }) => void;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [view, setView] = useState("bewerken");
  const toast = useToast();
  const setBlocks = (b: Block[]) => onChange({ blocks: b });
  const insert = (at: number, b: Block) => { const n = [...blocks]; n.splice(at, 0, { ...b }); setBlocks(n); setSel(at); };
  const move = (from: number, to: number) => {
    if (from === to || from + 1 === to) return;
    const n = [...blocks]; const [x] = n.splice(from, 1); n.splice(to > from ? to - 1 : to, 0, x); setBlocks(n); setSel(to > from ? to - 1 : to);
  };
  const onDrop = (at: number) => (e: React.DragEvent) => {
    e.preventDefault(); setOver(null);
    const d = e.dataTransfer.getData("text/plain");
    if (d.startsWith("new:")) { const p = PALETTE.find(([k]) => k === d.slice(4)); if (p) insert(at, p[2]); }
    else if (d.startsWith("move:")) move(Number(d.slice(5)), at);
  };
  const zone = (at: number) => (
    <div onDragOver={(e) => { e.preventDefault(); setOver(at); }} onDragLeave={() => setOver(null)} onDrop={onDrop(at)}
      style={{ height: over === at ? 28 : 10, margin: "2px 0", borderRadius: 4, transition: "height .1s", background: over === at ? "rgba(29,111,216,.25)" : "transparent", border: over === at ? "2px dashed #1D6FD8" : "none" }} />
  );
  const toHtml = async () => {
    try {
      const r = await api("/api/render", { body: { mode: "blokken", blocks, subject, campaign, personalize: false } });
      onChange({ mode: "html", html: r.html }); toast("Omgezet naar HTML. U kunt nu de code bewerken.", "ok");
    } catch (e) { toast(errMsg(e), "error"); }
  };
  return (
    <div className="stack">
      <div className="row between">
        <Tabs tabs={[["blokken", "Blokkeneditor"], ["html", "HTML-editor"]]} value={mode} onChange={(m) => onChange({ mode: m })} />
        <div className="row">
          {mode === "blokken" && blocks.length > 0 && <button type="button" onClick={toHtml}>Omzetten naar HTML</button>}
          <Tabs tabs={[["bewerken", "Bewerken"], ["voorbeeld", "Voorbeeld"], ["naast", "Naast elkaar"]]} value={view} onChange={setView} />
        </div>
      </div>
      <div className={view === "naast" ? "grid g2" : ""}>
        {view !== "voorbeeld" && (mode === "html" ? (
          <div className="stack">
            <textarea aria-label="HTML-code" value={html} onChange={(e) => onChange({ html: e.target.value })} spellCheck={false}
              style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 13, minHeight: 560, whiteSpace: "pre" }} placeholder="<html><body>…</body></html>" />
            <div className="muted small">{FIELDS_HELP.split(" · ")[0]}. Bij campagnes wordt automatisch een afmeldvoet met bedrijfsgegevens toegevoegd als {"{{afmeldlink}}"} ontbreekt. Scripts, formulieren en iframes worden verwijderd.</div>
          </div>
        ) : (
          <div className="grid" style={{ gridTemplateColumns: view === "naast" ? "1fr" : "180px 1fr 320px", gap: 12, alignItems: "start" }}>
            <div className="card stack" style={{ padding: 10 }}>
              <b className="small">Sleep een blok</b>
              {PALETTE.map(([k, l, b]) => (
                <button type="button" key={k} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", "new:" + k)}
                  onClick={() => insert(sel == null ? blocks.length : sel + 1, b)} style={{ textAlign: "left", cursor: "grab" }} title="Slepen of klikken om toe te voegen">{l}</button>
              ))}
            </div>
            <div className="card" style={{ padding: 10, minHeight: 300 }}>
              {zone(0)}
              {blocks.length === 0 && <div className="muted" style={{ padding: 30, textAlign: "center" }} onDragOver={(e) => e.preventDefault()} onDrop={onDrop(0)}>Sleep hier blokken naartoe of klik links op een blok.</div>}
              {blocks.map((b, i) => (
                <React.Fragment key={i}>
                  <div draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", "move:" + i)} onClick={() => setSel(i)}
                    className="row between" style={{ padding: "8px 10px", borderRadius: 6, cursor: "grab", border: `2px solid ${sel === i ? "#1D6FD8" : "#d0d7e2"}`, background: sel === i ? "rgba(29,111,216,.06)" : undefined }}>
                    <span className="small"><b>{LABEL[b.type] || b.type}</b> <span className="muted">{summary(b)}</span></span>
                    <span className="row" style={{ gap: 4 }}>
                      <button type="button" className="ghost" aria-label="Omhoog" disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, i - 1); }}>↑</button>
                      <button type="button" className="ghost" aria-label="Omlaag" disabled={i === blocks.length - 1} onClick={(e) => { e.stopPropagation(); move(i, i + 2); }}>↓</button>
                      <button type="button" className="ghost" aria-label="Dupliceren" onClick={(e) => { e.stopPropagation(); insert(i + 1, JSON.parse(JSON.stringify(b))); }}>⧉</button>
                      <button type="button" className="ghost" aria-label="Verwijderen" onClick={(e) => { e.stopPropagation(); setBlocks(blocks.filter((_, j) => j !== i)); setSel(null); }}>✕</button>
                    </span>
                  </div>
                  {zone(i + 1)}
                </React.Fragment>
              ))}
            </div>
            <div className="card" style={{ padding: 12 }}>
              {sel != null && blocks[sel] ? <><h3 style={{ marginTop: 0 }}>{LABEL[blocks[sel].type]}</h3>
                <BlockProps b={blocks[sel]} set={(nb) => setBlocks(blocks.map((x, j) => (j === sel ? nb : x)))} /></>
                : <div className="muted small">Klik op een blok om het te bewerken. Blokken kunt u slepen om de volgorde te wijzigen.</div>}
            </div>
          </div>
        ))}
        {view !== "bewerken" && <Preview mode={mode} blocks={blocks} html={html} subject={subject} campaign={campaign} />}
      </div>
    </div>
  );
}
