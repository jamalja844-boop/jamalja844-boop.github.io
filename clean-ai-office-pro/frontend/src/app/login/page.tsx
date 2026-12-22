"use client";
import { FormEvent, useState } from "react";
import { TOKEN_KEY } from "@/lib/api";

export default function Login() {
  const [email, setEmail] = useState("directeur@cleanschoonmaakbedrijf.nl");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const body = new URLSearchParams({ username: email, password: pw });
    const r = await fetch("/api/auth/login", { method: "POST", body });
    setBusy(false);
    if (!r.ok) {
      setErr((await r.json().catch(() => ({}))).detail || "Inloggen mislukt");
      return;
    }
    localStorage.setItem(TOKEN_KEY, (await r.json()).access_token);
    location.href = "/";
  };
  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <img src="/clean-schoonmaakbedrijf-logo.png" alt="Clean Schoonmaakbedrijf" />
        <h2 style={{ textAlign: "center", color: "#13517C" }}>CLEAN AI OFFICE PRO</h2>
        <div className="field"><label>E-mailadres</label><input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></div>
        <div className="field"><label>Wachtwoord</label><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" autoFocus /></div>
        {err && <div className="alert bad">{err}</div>}
        <button className="btn primary" style={{ width: "100%", justifyContent: "center" }} disabled={busy}>{busy ? "Bezig…" : "Inloggen"}</button>
        <p className="small" style={{ marginTop: 12, color: "#5b6b7b", textAlign: "center" }}>Eerste keer? Het wachtwoord staat in backend/data/EERSTE_WACHTWOORD.txt</p>
      </form>
    </div>
  );
}
