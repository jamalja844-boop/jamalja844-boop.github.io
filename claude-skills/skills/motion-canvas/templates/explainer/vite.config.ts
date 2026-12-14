import { defineConfig } from "vite";
import motionCanvasModule from "@motion-canvas/vite-plugin";
import ffmpegModule from "@motion-canvas/ffmpeg";

// CJS/ESM-interop: de plugins exporteren soms { default }
const motionCanvas = (motionCanvasModule as any).default ?? motionCanvasModule;
const ffmpeg = (ffmpegModule as any).default ?? ffmpegModule;

export default defineConfig({
  plugins: [motionCanvas(), ffmpeg()],
  server: { host: "127.0.0.1" },
});
