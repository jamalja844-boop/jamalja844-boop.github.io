import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({ resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } }, test: { setupFiles: ["tests/setup.ts"], globalSetup: ["tests/global.ts"], maxWorkers: 4, testTimeout: 120000, hookTimeout: 120000 } });
