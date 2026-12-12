import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/noto-sans-arabic/400.css";
import "@fontsource/noto-sans-arabic/600.css";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  title: { default: "AI YouTube Studio", template: "%s · AI YouTube Studio" },
  description: "Multi-agent platform voor het produceren, beheren en laten groeien van YouTube-kanalen.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#07090f", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl" dir="ltr" className="dark">
      <body><I18nProvider>{children}</I18nProvider></body>
    </html>
  );
}
