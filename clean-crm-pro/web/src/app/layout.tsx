import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/bricolage-grotesque"; import "@fontsource-variable/instrument-sans"; import "./globals.css";
import { Providers } from "@/lib/session";
import { Toaster } from "@/components/ui";
export const metadata: Metadata = { title: { default: "CLEAN CRM PRO", template: "%s | CLEAN CRM PRO" }, description: "Klanten, offertes, planning en facturen van Clean Schoonmaakbedrijf", robots: { index: false, follow: false }, icons: { icon: "/icon.png", apple: "/apple-icon.png" }, manifest: "/manifest.webmanifest" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#0f2233" }] };
const THEME = `try{var t=localStorage.getItem("thema");document.documentElement.dataset.theme=t==="dark"||t==="light"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){}`;
export default function Root({ children }: { children: ReactNode }) { return <html lang="nl" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: THEME }} /></head><body><Providers>{children}<Toaster /></Providers></body></html>; }
