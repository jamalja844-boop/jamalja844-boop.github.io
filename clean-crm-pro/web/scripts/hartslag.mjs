// Controle voor Docker: heeft de achtergrondserver zich de laatste vijf minuten gemeld?
import Redis from "ioredis";
const r = new Redis(process.env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 4000 });
try { await r.connect(); const t = await r.get("worker:heartbeat"); process.exitCode = t && Date.now() - Date.parse(t) < 300e3 ? 0 : 1; } catch { process.exitCode = 1; } finally { r.disconnect(); }
