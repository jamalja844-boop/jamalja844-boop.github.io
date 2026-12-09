import { useEffect, useState } from "react";
import { api, apiBase, setApiBase } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { User } from "../lib/types";
import { ErrorNote, Field } from "../components/ui";

export default function Login() {
  const { login } = useAuth();
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [server, setServer] = useState(apiBase());
  const [showServer, setShowServer] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ needs_setup: boolean }>("/api/auth/status").then((d) => setNeedsSetup(d.needs_setup)).catch((e) => { setErr(e); setShowServer(true); });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ access_token: string; user: User }>(needsSetup ? "/api/auth/setup" : "/api/auth/login", { body: { email, password, full_name: name } });
      login(r.access_token, r.user);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }

  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-4 p-6">
        <div>
          <span className="mb-4 block size-4 rounded-full bg-tally shadow-[0_0_16px_var(--color-tally)]" aria-hidden />
          <h1 className="text-2xl font-semibold">{needsSetup ? "Studio instellen" : "Inloggen"}</h1>
          <p className="text-sm text-muted">{needsSetup ? "Maak het eerste beheerdersaccount aan." : "AI Video Studio Pro"}</p>
        </div>
        {needsSetup && <Field label="Naam"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        <Field label="E-mail"><input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Wachtwoord" hint={needsSetup ? "Minstens 10 tekens met hoofdletter, kleine letter en cijfer." : undefined}>
          <input className="input" type="password" autoComplete={needsSetup ? "new-password" : "current-password"} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote error={err} />
        <button className="btn btn-primary w-full" disabled={busy || needsSetup === null}>{needsSetup ? "Account aanmaken" : "Inloggen"}</button>
        <button type="button" className="text-xs text-muted hover:text-text" onClick={() => setShowServer(!showServer)}>Server wijzigen</button>
        {showServer && (
          <div className="flex gap-2">
            <input className="input" placeholder="https://studio.jouwdomein.nl" value={server} onChange={(e) => setServer(e.target.value)} />
            <button type="button" className="btn" onClick={() => { setApiBase(server); location.reload(); }}>Opslaan</button>
          </div>
        )}
      </form>
    </div>
  );
}
