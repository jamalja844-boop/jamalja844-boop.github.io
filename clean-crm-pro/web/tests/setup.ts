import { inject } from "vitest";
import pg from "pg";
process.loadEnvFile(".env"); const base = new URL(inject("db" as never) as unknown as string), tpl = base.pathname.slice(1), name = `${tpl}_${process.env.VITEST_POOL_ID}_${process.pid}_${Math.random().toString(36).slice(2, 7)}`;
const c = new pg.Client({ connectionString: inject("admin" as never) as unknown as string }); await c.connect(); for (let i = 0; ; i++) try { await c.query(`CREATE DATABASE ${name} TEMPLATE ${tpl}`); break; } catch (e) { if (i > 20) throw e; await new Promise((r) => setTimeout(r, 150)); } await c.end(); base.pathname = `/${name}`;
Object.assign(process.env, { DATABASE_URL: base.toString(), INLINE_EVENTS: "1", TZ: "Europe/Amsterdam", DATA_DIR: `/tmp/cleancrm-test-${name}`, ALLOW_PLAIN_MAIL: "1", REDIS_URL: `${process.env.REDIS_URL!.replace(/\/\d+$/, "")}/${(Number(process.env.VITEST_POOL_ID) % 14) + 1}` }); delete process.env.SETUP_TOKEN;
