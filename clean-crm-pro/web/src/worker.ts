process.env.TZ ||= "Europe/Amsterdam";
import { Worker } from "bullmq";
import "@/server/modules";
import { db } from "@/server/db";
import { newRedis, redis, withLock } from "@/server/redis";
import { queue } from "@/server/events";
import { runAutomations } from "@/server/modules/automations";
import { syncAllMail } from "@/server/modules/mail";
import { processFollowUps } from "@/server/modules/followup";
import { expireQuotes } from "@/server/modules/quotes";
import { contractJobs } from "@/server/modules/contracts";
import { overdueJob } from "@/server/modules/invoices";
import { freezeOld } from "@/server/invoice/service";
import { reminderJob } from "@/server/modules/agenda";
import { syncCalendars } from "@/server/modules/calendars";
import { syncJortt, syncUren } from "@/server/modules/integrations";
import { lateJob } from "@/server/modules/staff";
import { adviceJob } from "@/server/ads/advice";
import { socialJob } from "@/server/social/publish";
import { insightJob, syncComments } from "@/server/social/insight";
import { draftJob } from "@/server/modules/social";
import { pollTakes, renderJob, startTake } from "@/server/video/project";
import { createBackup, pruneBackups } from "@/server/backup";
import { cleanLinks } from "@/server/claude/oauth";
import { pollImages, startImageOrder } from "@/server/images";
import { retentionJob } from "@/server/retention";
import { getSetting } from "@/server/settings";
import { audit, managers, notify, SYSTEM } from "@/server/util";
import { seed } from "@/server/seed";
import { guardBudgets, syncStats } from "@/server/ads/campaign";

const tz = "Europe/Amsterdam";
const JOBS: Record<string, { repeat: { every: number } | { pattern: string; tz: string }; run: () => Promise<unknown> }> = {
  heartbeat: { repeat: { every: 60e3 }, run: () => redis().set("worker:heartbeat", new Date().toISOString(), "EX", 600) },
  herinneringen: { repeat: { every: 60e3 }, run: () => reminderJob() }, mail: { repeat: { every: 120e3 }, run: () => syncAllMail() }, telaat: { repeat: { every: 300e3 }, run: () => lateJob() }, agenda: { repeat: { every: 600e3 }, run: () => syncCalendars() },
  opvolging: { repeat: { pattern: "7 8-18 * * 1-5", tz }, run: () => processFollowUps() }, uren: { repeat: { pattern: "22 * * * *", tz }, run: () => syncUren() }, jortt: { repeat: { pattern: "41 6-22/2 * * *", tz }, run: () => syncJortt() },
  advertenties: { repeat: { pattern: "12 * * * *", tz }, run: async () => { const a = await getSetting("ads"); if (a.autoSync) await syncStats(); await guardBudgets(); } },
  advies: { repeat: { pattern: "40 6 * * *", tz }, run: async () => { await adviceJob(); } },
  berichten: { repeat: { every: 60e3 }, run: () => socialJob() }, reacties: { repeat: { every: 900e3 }, run: () => syncComments() }, socialcijfers: { repeat: { pattern: "52 7,13,19 * * *", tz }, run: () => insightJob() }, socialconcepten: { repeat: { pattern: "10 7 * * 1", tz }, run: () => draftJob() },
  videobestellingen: { repeat: { every: 15e3 }, run: async () => { await pollTakes(); await pollImages(); } },
  dagelijks: { repeat: { pattern: "15 6 * * *", tz }, run: async () => { await expireQuotes(); await cleanLinks(); await contractJobs(); await overdueJob(); await freezeOld(); await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }); await db.mediaUpload.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 864e5) } } }); await db.passwordReset.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 864e5) } } }); await db.syncLog.deleteMany({ where: { at: { lt: new Date(Date.now() - 90 * 864e5) } } }); } },
  nacht: { repeat: { pattern: "30 2 * * *", tz }, run: async () => { const b = await getSetting("backup"); if (b.enabled) { try { const r = await createBackup(); await pruneBackups(b.keepDays); await audit(SYSTEM, "BACKUP", "settings", null, `Back-up gemaakt: ${r.name}`); } catch (e) { await notify(await managers(), { title: "De nachtelijke back-up is mislukt", body: (e as Error).message, link: "/instellingen?tab=backup" }); throw e; } } await retentionJob(); } },
};
await seed(); const q = queue(); for (const s of await q.getJobSchedulers()) if (s.key && !(s.key in JOBS)) await q.removeJobScheduler(s.key); for (const [name, j] of Object.entries(JOBS)) await q.upsertJobScheduler(name, j.repeat, { name, opts: { removeOnComplete: 20, removeOnFail: 100 } });
await redis().set("worker:heartbeat", new Date().toISOString(), "EX", 600);
// Facturen van vóór de ontwerpen eenmalig vastleggen zoals ze nu zijn.
void freezeOld().then((n) => { if (n) console.log(`${n} eerdere facturen vastgelegd`); }).catch((e) => console.error("Eerdere facturen vastleggen mislukt", e));
const w = new Worker("cleancrm", async (job) => { if (job.name === "event") return void (await runAutomations(job.data.event, job.data.payload, job.data.dedupe)); if (job.name === "videobestelling") return void (await startTake(job.data.id)); if (job.name === "fotobestelling") return void (await startImageOrder(job.data.id)); const j = JOBS[job.name]; if (j) await withLock(`job:${job.name}`, 1800, j.run as () => Promise<unknown>); }, { connection: newRedis() as any, concurrency: 5 });
/** Video's maken vraagt veel rekenkracht. Daarom één tegelijk, in een eigen wachtrij. */
const vw = new Worker("cleancrm-video", async (job) => renderJob(job.data.id, job.data.by), { connection: newRedis() as any, concurrency: 1, lockDuration: 120e3 }); vw.on("failed", (job, e) => console.error(`[video ${job?.data?.id}]`, e.message)); vw.on("error", (e) => console.error("videoserver:", e.message));
w.on("failed", (job, e) => console.error(`[${job?.name}]`, e.message)); w.on("error", (e) => console.error("worker:", e.message)); console.log("CLEAN CRM PRO achtergrondserver gestart");
const stop = async () => { await Promise.all([w.close(), vw.close()]); await db.$disconnect(); process.exit(0); }; process.on("SIGTERM", stop); process.on("SIGINT", stop);
