"use client";
import { FormEvent, useEffect, useState } from "react";
import { TOKEN_KEY } from "@/lib/api";

export default function Login() {
  const [email, setEmail] = useState("directeur@cleanschoonmaakbedrijf.nl");
  const [pw, setPw] = useState("");
  const [otp, setOtp] = useState<string | null>(null); // null = nog geen code gevraagd
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [portaal, setPortaal] = useState<string | null>(null); // alleen terug naar het medewerkersportaal
  useEffect(() => {
    const next = new URLSearchParams(location.search).get("next") || "";
    if (/^\/mijn-werk(\?|$)/.test(next)) { setPortaal(next); setEmail(""); }
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const body = new URLSearchParams({ username: email, password: pw, ...(otp ? { otp } : {}) });
    const r = await fetch("/api/auth/login", { method: "POST", body });
    setBusy(false);
    if (!r.ok) {
      setErr((await r.json().catch(() => ({}))).detail || "Inloggen mislukt");
      return;
    }
    const d = await r.json();
    if (d.code_nodig) { setOtp(""); return; }
    localStorage.setItem(TOKEN_KEY, d.access_token);
    location.href = d.user?.role === "medewerker" ? portaal || "/mijn-werk" : "/";
  };
  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <img src="/clean-schoonmaakbedrijf-logo.png" alt="Clean Schoonmaakbedrijf" />
        <h2 style={{ textAlign: "center", color: "#13517C" }}>{portaal ? "Medewerkersportaal" : "CLEAN AI OFFICE PRO"}</h2>
        <div className="field"><label>E-mailadres</label><input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></div>
        <div className="field"><label>Wachtwoord</label><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" autoFocus /></div>
        {otp !== null && <div className="field"><label htmlFor="otp">Code uit uw authenticator-app (of een herstelcode)</label><input id="otp" inputMode="text" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value)} autoFocus /></div>}
        {err && <div className="alert bad">{err}</div>}
        <button className="btn primary" style={{ width: "100%", justifyContent: "center" }} disabled={busy}>{busy ? "Bezig…" : "Inloggen"}</button>
        <p className="small" style={{ marginTop: 12, color: "#5b6b7b", textAlign: "center" }}>{portaal ? <>Wachtwoord vergeten? Bel kantoor: <a href="tel:0302378037">030-2378037</a></> : "Eerste keer? Het wachtwoord staat in backend/data/EERSTE_WACHTWOORD.txt"}</p>
      </form>
    </div>
  );
}
