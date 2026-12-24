import React from "react";
import { AccountPage, AdminTabs, SettingsJson, StatusPage, UsersPage } from "./common/admin";
import { AuthProvider, NavItem, Shell, useAuth } from "./common/auth";
import { t, useLang } from "./common/i18n";
import { api } from "./common/api";
import { useApi, usePath } from "./common/ui";
import { EmployeeApp } from "./pages/EmployeeApp";
import { Dashboard, Entries, LeavePage, Weeks } from "./pages/Office";
import { Customers, Employees, Payroll, Planning, Reports } from "./pages/Office2";

const NAME = "CLEAN TIJDREGISTRATIE PRO";

const REQUIREMENTS = [
  { naam: "Server", nodig: "Een Windows-pc of server (of VPS) met PostgreSQL waarop deze applicatie draait; telefoons verbinden via het netwerk/internet (HTTPS aanbevolen)." },
  { naam: "Telefoons", nodig: "Werkt in de browser van elke smartphone (PWA) en als Android/iOS-app. De app-bestanden moeten met een eigen ontwikkelaarsaccount worden ondertekend voor de stores." },
  { naam: "QR-codes", nodig: "Printer voor de QR-PDF per locatie. Camera van de telefoon om te scannen." },
  { naam: "NFC", nodig: "Android-app, of Chrome op Android via https. Een iPhone leest beschreven NFC-stickers zelf en opent de app in de browser; daarvoor moet het serveradres vanaf de telefoon bereikbaar zijn." },
  { naam: "Biometrie", nodig: "Alleen in de geïnstalleerde Android/iOS-app op toestellen met vingerafdruk of gezichtsherkenning." },
  { naam: "Pushmeldingen", nodig: "Meldingen verschijnen in de app. Echte pushberichten op een vergrendeld toestel vereisen Firebase (Android) en een Apple-ontwikkelaarsaccount (iOS); die zijn niet ingebouwd." },
  { naam: "E-mail", nodig: "Voor het verzenden van weekbriefjes: CLEAN SMTP PRO of een eigen SMTP-account." },
];

function Router() {
  const { user, can } = useAuth();
  const path = usePath().split("?")[0];
  useLang();
  const emps = useApi(() => (can("gebruikers") ? api<any[]>("/api/employees") : Promise.resolve([])), [user?.id]);
  const office = user && user.perms.some((p) => p !== "eigen");
  if (!office || path.startsWith("/app") || path.startsWith("/scan/")) {
    if (!user?.person_id && !office) return <div className="mobile"><div className="alert amber">Uw account is nog niet gekoppeld aan een medewerker. Neem contact op met kantoor.</div></div>;
    if (user?.person_id || !office) return <EmployeeApp />;
  }
  const nav: NavItem[] = [
    { to: "/", label: t("dashboard"), icon: "📊", perm: "dashboard" },
    { to: "/registraties", label: "Registraties", icon: "⏱", perm: "registraties:lezen" },
    { to: "/planning", label: t("planning"), icon: "📅", perm: "planning:lezen" },
    { to: "/weekbriefjes", label: "Weekbriefjes", icon: "📝", perm: "registraties:lezen" },
    { to: "/verlof", label: "Verlof en ziekte", icon: "🌴", perm: "verlof:lezen" },
    { sep: "Gegevens" },
    { to: "/medewerkers", label: t("employees"), icon: "👥", perm: "medewerkers:lezen" },
    { to: "/klanten", label: "Klanten en locaties", icon: "🏢", perm: "klanten:lezen" },
    { to: "/loon", label: t("payroll"), icon: "💶", perm: "loon:lezen" },
    { to: "/rapportages", label: t("reports"), icon: "📄", perm: "rapporten" },
    { sep: "Beheer" },
    { to: "/beheer", label: t("settings"), icon: "⚙", perm: "instellingen" },
    { to: "/status", label: "Systeemstatus", icon: "🩺" },
    ...(user?.person_id ? [{ to: "/app", label: "Medewerker-app", icon: "📱" }] : []),
  ];
  let page: React.ReactNode;
  if (path === "/") page = can("dashboard") ? <Dashboard /> : <Entries />;
  else if (path === "/registraties") page = <Entries />;
  else if (path === "/planning") page = <Planning />;
  else if (path === "/weekbriefjes") page = <Weeks />;
  else if (path === "/verlof") page = <LeavePage />;
  else if (path === "/medewerkers") page = <Employees />;
  else if (path === "/klanten") page = <Customers />;
  else if (path === "/loon") page = <Payroll />;
  else if (path === "/rapportages") page = <Reports />;
  else if (path === "/account") page = <AccountPage />;
  else if (path === "/status") page = <StatusPage requirements={REQUIREMENTS} />;
  else if (path === "/beheer") page = <AdminTabs extra={[
    ["registratie", "Registratie", <SettingsJson keyName="registratie" title="Registratieregels" help="Locatiecontrole gebeurt alleen op het moment van in- of uitklokken en slaat geen coördinaten op. Zet deze alleen aan als u daar een geldige grondslag voor heeft en medewerkers zijn geïnformeerd."
      fields={[{ k: "locatiecontrole", label: "Locatiecontrole bij in-/uitklokken", type: "select", options: [["uit", "Uit"], ["waarschuwen", "Waarschuwen bij afwijking"], ["verplicht", "Verplicht op locatie"]] },
        { k: "straal_meter", label: "Standaard straal (m)", type: "number" }, { k: "te_laat_na_minuten", label: "Te laat na (minuten)", type: "number" },
        { k: "vergeten_uitklokken_na_uren", label: "Melding vergeten uitklokken na (uur)", type: "number" }, { k: "offline_max_uren", label: "Offline acties maximaal (uur oud)", type: "number" },
        { k: "pauze_waarschuwing_na_uren", label: "Pauzewaarschuwing na (uur)", type: "number" }, { k: "pauze_minimaal_minuten", label: "Minimale pauze (min)", type: "number" },
        { k: "handmatig_max_dagen_terug", label: "Handmatige uren max. dagen terug", type: "number" }]} />],
    ["briefjes", "Weekbriefjes", <SettingsJson keyName="urenbriefjes" title="Weekbriefjes" fields={[{ k: "ontvanger", label: "Ontvanger goedgekeurde weekbriefjes" }, { k: "handtekening_medewerker_verplicht", label: "Handtekening medewerker verplicht", type: "bool" }, { k: "handtekening_leidinggevende_verplicht", label: "Handtekening leidinggevende verplicht", type: "bool" }]} />],
    ["users2", "Accounts medewerkers", <UsersPage personLabel="Medewerker" persons={(emps.data || []).map((e) => ({ id: e.id, name: `${e.name} (${e.personnel_number})` }))} />],
  ]} />;
  else if (path.startsWith("/scan/")) page = <div className="alert amber">Dit is een inkloksticker. Uw kantooraccount is niet aan een medewerker gekoppeld; log in met een medewerkersaccount of koppel uw account via Beheer → Gebruikers.</div>;
  else page = <div className="card">Pagina niet gevonden</div>;
  return <Shell appName={NAME} nav={nav}>{page}</Shell>;
}

export function App() {
  return <AuthProvider appName={NAME}><Router /></AuthProvider>;
}
