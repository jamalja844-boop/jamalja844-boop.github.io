"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Loader2, Bot, ShieldCheck, Languages } from "lucide-react";
import { api } from "@/lib/api";
import { LANGS, useI18n, type Lang } from "@/lib/i18n";
import { ErrorBox } from "@/components/ui";

export default function LoginPage() {
  const { t, lang, setLang } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api("/auth/login", { method: "POST", json: { email, password } });
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("login_error"));
    } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-ink-900 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(139,92,246,0.35),transparent_45%),radial-gradient(circle_at_80%_80%,rgba(236,72,153,0.25),transparent_45%)]" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <div className="flex items-center gap-3 text-white"><span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-fuchsia-600"><Sparkles size={20} /></span><span className="text-lg font-semibold">{t("app")}</span></div>
          <div className="max-w-md space-y-6">
            <h2 className="text-4xl font-semibold leading-tight tracking-tight text-white">{t("tagline")}</h2>
            {[{ i: Bot, k: "16 AI-agents · orchestrator" }, { i: ShieldCheck, k: t("publish_warning") }, { i: Languages, k: "Nederlands · English · العربية" }].map(({ i: I, k }) => (
              <div key={k} className="flex items-start gap-3 text-sm text-slate-300"><I size={18} className="mt-0.5 shrink-0 text-brand-300" />{k}</div>
            ))}
          </div>
          <p className="text-xs text-slate-500">© {new Date().getFullYear()} AI YouTube Studio</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5 animate-fade-up">
          <div className="flex justify-end">
            <select aria-label={t("language")} value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="input w-auto py-1.5 text-xs">
              {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-white">{t("login_title")}</h1>
            <p className="mt-1 text-sm text-slate-400">{t("login_sub")}</p>
          </div>
          <ErrorBox message={error} />
          <div><label className="label" htmlFor="email">{t("email")}</label><input id="email" type="email" autoComplete="username" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><label className="label" htmlFor="password">{t("password")}</label><input id="password" type="password" autoComplete="current-password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <button className="btn-primary w-full py-2.5" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />}{t("login")}</button>
        </form>
      </div>
    </div>
  );
}
