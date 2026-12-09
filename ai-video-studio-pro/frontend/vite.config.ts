import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// VITE_BASE lets the static build live under a sub-path (e.g. GitHub Pages /ai-video-studio-pro/).
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8000", "/mcp": "http://localhost:8000" },
  },
  test: { environment: "jsdom" },
});
