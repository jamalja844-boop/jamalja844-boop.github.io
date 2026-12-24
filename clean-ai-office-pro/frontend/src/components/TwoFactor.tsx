"use client";
import { useState } from "react";
import { Field, useToast } from "@/components/ui";
import { api, TOKEN_KEY } from "@/lib/api";

/** Tweestapsverificatie aanzetten, herstelcodes vernieuwen of uitzetten voor de ingelogde gebruiker. */
export default function TwoFactor({ user, onDone }: { user: any; onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ sleutel: string; qr_svg: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const toast = useToast();
  const run = async (fn: () => Promise<void>) => { try { await fn(); } catch (e: any) { toast(e.message); } finally { setCode(""); } };
  const start = () => run(async () => { setSetup(await api("/auth/2fa/start", { method: "POST", json: { password: pw } })); setPw(""); });
  const enable = () => run(async () => {
    const r = await api("/auth/2fa/enable", { method: "POST", json: { code } });
    localStorage.setItem(TOKEN_KEY, r.access_token); setCodes(r.herstelcodes); setSetup(null);
  });
  const recovery = () => run(async () => { setCodes((await api("/auth/2fa/recovery", { method: "POST", json: { password: pw, code } })).herstelcodes); setPw(""); });
  const disable = () => confirm("Tweestapsverificatie uitzetten? Uw account is dan alleen met een wachtwoord beveiligd.") && run(async () => { await api("/auth/2fa/disable", { method: "POST", json: { password: pw, code } }); setPw(""); toast("Tweestapsverificatie staat uit"); onDone(); });
  const codeField = <Field label="Code uit de app"><input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} /></Field>;

  if (codes) return (
    <div className="card" style={{ maxWidth: 520 }}><h3>Bewaar deze herstelcodes</h3>
      <p className="small">Bent u uw telefoon kwijt, dan kunt u met een van deze codes inloggen. Elke code werkt één keer. Ze worden hierna niet meer getoond.</p>
      <ul className="codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="row"><button className="btn" onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => toast("Gekopieerd"), () => toast("Kopiëren lukt niet, schrijf de codes over"))}>Kopiëren</button><button className="btn primary" onClick={() => { setCodes(null); onDone(); }}>Ik heb de codes bewaard</button></div></div>
  );
  if (setup) return (
    <div className="card" style={{ maxWidth: 520 }}><h3>Scan de code met uw telefoon</h3>
      <p className="small">Open een authenticator-app, zoals Microsoft Authenticator of Google Authenticator, en voeg een account toe.</p>
      <div className="qr" dangerouslySetInnerHTML={{ __html: setup.qr_svg.slice(setup.qr_svg.indexOf("<svg")) }} />
      <p className="small muted" style={{ marginTop: 10, overflowWrap: "anywhere" }}>Lukt scannen niet? Typ deze sleutel over: <b>{setup.sleutel}</b></p>
      {codeField}<button className="btn primary" disabled={code.trim().length < 6} onClick={enable}>Aanzetten</button></div>
  );
  return (
    <div className="card" style={{ maxWidth: 520 }}><h3>Tweestapsverificatie staat {user.totp_enabled ? "aan" : "uit"}</h3>
      <p className="small muted">{user.totp_enabled ? `Bij het inloggen vraagt het programma een code van uw telefoon. U hebt nog ${user.herstelcodes_over} herstelcodes.` : "Na uw wachtwoord vraagt het programma dan ook een code van uw telefoon. Nodig voor Windows-programma's en voor het boekhoudersportaal."}</p>
      <Field label="Uw wachtwoord"><input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      {user.totp_enabled ? <>{codeField}<div className="row"><button className="btn" disabled={!pw || !code} onClick={recovery}>Nieuwe herstelcodes</button><button className="btn ghost" disabled={!pw || !code} onClick={disable}>Uitzetten</button></div></>
        : <button className="btn primary" disabled={!pw} onClick={start}>Aanzetten</button>}</div>
  );
}
