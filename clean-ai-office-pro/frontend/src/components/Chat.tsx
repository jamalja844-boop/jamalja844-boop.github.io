"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api, dt, useApi } from "@/lib/api";
import { Avatar } from "./Avatar";

export default function Chat({ channel, agents, examples }: { channel: string; agents: any[]; examples?: string[] }) {
  const { data, reload, setData } = useApi<any[]>(`/chat/${channel}`, 6000);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const byKey = Object.fromEntries(agents.map((a) => [a.key, a]));

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [data?.length]);

  const send = async (msg: string) => {
    if (!msg.trim() || busy) return;
    setBusy(true);
    setText("");
    setData([...(data || []), { id: -1, sender: "user", content: msg, created_at: new Date().toISOString() }]);
    try {
      await api(`/chat/${channel}`, { method: "POST", json: { text: msg } });
    } catch (e: any) {
      setData([...(data || []), { id: -2, sender: "systeem", content: "Fout: " + e.message, created_at: new Date().toISOString() }]);
    }
    await reload();
    setBusy(false);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); send(text); };

  return (
    <div className="card chat">
      <div className="msgs">
        {(data || []).length === 0 && <div className="empty">Nog geen berichten. Stel een vraag of geef een opdracht.</div>}
        {(data || []).map((m) => {
          const me = m.sender === "user";
          const a = byKey[m.sender];
          return (
            <div key={m.id + m.created_at} className={`msg ${me ? "me" : ""}`}>
              {!me && (a ? <Avatar k={a.key} color={a.color} size={34} /> : <span style={{ width: 34 }}>⚙️</span>)}
              <div>
                <div className="meta" style={{ textAlign: me ? "right" : "left" }}>
                  {me ? (m.meta?.user || "U") : a ? `${a.name} · ${a.title}` : m.sender} · {dt(m.created_at)}
                </div>
                <div className="bubble">{m.content}</div>
              </div>
            </div>
          );
        })}
        {busy && <div className="muted small">Bezig met verwerken…</div>}
        <div ref={end} />
      </div>
      {examples && examples.length > 0 && (
        <div className="chips">
          {examples.map((e) => (
            <button key={e} className="chip" onClick={() => send(e.replace(/^'|'$/g, ""))}>{e.replace(/^'|'$/g, "")}</button>
          ))}
        </div>
      )}
      <form onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={channel === "groep" ? "Bericht aan het team… (gebruik @naam om iemand aan te spreken)" : "Typ een opdracht of vraag…"} />
        <button className="btn primary" disabled={busy}>Verstuur</button>
      </form>
    </div>
  );
}
