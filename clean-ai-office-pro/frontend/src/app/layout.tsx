import type { Metadata, Viewport } from "next";
import Shell from "@/components/Shell";
import Pwa from "@/components/Pwa";
import "./globals.css";

export const metadata: Metadata = {
  title: "CLEAN AI OFFICE PRO",
  description: "Digitaal kantoor met AI-medewerkers voor Clean Schoonmaakbedrijf B.V.",
  applicationName: "Clean Business PRO",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/favicon.svg" }, { url: "/icons/icon-192.png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Clean Business PRO", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#13517C", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl">
      <body>
        <Shell>{children}</Shell>
        <Pwa />
      </body>
    </html>
  );
}
