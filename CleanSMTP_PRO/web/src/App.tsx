import React from "react";
import { AccountPage, AdminTabs, SettingsJson, StatusPage } from "./common/admin";
import { AuthProvider, NavItem, Shell, useAuth } from "./common/auth";
import { t, useLang } from "./common/i18n";
import { usePath } from "./common/ui";
import { Campaigns, Templates } from "./pages/Campaigns";
import { Contacts } from "./pages/Contacts";
import { Dashboard, Messages, Reports } from "./pages/Overview";
import { Accounts, Domains, Webhooks } from "./pages/Setup";

const NAME = "CLEAN SMTP PRO";

const REQUIREMENTS = [
  { naam: "Server", nodig: "Een Windows-pc, server of VPS met PostgreSQL waarop deze applicatie draait. Voor afmeldlinks en afbeeldingen moet het adres (PUBLIC_URL) vanaf internet bereikbaar zijn, bij voorkeur via HTTPS." },
  { naam: "SMTP-server", nodig: "Een bestaand mailaccount (bv. van uw hostingprovider of Microsoft 365) of een eigen mailserver op een VPS (zie docs/VPS-MAILSERVER.md). Er zit geen betaalde verzenddienst in de software." },
  { naam: "DNS", nodig: "Toegang tot de DNS van uw domein om SPF, DKIM en DMARC in te stellen. De controle in de app leest alleen openbare DNS." },
  { naam: "Bounces", nodig: "Optioneel: koppeling van de mailbox of mailserver die bounceberichten ontvangt via scripts/bounce_pipe.py (API-sleutel met recht 'bounces'). Zonder dit worden alleen directe weigeringen (5xx) herkend." },
  { naam: "Koppelingen", nodig: "Tijdregistratie, Rittenregistratie en CLEAN BUSINESS PRO versturen rapporten via /api/v1/send met een API-sleutel met recht 'verzenden'." },
];

function Router() {
  const { user, can } = useAuth();
  const path = usePath().split("?")[0];
  useLang();
  const nav: NavItem[] = [
    { to: "/", label: t("dashboard"), icon: "📊", perm: "dashboard" },
    { to: "/campagnes", label: "Campagnes", icon: "📣", perm: "campagnes:lezen" },
    { to: "/sjablonen", label: "Sjablonen", icon: "🧩", perm: "sjablonen:lezen" },
    { to: "/contacten", label: "Contacten", icon: "👥", perm: "contacten:lezen" },
    { to: "/berichten", label: "Berichten", icon: "✉", perm: "berichten:lezen" },
    { to: "/rapportages", label: t("reports"), icon: "📄", perm: "rapporten" },
    { sep: "Verzending" },
    { to: "/accounts", label: "SMTP-accounts", icon: "🖧", perm: "accounts:lezen" },
    { to: "/domeinen", label: "Domeinen", icon: "🌐", perm: "domeinen:lezen" },
    { to: "/webhooks", label: "Webhooks", icon: "🔗", perm: "webhooks:lezen" },
    { sep: "Beheer" },
    { to: "/beheer", label: t("settings"), icon: "⚙", perm: "instellingen" },
    { to: "/status", label: "Systeemstatus", icon: "🩺" },
  ];
  let page: React.ReactNode;
  if (user && user.perms.length === 0) page = <div className="card">Uw rol heeft geen toegang tot CLEAN SMTP PRO. Neem contact op met de beheerder.</div>;
  else if (path === "/") page = can("dashboard") ? <Dashboard /> : <Campaigns />;
  else if (path.startsWith("/campagnes")) page = <Campaigns />;
  else if (path.startsWith("/sjablonen")) page = <Templates />;
  else if (path === "/contacten") page = <Contacts />;
  else if (path === "/berichten") page = <Messages />;
  else if (path === "/rapportages") page = <Reports />;
  else if (path === "/accounts") page = <Accounts />;
  else if (path === "/domeinen") page = <Domains />;
  else if (path === "/webhooks") page = <Webhooks />;
  else if (path === "/account") page = <AccountPage />;
  else if (path === "/status") page = <StatusPage requirements={REQUIREMENTS} />;
  else if (path === "/beheer") page = <AdminTabs extra={[
    ["verzending", "Verzending", <SettingsJson keyName="verzending" title="Verzending en wachtrij" help="Herhaalpogingen gelden alleen voor tijdelijke fouten (4xx, verbinding). Permanente weigeringen (5xx) worden niet herhaald en komen bij hard bounces op de onderdrukkingslijst."
      fields={[{ k: "transactioneel_account_id", label: "Account-ID voor API- en bevestigingsmails (leeg = eerste geschikte)", type: "number" }, { k: "max_pogingen", label: "Maximaal aantal pogingen", type: "number" },
        { k: "wachttijden_minuten", label: "Wachttijden tussen pogingen (minuten)", type: "list" }, { k: "batch_grootte", label: "Berichten per verzendronde (elke 30 s)", type: "number" },
        { k: "vier_ogen", label: "Vier-ogenprincipe: goedkeurder mag niet de maker zijn", type: "bool" }, { k: "max_ontvangers_api", label: "Max. ontvangers per API-verzoek", type: "number" }]} />],
    ["afzender", "Afzender en afmelden", <SettingsJson keyName="afzender" title="Voettekst campagnes" help="Wordt onder elke campagne gezet als de inhoud zelf geen {{afmeldlink}} bevat. Vermeld de identiteit van de afzender (wettelijk verplicht)."
      fields={[{ k: "voettekst", label: "Bedrijfsgegevens" }, { k: "afmeldtekst", label: "Tekst voor de afmeldlink" }]} />],
  ]} />;
  else page = <div className="card">Pagina niet gevonden</div>;
  return <Shell appName={NAME} nav={nav}>{page}</Shell>;
}

export function App() {
  return <AuthProvider appName={NAME}><Router /></AuthProvider>;
}
