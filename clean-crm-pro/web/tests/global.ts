import { execSync } from "node:child_process";
import pg from "pg";
// Er wordt één lege sjabloondatabase gemaakt; elk testbestand krijgt daar een eigen kopie van. Bestaande databases worden nooit gebruikt.
// Na afloop verwijdert de test alleen de databases die hij in deze ronde zelf heeft gemaakt.
export default async function ({ provide }: { provide: (k: string, v: string) => void }) {
  process.loadEnvFile(".env"); const admin = process.env.DATABASE_URL!; const u = new URL(admin); provide("admin", admin); const name = `cleancrm_test_${Date.now()}_${process.pid}`;
  const run = async (fn: (c: pg.Client) => Promise<unknown>) => { const c = new pg.Client({ connectionString: admin }); await c.connect(); try { await fn(c); } finally { await c.end(); } };
  await run((c) => c.query(`CREATE DATABASE ${name}`)); u.pathname = `/${name}`; execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: u.toString() }, stdio: "pipe" }); provide("db", u.toString());
  return () => run(async (c) => { const { rows } = await c.query("SELECT datname FROM pg_database WHERE datname = $1 OR starts_with(datname, $1 || '_')", [name]); for (const r of rows) await c.query(`DROP DATABASE "${r.datname}" WITH (FORCE)`); });
}
