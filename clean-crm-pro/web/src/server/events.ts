import { Queue } from "bullmq";
import { newRedis } from "./redis";
/** Domeingebeurtenissen: de automatiseringsmodule reageert hierop vanuit de achtergrondserver. */
export type DomainEvent = "lead.created" | "deal.stage" | "quote.sent" | "quote.viewed" | "quote.accepted" | "quote.rejected" | "contract.signed" | "contract.expiring" | "invoice.overdue" | "invoice.paid" | "complaint.created" | "clock.late" | "customer.created" | "email.received" | "task.overdue" | "portal.request";
const g = globalThis as unknown as { __q?: Queue };
export const queue = () => (g.__q ??= new Queue("cleancrm", { connection: newRedis() as any }));
export async function emit(event: DomainEvent, payload: Record<string, any>, dedupe?: string) {
  if (process.env.INLINE_EVENTS) { const { runAutomations } = await import("./modules/automations"); await runAutomations(event, payload, dedupe); return; }
  await queue().add("event", { event, payload, dedupe }, { removeOnComplete: 500, removeOnFail: 500, attempts: 3, backoff: { type: "exponential", delay: 5000 } });
}
