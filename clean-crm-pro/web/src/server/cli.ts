process.env.TZ ||= "Europe/Amsterdam";
import { createInterface } from "node:readline/promises";
import { db } from "./db";
import { hashPassword, passwordProblem, randomToken } from "./crypto";
import { revokeAll } from "./claude/oauth";
import { createBackup, listBackups, restoreBackup, verifyBackup } from "./backup";
import { migrate } from "./migrate";
import { seed } from "./seed";
import { testdata } from "./testdata";
import { audit, SYSTEM } from "./util";
const [cmd, ...a] = process.argv.slice(2); const cli = { ...SYSTEM, name: "Serverbeheer" };
const ask = async (q: string) => { const r = createInterface({ input: process.stdin, output: process.stdout }); const x = await r.question(q); r.close(); return x.trim(); };
const C: Record<string, () => Promise<void>> = {
  migrate: async () => { const l = await migrate(); console.log(l.length ? `Database bijgewerkt: ${l.join(", ")}` : "De database is al bij."); },
  seed: async () => { await seed(); console.log("Standaardteksten, tarieven en regels zijn aangevuld."); },
  testdata: async () => { await testdata(); console.log("Testomgeving gevuld. Inloggen: beheer@test.local, verkoop@, planning@, boekhouding@, amina@ of klant@test.local met wachtwoord Testomgeving2026"); },
  admin: async () => { const email = (a[0] ?? (await ask("E-mailadres: "))).toLowerCase(), name = a[1] ?? (await ask("Naam: ")); let pw = process.env.ADMIN_PASSWORD ?? ""; const gen = !pw; if (gen) pw = `Cl${randomToken(12)}7a`; const p = passwordProblem(pw); if (p) throw new Error(p); const u = await db.user.upsert({ where: { email }, create: { email, name, role: "BEHEERDER", passwordHash: await hashPassword(pw), mustChangePw: gen }, update: { role: "BEHEERDER", active: true, passwordHash: await hashPassword(pw), mustChangePw: gen, failedLogins: 0, lockedUntil: null, totpEnabled: false, totpSecret: null } }); await revokeAll(u.id, "nieuw wachtwoord"); await audit(cli, "WACHTWOORD", "users", null, `Beheerder ingesteld via de server: ${email}`); console.log(gen ? `Beheerder ${email} is klaar. Tijdelijk wachtwoord: ${pw}` : `Beheerder ${email} is klaar.`); },
  backup: async () => { const b = await createBackup(); console.log(`Back-up gemaakt en gecontroleerd: ${b.name} (${(b.size / 1e6).toFixed(1)} MB)`); }, backups: async () => { for (const b of await listBackups()) console.log(`${b.name}  ${(b.size / 1e6).toFixed(1)} MB`); }, verify: async () => { await verifyBackup(a[0]); console.log("De back-up is compleet en leesbaar."); },
  restore: async () => { if (!a[0]) throw new Error("Geef het pad van de back-up op"); if (a[1] !== "--ja" && (await ask("Dit vervangt alle huidige gegevens. Typ HERSTEL om door te gaan: ")) !== "HERSTEL") return console.log("Afgebroken."); const r = await restoreBackup(a[0]); console.log(`Herstel gelukt. De vorige bestanden staan in ${r.oudeBestanden}`); },
};
try { if (!C[cmd]) console.log("Opdrachten: migrate | seed | testdata (alleen APP_ENV=test) | admin [e-mail] [naam] | backup | backups | verify <naam> | restore <pad> [--ja]"); else await C[cmd](); } catch (e) { console.error((e as Error).message); process.exitCode = 1; } finally { await db.$disconnect(); process.exit(process.exitCode ?? 0); }
