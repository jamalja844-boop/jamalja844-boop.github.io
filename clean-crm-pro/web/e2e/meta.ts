import { createServer } from "node:http";
import { MockMeta } from "../tests/mock-meta";
import { MockMetricool } from "../tests/mock-metricool";
/** Alleen voor browsertests: nagebootste Meta-server op 4700 en een bedieningspoort op 4701 (cijfers zetten, objecten bekijken). En een nagebootste Metricool-server op 4702. Start de CRM-server met META_GRAPH_URL en META_UPLOAD_URL=http://127.0.0.1:4700, METRICOOL_URL=http://127.0.0.1:4702/api en SOCIAL_LOCAL_MEDIA=1. */
const m = new MockMeta(); m.n = Math.floor(Date.now() / 1000); void m.start(4700).then(() => console.log("Nagebootste Meta-server klaar", m.url));
createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { if (q.method === "POST") m.insights = JSON.parse(b); r.setHeader("content-type", "application/json"); r.end(JSON.stringify([...m.objects.values()].map((o) => ({ id: o.id, kind: o.kind, status: o.status, daily: o.daily_budget, lifetime: o.lifetime_budget, campaign: o.campaign_id, adset: o.adset_id })))); }); }).listen(4701, "127.0.0.1");
void new MockMetricool().start(4702).then((x) => console.log("Nagebootste Metricool-server klaar", x.url));
