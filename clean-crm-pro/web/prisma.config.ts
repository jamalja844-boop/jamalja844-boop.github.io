import { defineConfig } from "prisma/config";
try { process.loadEnvFile?.(".env"); } catch { /* productie gebruikt echte omgevingsvariabelen */ }
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "postgresql://localhost/clean" },
});
