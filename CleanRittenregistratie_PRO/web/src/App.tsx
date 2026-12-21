import React from "react";
import { AccountPage, AdminTabs, SettingsJson, StatusPage, UsersPage } from "./common/admin";
import { AuthProvider, NavItem, Shell, useAuth } from "./common/auth";
import { t, useLang } from "./common/i18n";
import { api } from "./common/api";
import { useApi, usePath } from "./common/ui";
import { DriverApp } from "./pages/DriverApp";
import { Costs, Dashboard, Notifications, Reports, Trips } from "./pages/Office";
import { Drivers, Hardware, RatesSettings, SharedFavorites, TripTypesSettings, Vehicles } from "./pages/Fleet";

const NAME = "CLEAN RITTENREGISTRATIE PRO";

const REQUIREMENTS = [
  { naam: "Server", nodig: "Een Windows-pc, server of VPS met PostgreSQL waarop deze applicatie draait. Telefoons verbinden via het netwerk of internet (HTTPS aanbevolen; GPS in de browser werkt alleen via HTTPS of localhost)." },
  { naam: "Telefoons", nodig: "Werkt in de browser van elke smartphone (PWA) en als Android/iOS-app. Voor de stores is ondertekening met een eigen Google Play- en Apple-ontwikkelaarsaccount nodig." },
  { naam: "GPS", nodig: "De GPS van de telefoon, alleen tijdens een zakelijke rit waarbij de chauffeur GPS aanzet. De app moet daarvoor open blijven; volgen op de achtergrond is bewust niet ingebouwd." },
  { naam: "OCR (km-teller, kentekenbewijs, bonnen)", nodig: "Tesseract OCR (gratis, open source) op de server. De installer installeert het; zonder Tesseract vult de gebruiker de waarden zelf in." },
  { naam: "RDW-gegevens", nodig: "Internettoegang van de server naar opendata.rdw.nl (gratis open data van de RDW, geen account nodig)." },
  { naam: "Kaart", nodig: "OpenStreetMap-tegels via internet (gratis; houd u aan het gebruiksbeleid van tile.openstreetmap.org of stel in Beheer een eigen tegelserver in)." },
  { naam: "GPS-box / OBD-II", nodig: "Optioneel: een eigen tracker die het OsmAnd-protocol ondersteunt en een server die vanaf internet bereikbaar is." },
  { naam: "Werktijd", nodig: "Optioneel: CLEAN TIJDREGISTRATIE PRO met een API-sleutel (scope 'inklokken' en 'locaties:lezen') voor inklokken na een rit." },
];

function Router() {
  const { user, can } = useAuth();
  const path = usePath().split("?")[0];
  useLang();
  const drivers = useApi(() => (can("gebruikers") ? api<any[]>("/api/drivers") : Promise.resolve([])), [user?.id]);
  const office = user && user.perms.some((p) => p !== "eigen");
  if (!office || path.startsWith("/app")) {
    if (!user?.person_id && !office) return <div className="mobile"><div className="alert amber">Uw account is nog niet gekoppeld aan een bestuurder. Neem contact op met kantoor.</div></div>;
    if (user?.person_id || !office) return <DriverApp />;
  }
  const nav: NavItem[] = [
    { to: "/", label: t("dashboard"), icon: "📊", perm: "dashboard" },
    { to: "/ritten", label: "Ritten", icon: "🚗", perm: "ritten:lezen" },
    { to: "/kosten", label: "Kosten", icon: "⛽", perm: "kosten:lezen" },
    { to: "/rapportages", label: t("reports"), icon: "📄", perm: "rapporten" },
    { sep: "Vloot" },
    { to: "/voertuigen", label: "Voertuigen", icon: "🚐", perm: "voertuigen:lezen" },
    { to: "/bestuurders", label: "Bestuurders", icon: "👤", perm: "bestuurders:lezen" },
    { to: "/hardware", label: "Hardwaremodules", icon: "📡", perm: "hardware" },
    { sep: "Beheer" },
    { to: "/meldingen", label: t("notifications"), icon: "🔔", perm: "dashboard" },
    { to: "/beheer", label: t("settings"), icon: "⚙", perm: "instellingen" },
    { to: "/status", label: "Systeemstatus", icon: "🩺" },
    ...(user?.person_id ? [{ to: "/app", label: "Chauffeurs-app", icon: "📱" }] : []),
  ];
  let page: React.ReactNode;
  if (path === "/") page = can("dashboard") ? <Dashboard /> : <Trips />;
  else if (path === "/ritten") page = <Trips />;
  else if (path === "/kosten") page = <Costs />;
  else if (path === "/rapportages") page = <Reports />;
  else if (path.startsWith("/voertuigen")) page = <Vehicles />;
  else if (path === "/bestuurders") page = <Drivers />;
  else if (path === "/hardware") page = <Hardware />;
  else if (path === "/meldingen") page = <Notifications />;
  else if (path === "/account") page = <AccountPage />;
  else if (path === "/status") page = <StatusPage requirements={REQUIREMENTS} />;
  else if (path === "/beheer") page = <AdminTabs extra={[
    ["ritsoorten", "Ritsoorten", <TripTypesSettings />],
    ["vergoeding", "Kilometervergoeding", <RatesSettings />],
    ["kmstand", "Km-controles", <SettingsJson keyName="kmstand" title="Controles op km-standen" help="Waarschuwingen bij afwijkende of onwaarschijnlijke km-standen. Een eindstand lager dan de beginstand wordt altijd geweigerd."
      fields={[{ k: "max_km_per_rit", label: "Maximaal aantal km per rit", type: "number" }, { k: "max_gemiddelde_kmh", label: "Maximale gemiddelde snelheid (km/h)", type: "number" },
        { k: "afwijking_gps_procent", label: "Toegestane afwijking GPS-afstand (%)", type: "number" }, { k: "max_gat_km", label: "Waarschuwen bij gat met vorige rit van meer dan (km)", type: "number" },
        { k: "prive_limiet_km_jaar", label: "Privé-limiet per jaar (km) bij verklaring/bijtelling", type: "number" }]} />],
    ["gps", "GPS", <SettingsJson keyName="gps" title="GPS-registratie" help="GPS wordt alleen gebruikt tijdens een actieve zakelijke rit van een ritsoort waarvoor GPS is toegestaan, en alleen als de chauffeur het bij de start aanzet. Hoe lang routes bewaard blijven stelt u in onder Bewaartermijnen. Zet GPS uit als er geen geldige grondslag is (AVG)."
      fields={[{ k: "modus", label: "GPS", type: "select", options: [["tijdens_rit", "Toegestaan tijdens zakelijke ritten"], ["uit", "Uit (nooit locatie vastleggen)"]] },
        { k: "interval_seconden", label: "Verzendinterval (seconden)", type: "number" }, { k: "max_nauwkeurigheid_m", label: "Punten negeren met nauwkeurigheid slechter dan (m)", type: "number" }]} />],
    ["herinneringen", "Herinneringen", <SettingsJson keyName="herinneringen" title="Herinneringen" fields={[{ k: "dagen_vooraf", label: "Dagen vooraf waarschuwen (APK, lease, verzekering, documenten)", type: "number" }, { k: "onderhoud_km_vooraf", label: "Km vooraf waarschuwen voor onderhoud", type: "number" }]} />],
    ["kaart", "Kaart", <SettingsJson keyName="kaart" title="Kaart" help="Standaard de openbare OpenStreetMap-tegelserver. Voor intensief gebruik: stel een eigen tegelserver in." fields={[{ k: "tegels", label: "Tegel-URL ({z}/{x}/{y})" }, { k: "bron", label: "Bronvermelding" }]} />],
    ["favorieten", "Favoriete adressen", <SharedFavorites />],
    ["koppelingen", "Koppelingen", <SettingsJson keyName="koppelingen" title="Koppeling met CLEAN TIJDREGISTRATIE PRO" help="Adres van de Tijdregistratie-server (bijv. http://192.168.1.10:8120) en een API-sleutel die in Tijdregistratie is aangemaakt met de scopes 'inklokken' en 'locaties:lezen'. De sleutel wordt versleuteld opgeslagen." fields={[{ k: "tijd_url", label: "Adres Tijdregistratie" }, { k: "tijd_key", label: "API-sleutel" }]} />],
    ["users2", "Accounts bestuurders", <UsersPage personLabel="Bestuurder" persons={(drivers.data || []).map((d) => ({ id: d.id, name: `${d.name}${d.personnel_number ? ` (${d.personnel_number})` : ""}` }))} />],
  ]} />;
  else page = <div className="card">Pagina niet gevonden</div>;
  return <Shell appName={NAME} nav={nav}>{page}</Shell>;
}

export function App() {
  return <AuthProvider appName={NAME}><Router /></AuthProvider>;
}
