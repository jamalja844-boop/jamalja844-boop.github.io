import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// De build komt in backend/web en wordt door de FastAPI-server zelf geserveerd (geen aparte webserver nodig).
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../backend/web", emptyOutDir: true, chunkSizeWarningLimit: 900 },
  server: { port: 5110, proxy: { "/api": "http://127.0.0.1:8110", "/u/": "http://127.0.0.1:8110", "/c/": "http://127.0.0.1:8110", "/img/": "http://127.0.0.1:8110", "/ws": { target: "ws://127.0.0.1:8110", ws: true } } },
});
