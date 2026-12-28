import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { bad } from "../http";
import { getSecret, getSetting } from "../settings";

// Eén laag voor alle AI-leveranciers. Alleen officiële API-sleutels en lokale modellen; geen omwegen via consumentenaccounts.
export type Provider = "geen" | "anthropic" | "openai" | "ollama" | "lokaal";
export const DEFAULT_MODEL = "claude-opus-5-6";
export type Tool = { name: string; description: string; schema: z.ZodType };
export type Turn = { role: "user" | "assistant"; content: string };
export type RunTool = (name: string, input: unknown) => Promise<{ content: string; error?: boolean }>;
export async function aiConfig() {
  const s = await getSetting("ai"); const provider = (s.provider || "geen") as Provider; const key = await getSecret("ai");
  const model = s.model || (provider === "anthropic" ? DEFAULT_MODEL : ""); const base = (s.baseUrl || (provider === "ollama" ? "http://127.0.0.1:11434" : provider === "openai" ? "https://api.openai.com/v1" : "")).replace(/\/$/, "");
  const missing = provider === "geen" ? "Er is nog geen AI-leverancier gekozen" : (provider === "anthropic" || provider === "openai") && !key ? "De API-sleutel ontbreekt nog" : !model ? "Kies nog een model" : provider === "lokaal" && !base ? "Vul het adres van uw lokale AI-server in" : null;
  return { provider, model, base, key, ready: !missing, missing };
}
type Cfg = Awaited<ReturnType<typeof aiConfig>>;
const jsonSchema = (s: z.ZodType) => { const { $schema: _s, ...j } = z.toJSONSchema(s, { io: "input" }) as any; return j; };
const client = (c: Cfg) => new Anthropic({ apiKey: c.key!, ...(c.base && { baseURL: c.base }), timeout: 120_000, maxRetries: 2 });
/** Vertaalt fouten van leveranciers naar een duidelijke melding. */
export function aiError(e: unknown): Error {
  if (e instanceof Anthropic.AuthenticationError) return bad("De API-sleutel van Claude wordt niet geaccepteerd. Controleer de sleutel bij Instellingen, CLEAN AI.");
  if (e instanceof Anthropic.PermissionDeniedError) return bad("Dit account heeft geen toegang tot het gekozen model");
  if (e instanceof Anthropic.NotFoundError) return bad("Het gekozen model bestaat niet of is niet beschikbaar voor dit account");
  if (e instanceof Anthropic.RateLimitError) return bad("De limiet van uw AI-account is bereikt. Probeer het over een minuut opnieuw.");
  if (e instanceof Anthropic.APIConnectionError) return bad("De AI-dienst is niet bereikbaar. Probeer het opnieuw.");
  if (e instanceof Anthropic.APIError) return bad(/credit|billing/i.test(e.message) ? "Het tegoed van uw AI-account is op. Vul het aan bij de leverancier." : `De AI-dienst gaf een fout (${e.status ?? "onbekend"})`);
  if ((e as Error)?.name === "TimeoutError") return bad("De AI-dienst reageerde niet op tijd"); return e as Error;
}
/** Weigert het gekozen model een vraag, dan probeert de leverancier zelf een vervangend model. */
const fb = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
const stopText: Record<string, string> = { refusal: "De AI-dienst wil deze vraag niet beantwoorden. Formuleer de vraag anders.", max_tokens: "Het antwoord werd te lang en is afgebroken. Stel een kleinere vraag.", model_context_window_exceeded: "Dit gesprek is te lang geworden. Begin een nieuw gesprek." };

async function post(url: string, body: unknown, key?: string | null) { let r: Response; try { r = await fetch(url, { method: "POST", signal: AbortSignal.timeout(180_000), headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }) }, body: JSON.stringify(body) }); } catch (e) { throw bad((e as Error).name === "TimeoutError" ? "De AI-server reageerde niet op tijd" : "De AI-server is niet bereikbaar. Controleer het adres en of de server draait."); } const j = (await r.json().catch(() => ({}))) as any; if (!r.ok) throw bad(r.status === 401 ? "De API-sleutel wordt niet geaccepteerd" : r.status === 429 ? "De limiet of het tegoed van uw AI-account is bereikt" : `De AI-server gaf een fout (${r.status}): ${String(j.error?.message ?? j.error ?? "").slice(0, 200)}`); return j; }

/** Gesprek met gereedschap: het model vraagt gegevens op, wij voeren de opdracht uit met de rechten van de gebruiker. */
export async function converse(c: Cfg, system: string, history: Turn[], tools: Tool[], run: RunTool, maxSteps = 8): Promise<string> {
  try {
    if (c.provider === "anthropic") {
      const cl = client(c); const messages: Anthropic.Beta.BetaMessageParam[] = history.map((h) => ({ role: h.role, content: h.content }));
      for (let i = 0; i < maxSteps; i++) {
        const m = await cl.beta.messages.create({ model: c.model, max_tokens: 16000, system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], output_config: { effort: "medium" }, tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: jsonSchema(t.schema) })), messages, ...fb });
        const text = m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim(); if (m.stop_reason && stopText[m.stop_reason]) return text || stopText[m.stop_reason];
        messages.push({ role: "assistant", content: m.content as Anthropic.Beta.BetaContentBlockParam[] }); if (m.stop_reason === "pause_turn") continue; if (m.stop_reason !== "tool_use") return text;
        const results: Anthropic.Beta.BetaToolResultBlockParam[] = []; for (const b of m.content) if (b.type === "tool_use") { const r = await run(b.name, b.input); results.push({ type: "tool_result", tool_use_id: b.id, content: r.content, is_error: r.error }); } messages.push({ role: "user", content: results });
      }
      return "Deze vraag kostte te veel stappen. Stel hem in kleinere delen.";
    }
    const fn = tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: jsonSchema(t.schema) } })); const messages: any[] = [{ role: "system", content: system }, ...history];
    for (let i = 0; i < maxSteps; i++) {
      const ol = c.provider === "ollama"; const j = await post(ol ? `${c.base}/api/chat` : `${c.base}/chat/completions`, { model: c.model, messages, tools: fn, ...(ol && { stream: false }) }, c.key); const m = ol ? j.message : j.choices?.[0]?.message; if (!m) throw bad("De AI-server gaf een leeg antwoord"); messages.push(m); if (!m.tool_calls?.length) return String(m.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      for (const t of m.tool_calls) { let input: unknown = t.function.arguments; if (typeof input === "string") try { input = JSON.parse(input || "{}"); } catch { input = null; } const r = await run(t.function.name, input); messages.push({ role: "tool", content: r.content, ...(ol ? { tool_name: t.function.name } : { tool_call_id: t.id }) }); }
    }
    return "Deze vraag kostte te veel stappen. Stel hem in kleinere delen.";
  } catch (e) { throw aiError(e); }
}
/** Eén vraag met een antwoord in een vast formaat. */
export async function completeJson<T extends z.ZodType>(c: Cfg, system: string, user: string, schema: T): Promise<z.infer<T>> {
  try {
    let text = "";
    if (c.provider === "anthropic") { const m = await client(c).beta.messages.create({ model: c.model, max_tokens: 8000, system, output_config: { effort: "low", format: { type: "json_schema", schema: jsonSchema(schema) } }, messages: [{ role: "user", content: user }], ...fb }); if (m.stop_reason !== "end_turn") throw bad(stopText[m.stop_reason ?? ""] ?? "De AI-dienst gaf geen bruikbaar antwoord. Probeer het opnieuw."); text = m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""); }
    else { const ol = c.provider === "ollama"; const messages = [{ role: "system", content: system + "\nAntwoord uitsluitend met JSON volgens dit schema: " + JSON.stringify(jsonSchema(schema)) }, { role: "user", content: user }]; const j = await post(ol ? `${c.base}/api/chat` : `${c.base}/chat/completions`, ol ? { model: c.model, messages, stream: false, format: jsonSchema(schema) } : { model: c.model, messages, response_format: c.provider === "openai" ? { type: "json_schema", json_schema: { name: "antwoord", schema: jsonSchema(schema) } } : { type: "json_object" } }, c.key); text = String((ol ? j.message?.content : j.choices?.[0]?.message?.content) ?? ""); }
    const raw = text.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^\s*```(?:json)?|```\s*$/g, "").trim(); let o: unknown; try { o = JSON.parse(raw); } catch { throw bad("De AI-dienst gaf geen bruikbaar antwoord. Probeer het opnieuw."); } const p = schema.safeParse(o); if (!p.success) throw bad("De AI-dienst gaf geen bruikbaar antwoord. Probeer het opnieuw."); return p.data;
  } catch (e) { throw aiError(e); }
}
export async function listModels(c: Cfg): Promise<string[]> {
  try { if (c.provider === "anthropic") { const o: string[] = []; for await (const m of client(c).models.list()) o.push(m.id); return o; } const u = c.provider === "ollama" ? `${c.base}/api/tags` : `${c.base}/models`; let r: Response; try { r = await fetch(u, { signal: AbortSignal.timeout(15000), headers: c.key ? { authorization: `Bearer ${c.key}` } : {} }); } catch { throw bad("De AI-server is niet bereikbaar. Controleer het adres en of de server draait."); } if (!r.ok) throw bad(r.status === 401 ? "De API-sleutel wordt niet geaccepteerd" : `De AI-server gaf een fout (${r.status})`); const j = (await r.json()) as any; return (j.models ?? j.data ?? []).map((m: any) => m.name ?? m.id).sort(); } catch (e) { throw aiError(e); }
}
