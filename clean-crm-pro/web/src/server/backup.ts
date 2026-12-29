import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat, mkdtemp, open } from "node:fs/promises";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { dataDir } from "./files";

// Back-up = databasedump + versleutelde bestanden in één tar.gz, daarna als geheel versleuteld met AES-256-GCM.
const dir = () => join(dataDir(), "backups"); const key = () => Buffer.from(process.env.APP_ENCRYPTION_KEY ?? "", "hex"); const MAGIC = Buffer.from("CCRMBK1\n");
const run = (cmd: string, args: string[], env: Record<string, string> = {}) => new Promise<void>((ok, no) => { const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"] }); let e = ""; p.stderr.on("data", (d) => (e += d)); p.on("error", (x) => no(new Error((x as any).code === "ENOENT" ? `${cmd} is niet geïnstalleerd op de server` : x.message))); p.on("close", (c) => (c === 0 ? ok() : no(new Error(`${cmd}: ${e.slice(-400)}`)))); });
/** Het databasewachtwoord gaat via de omgeving, nooit via de opdrachtregel. */
const pg = () => { const u = new URL(process.env.DATABASE_URL!); return { args: ["-h", u.hostname, "-p", u.port || "5432", "-U", decodeURIComponent(u.username), "-d", u.pathname.slice(1)], env: { PGPASSWORD: decodeURIComponent(u.password) } }; };
export async function createBackup(): Promise<{ name: string; size: number }> {
  if (key().length !== 32) throw new Error("APP_ENCRYPTION_KEY ontbreekt"); await mkdir(dir(), { recursive: true }); await mkdir(join(dataDir(), "files"), { recursive: true }); const t = await mkdtemp(join(tmpdir(), "ccrm-")); try { const { args, env } = pg(); await run("pg_dump", [...args, "-Fc", "-f", join(t, "database.dump")], env); const tgz = join(t, "backup.tgz"); await run("tar", ["-czf", tgz, "-C", t, "database.dump", "-C", dataDir(), "files"]); const name = `cleancrm-${new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19)}.bak`; const out = join(dir(), name); const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(), iv); const w = createWriteStream(out + ".part"); w.write(MAGIC); w.write(iv); await pipeline(createReadStream(tgz), c, w, { end: true }); const h = await open(out + ".part", "a"); await h.write(c.getAuthTag()); await h.close(); await rename(out + ".part", out); await verifyBackup(name); return { name, size: (await stat(out)).size }; } finally { await rm(t, { recursive: true, force: true }); }
}
async function decryptTo(file: string, to: string) { const s = (await stat(file)).size; const h = await open(file, "r"); const head = Buffer.alloc(20), tag = Buffer.alloc(16); await h.read(head, 0, 20, 0); await h.read(tag, 0, 16, s - 16); await h.close(); if (!head.subarray(0, 8).equals(MAGIC)) throw new Error("Dit is geen geldige back-up van CLEAN CRM PRO"); const d = createDecipheriv("aes-256-gcm", key(), head.subarray(8)); d.setAuthTag(tag); try { await pipeline(createReadStream(file, { start: 20, end: s - 17 }), d, createWriteStream(to)); } catch { throw new Error("De back-up is beschadigd of met een andere sleutel gemaakt"); } }
/** Leest de back-up volledig terug om zeker te weten dat hij bruikbaar is. */
export async function verifyBackup(name: string) { const t = await mkdtemp(join(tmpdir(), "ccrm-")); try { await decryptTo(backupPath(name), join(t, "b.tgz")); await run("tar", ["-tzf", join(t, "b.tgz")]); } finally { await rm(t, { recursive: true, force: true }); } }
export async function restoreBackup(file: string) { const t = await mkdtemp(join(tmpdir(), "ccrm-")); try { await decryptTo(file, join(t, "b.tgz")); await run("tar", ["-xzf", join(t, "b.tgz"), "-C", t]); const { args, env } = pg(); await run("pg_restore", [...args, "--clean", "--if-exists", "--no-owner", "--single-transaction", join(t, "database.dump")], env); const cur = join(dataDir(), "files"), old = join(dataDir(), `files-voor-herstel-${Date.now()}`); await rename(cur, old).catch(() => {}); await run("cp", ["-a", join(t, "files"), cur]); return { oudeBestanden: old }; } finally { await rm(t, { recursive: true, force: true }); } }
export const backupPath = (n: string) => { if (!/^cleancrm-[\d-]+\.bak$/.test(n)) throw new Error("Ongeldige bestandsnaam"); return join(dir(), n); };
export async function listBackups() { const f = await readdir(dir()).catch(() => []); return (await Promise.all(f.filter((x) => /^cleancrm-[\d-]+\.bak$/.test(x)).map(async (name) => { const s = await stat(join(dir(), name)); return { name, size: s.size, at: s.mtime }; }))).sort((a, b) => +b.at - +a.at); }
export async function pruneBackups(days: number) { const l = await listBackups(); for (const b of l.slice(3)) if (Date.now() - +b.at > days * 864e5) await rm(backupPath(b.name));
  // Bestanden die bij een herstel opzij zijn gezet, blijven 30 dagen bewaard
  for (const d of await readdir(dataDir()).catch(() => [])) { const t = Number(/^files-voor-herstel-(\d+)$/.exec(d)?.[1]); if (t && Date.now() - t > 30 * 864e5) await rm(join(dataDir(), d), { recursive: true, force: true }); } }
export const removeBackup = (n: string) => rm(backupPath(n));
