"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { LayoutDashboard, Tv, Clapperboard, ShieldCheck, Cpu, Users, LogOut, Menu, X, Sparkles, Loader2 } from "lucide-react";
import { api, type User } from "@/lib/api";
import { LANGS, useI18n, type Lang } from "@/lib/i18n";

const AuthContext = createContext<{ user: User; refresh: () => void } | null>(null);
export const useAuth = () => {
  const c = useContext(AuthContext);
  if (!c) throw new Error("useAuth buiten Shell");
  return c;
};

export function Shell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [pending, setPending] = useState(0);
  const [open, setOpen] = useState(false);

  const load = () => api<User>("/auth/me").then((u) => {
    setUser(u);
    if (u.language && !localStorage.getItem("lang")) setLang(u.language as Lang);
  }).catch(() => router.replace("/login"));

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!user) return;
    const tick = () => api<unknown[]>("/approvals?status=pending").then((a) => setPending(a.length)).catch(() => {});
    tick();
    const id = setInterval(tick, 10000);
    return () => clearInterval(id);
  }, [user]);
  useEffect(() => setOpen(false), [pathname]);

  if (!user) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="animate-spin text-brand-400" /></div>;

  const nav = [
    { href: "/", label: t("dashboard"), icon: LayoutDashboard },
    { href: "/channels", label: t("channels"), icon: Tv },
    { href: "/projects", label: t("projects"), icon: Clapperboard },
    { href: "/approvals", label: t("approvals"), icon: ShieldCheck, badge: pending },
    { href: "/settings", label: t("settings"), icon: Cpu },
    ...(user.role === "admin" ? [{ href: "/users", label: t("users"), icon: Users }] : []),
  ];
  const changeLang = (l: Lang) => { setLang(l); api("/auth/me", { method: "PATCH", json: { language: l } }).catch(() => {}); };
  const logout = async () => { await api("/auth/logout", { method: "POST" }); router.replace("/login"); };

  const sidebar = (
    <nav className="flex h-full flex-col gap-1 p-4" aria-label="Hoofdnavigatie">
      <Link href="/" className="mb-6 flex items-center gap-3 px-2">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-fuchsia-600 shadow-lg shadow-brand-900/50"><Sparkles size={18} className="text-white" /></span>
        <span className="leading-tight"><span className="block text-sm font-semibold text-white">{t("app")}</span><span className="block text-[11px] text-slate-500">{t("tagline")}</span></span>
      </Link>
      {nav.map(({ href, label, icon: Icon, badge }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${active ? "bg-white/[0.07] text-white shadow-inner" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"}`}>
            <Icon size={18} className={active ? "text-brand-400" : "text-slate-500 group-hover:text-slate-300"} />
            <span className="flex-1">{label}</span>
            {!!badge && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">{badge}</span>}
          </Link>
        );
      })}
      <div className="mt-auto space-y-3 border-t border-white/5 pt-4">
        <label className="block px-2">
          <span className="sr-only">{t("language")}</span>
          <select value={lang} onChange={(e) => changeLang(e.target.value as Lang)} className="input py-1.5 text-xs">
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-3 px-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-xs font-semibold uppercase text-white">{user.email[0]}</span>
          <div className="min-w-0 flex-1"><div className="truncate text-xs text-slate-200">{user.email}</div><div className="text-[11px] capitalize text-slate-500">{user.role}</div></div>
          <button onClick={logout} className="rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-white" title={t("logout")} aria-label={t("logout")}><LogOut size={16} /></button>
        </div>
      </div>
    </nav>
  );

  return (
    <AuthContext.Provider value={{ user, refresh: load }}>
      <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.12),transparent_55%)]">
        <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 border-e border-white/5 bg-ink-900/70 backdrop-blur-xl lg:block">{sidebar}</aside>
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/5 bg-ink-950/80 px-4 py-3 backdrop-blur lg:hidden">
          <span className="flex items-center gap-2 text-sm font-semibold text-white"><Sparkles size={16} className="text-brand-400" />{t("app")}</span>
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-300 hover:bg-white/5" aria-label="Menu"><Menu size={20} /></button>
        </header>
        {open && (
          <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)}>
            <aside className="absolute inset-y-0 start-0 w-72 bg-ink-900 animate-fade-up" onClick={(e) => e.stopPropagation()}>
              <button onClick={() => setOpen(false)} className="absolute end-3 top-3 rounded-lg p-2 text-slate-400" aria-label="Sluiten"><X size={18} /></button>
              {sidebar}
            </aside>
          </div>
        )}
        <main className="px-4 py-8 sm:px-8 lg:ms-64 lg:px-10"><div className="mx-auto max-w-7xl">{children}</div></main>
      </div>
    </AuthContext.Provider>
  );
}
