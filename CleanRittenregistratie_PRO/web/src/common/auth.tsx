// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
import React, { createContext, useContext, useEffect, useState } from "react";
import { api, clearToken, getToken, isNative, serverUrl, setServerUrl, setToken } from "./api";
import { LANGS, Lang, setLang, t, useLang } from "./i18n";
import { ErrorBox, Field, Link, errMsg, navigate, usePath, useTheme } from "./ui";

export type User = { id: number; email: string; name: string; role: string; perms: string[]; language: string; person_id: number | null;
  totp_enabled: boolean; must_change_password: boolean; moet_2fa_instellen: boolean };
type AuthCtx = { user: User | null; setUser: (u: User | null) => void; logout: () => void; can: (p: string) => boolean };
const Ctx = createContext<AuthCtx>({ user: null, setUser: () => {}, logout: () => {}, can: () => false });
export const useAuth = () => useContext(Ctx);

export function can(user: User | null, perm: string) {
  if (!user) return false;
  const p = user.perms;
  return p.includes("*") || p.includes(perm) || (perm.endsWith(":lezen") && p.includes(perm.split(":")[0]));
}

const USER = "clean_user";
const cacheUser = (u: User) => { if (!u.must_change_password) localStorage.setItem(USER, JSON.stringify(u)); };
function cachedUser(): User | null { try { return JSON.parse(localStorage.getItem(USER) || "null"); } catch { return null; } }

const DEVICE = "clean_device_token";
const DEVICE_USER = "clean_device_user";

/** Biometrie via de native app (Capacitor-plug-in). In een gewone browser is deze knop niet zichtbaar. */
async function biometricAvailable(): Promise<boolean> {
  const P = (window as any).Capacitor?.Plugins?.BiometricAuth;
  if (!isNative || !P) return false;
  try { return !!(await P.checkBiometry()).isAvailable; } catch { return false; }
}
async function biometricVerify(): Promise<boolean> {
  const P = (window as any).Capacitor?.Plugins?.BiometricAuth;
  try { await P.authenticate({ reason: "Inloggen bij Clean", cancelTitle: "Annuleren" }); return true; } catch { return false; }
}

export function AuthProvider({ children, appName }: { children: React.ReactNode; appName: string }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useLang();
  useEffect(() => {
    if (!getToken()) { setReady(true); return; }
    // Zonder verbinding verder met de laatst bekende gebruiker; alleen een echte weigering (401) logt uit.
    const known = cachedUser();
    if (known) { setUser(known); setReady(true); }
    api<User>("/api/auth/me").then((u) => { setUser(u); cacheUser(u); if (u.language) setLang(u.language as Lang); })
      .catch((e) => { if (e?.status === 401) { clearToken(); setUser(null); } }).finally(() => setReady(true));
    const f = () => setUser(null);
    window.addEventListener("clean-logout", f);
    return () => window.removeEventListener("clean-logout", f);
  }, []);
  const logout = async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch { /* */ }
    clearToken();
    setUser(null);
    navigate("/");
  };
  if (!ready) return null;
  return (
    <Ctx.Provider value={{ user, setUser, logout, can: (p) => can(user, p) }}>
      {user ? (user.must_change_password ? <ChangePassword forced /> : children) : <Login appName={appName} onLogin={setUser} />}
    </Ctx.Provider>
  );
}

function Login({ appName, onLogin }: { appName: string; onLogin: (u: User) => void }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [totp, setTotp] = useState("");
  const [need2fa, setNeed2fa] = useState(false);
  const [trust, setTrust] = useState(isNative);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const [bio, setBio] = useState(false);
  const [server, setServer] = useState(serverUrl());
  const device = localStorage.getItem(DEVICE);
  const deviceUser = localStorage.getItem(DEVICE_USER);
  const [quick, setQuick] = useState(!!device);
  const lang = useLang();
  const [, toggleTheme] = useTheme();
  useEffect(() => { biometricAvailable().then(setBio); }, []);

  const done = (r: any) => {
    setToken(r.token);
    if (r.device_token) { localStorage.setItem(DEVICE, r.device_token); localStorage.setItem(DEVICE_USER, r.user.name); }
    cacheUser(r.user);
    if (r.user.language) setLang(r.user.language);
    onLogin(r.user);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      if (isNative) setServerUrl(server);
      const r = await api("/api/auth/login", { body: { email, password: pw, totp: totp || undefined, trust_device: trust, device_name: navigator.userAgent.slice(0, 120) } });
      if (r.needs_2fa) setNeed2fa(true);
      else done(r);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const quickLogin = async (method: "pin" | "biometrie") => {
    setBusy(true); setErr("");
    try {
      if (method === "biometrie" && !(await biometricVerify())) throw new Error("Biometrie niet bevestigd");
      done(await api("/api/auth/quick", { body: { device_token: device, pin: method === "pin" ? pin : undefined, method } }));
    } catch (e: any) {
      setErr(errMsg(e));
      if (e?.status === 401 && /niet \(meer\) vertrouwd|opnieuw in/.test(e.message)) { localStorage.removeItem(DEVICE); setQuick(false); }
    } finally { setBusy(false); setPin(""); }
  };
  return (
    <div className="login-wrap">
      <div className="card login">
        <img src="/logo.png" alt="Clean Schoonmaakbedrijf" />
        <h1 style={{ textAlign: "center", fontSize: "1.1rem" }}>{appName}</h1>
        <div className="row" style={{ justifyContent: "center", marginBottom: 10 }}>
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} style={{ width: "auto" }} aria-label={t("language")}>
            {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="ghost" onClick={toggleTheme} aria-label="thema">◐</button>
        </div>
        <ErrorBox error={err} />
        {quick ? (
          <div className="stack">
            <p className="muted" style={{ textAlign: "center" }}>{deviceUser}</p>
            <form onSubmit={(e) => { e.preventDefault(); quickLogin("pin"); }} className="stack">
              <Field label={t("pin")}><input type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value)} autoFocus /></Field>
              <button className="primary" disabled={busy || pin.length < 4}>{t("pin_login")}</button>
            </form>
            {bio && <button onClick={() => quickLogin("biometrie")} disabled={busy}>☝ {t("bio_login")}</button>}
            <button className="ghost" onClick={() => setQuick(false)}>{t("other_account")}</button>
          </div>
        ) : (
          <form onSubmit={submit} className="stack">
            {isNative && <Field label={t("server")}><input value={server} onChange={(e) => setServer(e.target.value)} placeholder="http://192.168.1.20:8130" autoCapitalize="none" autoCorrect="off" required /></Field>}
            <Field label={t("email")}><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
            <Field label={t("password")}><input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></Field>
            {need2fa && <Field label={t("code")}><input inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={(e) => setTotp(e.target.value)} autoFocus required /></Field>}
            <label className="row small muted"><input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} />{t("remember")}</label>
            <button className="primary" disabled={busy}>{t("login")}</button>
          </form>
        )}
      </div>
    </div>
  );
}

export function ChangePassword({ forced }: { forced?: boolean }) {
  const [o, setO] = useState("");
  const [n, setN] = useState("");
  const [n2, setN2] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (n !== n2) { setErr("De nieuwe wachtwoorden zijn niet gelijk"); return; }
    try { await api("/api/auth/password", { body: { old_password: o, new_password: n } }); setOk(true); if (forced) location.reload(); } catch (e) { setErr(errMsg(e)); }
  };
  const form = (
    <form onSubmit={submit} className="stack">
      {forced && <div className="alert amber">Kies eerst een eigen wachtwoord (minimaal 10 tekens, met letter en cijfer).</div>}
      <ErrorBox error={err} />
      {ok && <div className="alert green">Wachtwoord gewijzigd. Andere sessies zijn afgemeld.</div>}
      <Field label="Huidig wachtwoord"><input type="password" value={o} onChange={(e) => setO(e.target.value)} required autoComplete="current-password" /></Field>
      <Field label="Nieuw wachtwoord"><input type="password" value={n} onChange={(e) => setN(e.target.value)} required minLength={10} autoComplete="new-password" /></Field>
      <Field label="Herhaal nieuw wachtwoord"><input type="password" value={n2} onChange={(e) => setN2(e.target.value)} required autoComplete="new-password" /></Field>
      <button className="primary">Wachtwoord wijzigen</button>
    </form>
  );
  return forced ? <div className="login-wrap"><div className="card login"><img src="/logo.png" alt="" />{form}</div></div> : form;
}

// ------------------------------------------------------------------ hoofdindeling kantoor
export type NavItem = { to: string; label: string; icon: string; perm?: string } | { sep: string };
export function Shell({ appName, nav, children }: { appName: string; nav: NavItem[]; children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const path = usePath().split("?")[0];
  const [open, setOpen] = useState(false);
  const [theme, toggle] = useTheme();
  const lang = useLang();
  const items = nav.filter((n) => "sep" in n || !n.perm || can(user, n.perm));
  const changeLang = async (l: Lang) => { setLang(l); try { await api("/api/auth/language", { method: "PUT", body: { language: l } }); } catch { /* */ } };
  return (
    <div className="shell">
      <aside className={`side ${open ? "open" : ""}`}>
        <div className="brand"><img src="/logo-wit.png" alt="Clean Schoonmaakbedrijf" /><div className="app">{appName}</div></div>
        <nav>
          {items.map((n, i) => "sep" in n ? <div key={i} className="sep">{n.sep}</div> : (
            <Link key={n.to} to={n.to} onClick={() => setOpen(false)} className={(n.to === "/" ? path === "/" : path === n.to || path.startsWith(n.to + "/")) ? "active" : ""}>
              <span aria-hidden>{n.icon}</span>{n.label}
            </Link>
          ))}
        </nav>
        <div style={{ padding: 12, fontSize: ".75rem", opacity: .6 }}>Clean Schoonmaakbedrijf B.V.<br />030-2378037</div>
      </aside>
      <div className="main">
        <header className="top">
          <button className="menu-btn ghost" onClick={() => setOpen(!open)} aria-label="menu">☰</button>
          <div className="grow" />
          <select value={lang} onChange={(e) => changeLang(e.target.value as Lang)} style={{ width: "auto" }} aria-label={t("language")}>
            {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="ghost" onClick={toggle} title={theme === "dark" ? t("light") : t("dark")} aria-label="thema">{theme === "dark" ? "☀" : "☾"}</button>
          <Link to="/account" className="btn" aria-label={user?.name}>👤 <span className="top-name">{user?.name}</span></Link>
          <button onClick={logout}>{t("logout")}</button>
        </header>
        {user?.moet_2fa_instellen && path !== "/account" && <div className="alert amber" style={{ margin: "12px 22px 0" }}>Voor uw rol is tweestapsverificatie verplicht. <Link to="/account">Stel deze nu in</Link>.</div>}
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
