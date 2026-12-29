import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";

/**
 * Voert openstaande databasewijzigingen uit, elk als één geheel: gaat er iets mis, dan verandert er niets.
 * Gebruikt dezelfde administratie als `prisma migrate deploy`, zodat beide door elkaar te gebruiken zijn.
 */
export async function migrate(dir = process.env.MIGRATIONS_DIR ?? join(process.cwd(), "prisma", "migrations")): Promise<string[]> {
  const c = new Client({ connectionString: process.env.DATABASE_URL }), done: string[] = []; await c.connect();
  try {
    await c.query("SELECT pg_advisory_lock(72707369)");
    await c.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (id VARCHAR(36) PRIMARY KEY NOT NULL, checksum VARCHAR(64) NOT NULL, finished_at TIMESTAMPTZ, migration_name VARCHAR(255) NOT NULL, logs TEXT, rolled_back_at TIMESTAMPTZ, started_at TIMESTAMPTZ NOT NULL DEFAULT now(), applied_steps_count INTEGER NOT NULL DEFAULT 0)`);
    const had = new Map((await c.query(`SELECT migration_name, checksum, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`)).rows.map((r) => [r.migration_name as string, r]));
    for (const name of (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
      const sql = await readFile(join(dir, name, "migration.sql"), "utf8"), sum = createHash("sha256").update(sql).digest("hex"), old = had.get(name);
      if (old) { if (!old.finished_at) throw new Error(`De databasewijziging ${name} is eerder halverwege gestopt. Herstel eerst een back-up.`); if (old.checksum !== sum) console.warn(`Let op: ${name} is na het uitvoeren gewijzigd.`); continue; }
      await c.query("BEGIN"); try { await c.query(sql); await c.query(`INSERT INTO "_prisma_migrations" (id, checksum, migration_name, finished_at, applied_steps_count) VALUES ($1,$2,$3,now(),1)`, [randomUUID(), sum, name]); await c.query("COMMIT"); } catch (e) { await c.query("ROLLBACK"); throw new Error(`Databasewijziging ${name} is niet uitgevoerd: ${(e as Error).message}`); } done.push(name);
    }
    return done;
  } finally { await c.end(); }
}
