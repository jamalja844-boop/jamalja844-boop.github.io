import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss()],
  base: "./", // werkt ook in een submap (GitHub Pages)
  build: {
    target: "es2022",
    cssMinify: true,
    chunkSizeWarningLimit: 600, // three.js wordt lazy geladen (alleen in de hero)
    rollupOptions: {
      output: {
        // Vite 8 (Rolldown): manualChunks moet een functie zijn
        manualChunks: (id: string) => (id.includes("node_modules/three") ? "three" : id.includes("node_modules/gsap") ? "gsap" : undefined),
      },
    },
  },
});
