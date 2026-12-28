// Browsertests tegen een draaiende testomgeving: E2E_URL=http://localhost:3100 playwright test -c e2e/playwright.config.ts
import { defineConfig } from "playwright/test";
export default defineConfig({ testDir: ".", timeout: 45000, expect: { timeout: 7000 }, workers: 2, fullyParallel: false, reporter: "list", outputDir: process.env.E2E_OUT ?? "../.tmp/e2e", use: { actionTimeout: 9000,  baseURL: process.env.E2E_URL ?? "http://localhost:3100", locale: "nl-NL", timezoneId: "Europe/Amsterdam", viewport: { width: 1440, height: 900 }, trace: "off", screenshot: "only-on-failure" } });
