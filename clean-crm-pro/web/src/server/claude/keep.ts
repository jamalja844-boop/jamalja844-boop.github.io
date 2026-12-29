import type { Draft } from "../modules/ai";
import { db } from "../db";
import { publish } from "../redis";

// Voorstellen en concepten van een AI-app bewaren voor het scherm "Wacht op goedkeuring".
export type Keep = { userId: string; linkId?: string | null; tool: string; kind: "VOORSTEL" | "CONCEPT"; title: string; data: object };
/** Hetzelfde voorstel komt er niet twee keer in. Is een concept aangepast, dan wordt de bestaande regel bijgewerkt. */
export async function keep(k: Keep): Promise<{ id: string; again: boolean }> {
  const json = JSON.parse(JSON.stringify(k.data)), title = k.title.slice(0, 300), base = { userId: k.userId, status: "OPEN" }; const same = await db.mcpProposal.findFirst({ where: { ...base, tool: k.tool, title, data: { equals: json } } }); if (same) return { id: same.id, again: true };
  const draft = (json.draft as Draft | undefined)?.id; if (k.kind === "CONCEPT" && draft) { const old = await db.mcpProposal.findFirst({ where: { ...base, kind: "CONCEPT", data: { path: ["draft", "id"], equals: draft } } }); if (old) { await db.mcpProposal.update({ where: { id: old.id }, data: { title, data: json, tool: k.tool, linkId: k.linkId } }); return { id: old.id, again: false }; } }
  return { id: (await db.mcpProposal.create({ data: { userId: k.userId, linkId: k.linkId, tool: k.tool, kind: k.kind, title, data: json } })).id, again: false };
}
/** Het concept is in het CRM goedgekeurd, geweigerd of afgehandeld. Dan hoeft het niet meer op de lijst te staan. */
export async function closeDrafts(id: string, status: "UITGEVOERD" | "AFGEWEZEN" | "GEZIEN") { const r = await db.mcpProposal.updateMany({ where: { kind: "CONCEPT", status: { in: ["OPEN", "GEZIEN"] }, data: { path: ["draft", "id"], equals: id } }, data: { status, decidedAt: new Date() } }); if (r.count) await publish(["claude"]); }
