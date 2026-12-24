"use client";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { api, getToken, loginUrl, TOKEN_KEY } from "@/lib/api";
import { ToastProvider } from "./ui";

const NAV: [string, [string, string, string, string?][]][] = [
  ["Kantoor", [
    ["/", "🏢", "Digitaal kantoor"],
    ["/commandocentrum", "🛰️", "AI-commandocentrum"],
    ["/ai", "🤖", "AI-chat"],
    ["/groepschat", "💬", "Groepschat"],
    ["/goedkeuringen", "✅", "Goedkeuringscentrum", "approvals"],
    ["/meldingen", "🔔", "Meldingen", "notifications"],
    ["/taken", "📋", "Takenbeheer"],
    ["/agenda", "📆", "Agenda"],
  ]],
  ["Operatie", [
    ["/planning", "🗓️", "Personeelsplanning"],
    ["/uren", "⏱️", "Inklokken & uren"],
    ["/klanten", "🏬", "Klantenbeheer"],
    ["/personeel", "👥", "Personeel & HR"],
    ["/kwaliteit", "🧽", "Kwaliteit"],
  ]],
  ["Commercieel", [
    ["/offertes", "📄", "Offertes"],
    ["/klantenservice", "📨", "Klantenservice"],
    ["/sales", "📈", "Sales & CRM"],
    ["/marketing", "📣", "Marketing"],
  ]],
  ["Financieel", [
    ["/financieel", "💶", "Financieel overzicht"],
    ["/boekhouding", "📚", "Boekhouding"],
    ["/boekhoudkoppeling", "🔗", "Boekhoudkoppeling"],
    ["/boekhouder", "🧮", "Boekhoudersportaal"],
    ["/administratie", "🧾", "Administratie"],
    ["/documenten", "🗂️", "Documenten"],
  ]],
  ["Beheer", [
    ["/ai-instellingen", "🧠", "AI-koppelingen"],
    ["/koppelingen", "🔌", "Koppelingen"],
    ["/windows", "🪟", "Windows-programma's"],
    ["/systeem", "🖥️", "Systeem & logboek"],
    ["/instellingen", "⚙️", "Instellingen"],
  ]],
];

// Een externe boekhouder ziet alleen het portaal; de server weigert al het andere.
const NAV_EXTERN: typeof NAV = [["Boekhouding", [["/boekhouder", "🧮", "Boekhoudersportaal"], ["/mijn-account", "🔐", "Mijn account"]]]];

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [user, setUser] = useState<any>(null);
  const [counts, setCounts] = useState<{ approvals: number; notifications: number }>({ approvals: 0, notifications: 0 });
  const [dry, setDry] = useState(true);
  const [proef, setProef] = useState(false);
  const isLogin = path?.startsWith("/login");

  useEffect(() => {
    const t = (localStorage.getItem("cleanoffice_theme") as "light" | "dark") ||
      (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    setTheme(t);
    document.documentElement.dataset.theme = t;
  }, []);

  useEffect(() => {
    if (isLogin) { setReady(true); return; }
    if (!getToken()) { router.replace(loginUrl()); return; }
    api("/auth/me").then((u) => {
      setUser(u);
      const alleen = u.tweestaps_instellen ? "/mijn-account" : u.role === "medewerker" ? "/mijn-werk" : u.role === "boekhouder" && path !== "/mijn-account" ? "/boekhouder" : null;
      if (alleen && path !== alleen) router.replace(alleen);
      else setReady(true);
    }).catch(() => {});
  }, [isLogin, router, path]);

  useEffect(() => {
    if (isLogin || !ready || ["boekhouder", "medewerker"].includes(user?.role) || user?.tweestaps_instellen) return;
    const load = () =>
      api("/dashboard").then((d) => {
        setCounts({ approvals: d.kpi.goedkeuringen, notifications: d.kpi.ongelezen_meldingen });
        setDry(d.dry_run);
        setProef(d.omgeving === "proef");
      }).catch(() => {});
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, [isLogin, ready, path, user]);

  useEffect(() => setOpen(false), [path]);

  const toggleTheme = () => {
    const t = theme === "light" ? "dark" : "light";
    setTheme(t);
    document.documentElement.dataset.theme = t;
    localStorage.setItem("cleanoffice_theme", t);
  };

  if (isLogin) return <ToastProvider>{children}</ToastProvider>;
  if (!ready) return <div className="empty">Laden…</div>;
  if (path === "/mijn-werk" && user?.role === "medewerker") return <ToastProvider>{children}</ToastProvider>;

  return (
    <ToastProvider>
      <div className="shell">
        <nav className={`sidebar ${open ? "open" : ""}`}>
          <div className="logo"><img src="/clean-schoonmaakbedrijf-logo.png" alt="Clean Schoonmaakbedrijf" /></div>
          {(user?.role === "boekhouder" ? NAV_EXTERN : user?.role === "medewerker" ? [] : NAV).map(([group, items]) => (
            <div key={group}>
              <div className="group">{group}</div>
              {items.map(([href, icon, label, count]) => {
                const n = count ? counts[count as keyof typeof counts] : 0;
                const active = href === "/" ? path === "/" : path === href || !!path?.startsWith(href + "/");
                return (
                  <a key={href} href={href} className={active ? "active" : ""}>
                    <span>{icon}</span>{label}
                    {n > 0 && <span className="badge count">{n}</span>}
                  </a>
                );
              })}
            </div>
          ))}
          <div style={{ marginTop: "auto", padding: "14px 10px 4px", fontSize: ".72rem", opacity: .6 }}>
            Clean Schoonmaakbedrijf B.V.<br />Laan van Vollenhove 2081, Zeist
          </div>
        </nav>
        <div className="main">
          <header className="topbar">
            <button className="btn ghost sm hamburger" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
            <span className="title">CLEAN AI OFFICE PRO</span>
            {proef && <span className="badge proef" title="Afgeschermde testomgeving met fictieve gegevens. Uw echte administratie staat hier los van.">TESTOMGEVING</span>}
            {dry && !proef && user?.role !== "boekhouder" && <span className="badge warn" title="Externe acties worden gesimuleerd (DRY_RUN=true)">Simulatiemodus</span>}
            <span className="spacer" />
            <button className="btn ghost sm" onClick={toggleTheme} title="Donkere/lichte modus">{theme === "light" ? "🌙" : "☀️"}</button>
            <a className="small muted uname" href="/mijn-account" title="Wachtwoord en tweestapsverificatie">{user?.name}</a>
            <button className="btn sm" onClick={() => { localStorage.removeItem(TOKEN_KEY); location.href = "/login"; }}>Uitloggen</button>
          </header>
          <main className="content">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
