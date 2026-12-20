"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Loading, PageHead, useToast } from "@/components/ui";
import { api, dt, useApi } from "@/lib/api";

const EXAMPLES = [
  "Maak een nieuwe klant aan: Fictief Kantoor B.V., Teststraat 1, Zeist, contact J. Jansen.",
  "Maak een offerte voor 3 keer per week schoonmaak, 2 uur per keer tegen €31 exclusief btw.",
  "Zet deze offerte om naar een factuur.",
  "Controleer alle openstaande facturen.",
  "Maak de personeelsplanning voor volgende week.",
  "Controleer welke medewerkers hun uren nog niet hebben ingeleverd.",
  "Maak alle facturen van deze maand klaar.",
];
const OUTBOX = "cbp_ai_outbox";
const PROVIDER_LABEL: Record<string, string> = { intern: "Ingebouwd (zonder AI)", codex: "Codex (ChatGPT-abonnement)", ollama: "Ollama (lokaal)" };

type Pending = { text: string; agent_key: string; provider?: string; idempotency_key: string; source: string };

function uuid() {
  try { return crypto.randomUUID(); } catch { return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`; }
}
function readOutbox(): Pending[] {
  try { return JSON.parse(localStorage.getItem(OUTBOX) || "[]"); } catch { return []; }
}
function writeOutbox(v: Pending[]) { localStorage.setItem(OUTBOX, JSON.stringify(v)); }

export default function AiChat() {
  const status = useApi<any>("/ai/status", 10000);
  const cmds = useApi<any[]>("/ai/commands?limit=40&mine=true", 4000);
  const [text, setText] = useState("");
  const [agent, setAgent] = useState("auto");
  const [provider, setProvider] = useState("");
  const [outbox, setOutbox] = useState<Pending[]>([]);
  const [listening, setListening] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const recRef = useRef<any>(null);
  const toast = useToast();

  const flush = useCallback(async () => {
    const box = readOutbox();
    if (!box.length) return;
    const left: Pending[] = [];
    for (const p of box) {
      try { await api("/ai/commands", { method: "POST", json: p }); }
      catch (e: any) { if (!e.status) left.push(p); else toast(`Opdracht geweigerd: ${e.message}`); }
    }
    writeOutbox(left); setOutbox(left); cmds.reload();
  }, [cmds, toast]);

  useEffect(() => {
    setOutbox(readOutbox());
    setCanSpeak(typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition));
    const on = () => flush();
    window.addEventListener("online", on);
    const id = setInterval(flush, 15000);
    flush();
    return () => { window.removeEventListener("online", on); clearInterval(id); };
  }, [flush]);

  const send = async (t = text, source = "web") => {
    const body: Pending = { text: t.trim(), agent_key: agent, idempotency_key: uuid(),
      source: /Android|iPhone|iPad/i.test(navigator.userAgent) ? "mobiel" : source, ...(provider ? { provider } : {}) };
    if (!body.text) return;
    setText("");
    try {
      const r = await api("/ai/commands", { method: "POST", json: body });
      if (r.melding) toast(r.melding);
      cmds.reload();
    } catch (e: any) {
      if (!e.status) { // geen netwerk: veilig bewaren op dit apparaat, zelfde sleutel voorkomt dubbel uitvoeren
        const box = [...readOutbox(), body]; writeOutbox(box); setOutbox(box);
        toast("Geen verbinding. De opdracht is op dit apparaat bewaard en wordt verstuurd zodra er weer verbinding is.");
      } else toast(e.message);
    }
  };

  const speak = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR();
    rec.lang = "nl-NL"; rec.interimResults = true; rec.continuous = false;
    rec.onresult = (ev: any) => setText(Array.from(ev.results).map((r: any) => r[0].transcript).join(" "));
    rec.onend = () => setListening(false);
    rec.onerror = (ev: any) => { setListening(false); toast(ev.error === "not-allowed" ? "Microfoon niet toegestaan" : `Spraak: ${ev.error}`); };
    recRef.current = rec; setListening(true); rec.start();
  };

  const act = async (id: number, what: "cancel" | "retry") => {
    try { await api(`/ai/commands/${id}/${what}`, { method: "POST" }); cmds.reload(); } catch (e: any) { toast(e.message); }
  };

  if (!status.data) return <Loading error={status.error} />;
  const st = status.data;
  const chosenAgent = st.agents.find((a: any) => a.key === agent);
  const effProvider = provider || chosenAgent?.provider || st.instellingen.standaard_provider;
  const needsPc = effProvider === "codex" || effProvider === "ollama";
  return (
    <>
      <PageHead title="AI-chat" sub="Typ of spreek een opdracht. AI bereidt voor; versturen, definitief maken en betalen gaat altijd via het Goedkeuringscentrum." />
      {needsPc && !st.online && <div className="alert warn"><b>AI tijdelijk offline.</b> Uw pc met CleanAIConnector is niet verbonden. Opdrachten worden veilig in de wachtrij gezet en automatisch uitgevoerd zodra de pc weer online is (nooit dubbel). Facturen en offertes kunt u gewoon handmatig blijven maken.</div>}
      {outbox.length > 0 && <div className="alert">📤 {outbox.length} opdracht(en) wachten op dit apparaat op netwerkverbinding. <button className="btn sm" onClick={flush}>Nu versturen</button></div>}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ marginBottom: 8, flexWrap: "wrap" }}>
          <label className="small">AI-medewerker&nbsp;
            <select value={agent} onChange={(e) => setAgent(e.target.value)}>
              <option value="auto">Automatisch (taakverdeler)</option>
              {st.agents.map((a: any) => <option key={a.key} value={a.key}>{a.naam} – {a.titel}</option>)}
            </select></label>
          <label className="small">AI&nbsp;
            <select value={provider} onChange={(e) => setProvider(e.target.value)}>
              <option value="">Standaard per medewerker</option>
              {Object.entries(PROVIDER_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
          <span className="small muted">Wordt uitgevoerd met: <b>{PROVIDER_LABEL[effProvider] || effProvider}</b> {needsPc && <Badge s={st.online ? "online" : "offline"}>{st.online ? "pc online" : "pc offline"}</Badge>}</span>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="row ai-form">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} style={{ flex: 1 }} placeholder="Bijv. Controleer alle openstaande facturen."
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button type="button" className={`btn ${listening ? "bad" : ""}`} onClick={speak} disabled={!canSpeak}
            title={canSpeak ? "Spreek uw opdracht in (Nederlands)" : "Spraakherkenning wordt niet ondersteund door deze browser"}>{listening ? "■ Stop" : "🎤 Spreek"}</button>
          <button className="btn primary" disabled={!text.trim()}>Versturen</button>
        </form>
        <div className="chips">{EXAMPLES.map((x) => <button key={x} className="chip" onClick={() => setText(x)}>{x}</button>)}</div>
        {canSpeak && <p className="small muted">Spraak wordt door de spraakherkenning van uw browser omgezet naar tekst; u ziet de tekst eerst en verstuurt zelf.</p>}
      </div>
      <div className="card">
        <h3>Uitgevoerde opdrachten</h3>
        {!cmds.data?.length && <p className="muted small">Nog geen opdrachten.</p>}
        {cmds.data?.map((c) => (
          <div key={c.id} className="ai-cmd">
            <div className="row">
              <Badge s={c.status} /> <b>{c.agent_naam}</b>
              <span className="small muted">{PROVIDER_LABEL[c.provider] || c.provider} · {c.source} · {dt(c.created_at)}</span>
              <span style={{ marginLeft: "auto" }} className="row">
                {c.status === "in_wachtrij" && <button className="btn sm" onClick={() => act(c.id, "cancel")}>Annuleren</button>}
                {(c.status === "mislukt" || c.status === "onderbroken") && <button className="btn sm" onClick={() => act(c.id, "retry")}>Opnieuw</button>}
              </span>
            </div>
            <div className="ai-q">“{c.text}”</div>
            {c.result && <div className="ai-a">{c.result}</div>}
            {c.error && <div className="alert bad small">{c.error}</div>}
            {c.tool_calls?.length > 0 && <div className="small muted">Functies: {c.tool_calls.map((t: any, i: number) => <span key={i} title={t.fout || ""} style={{ marginRight: 6 }}>{t.ok ? "✅" : "⛔"} {t.functie}</span>)}</div>}
          </div>))}
        <p className="small muted" style={{ marginTop: 10 }}>Concepten, offertes en facturen die de AI voorbereidt vindt u op de gewone pagina's; alles wat verstuurd of definitief gemaakt moet worden staat in het <a href="/goedkeuringen">Goedkeuringscentrum</a>.</p>
      </div>
    </>
  );
}
