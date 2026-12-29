import { createHash, randomBytes } from "node:crypto";
import { expect } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { db, user } from "./helpers";
import { mcp } from "@/server/claude/server";
import { POST as tokenRoute } from "@/app/oauth/token/route";
import { POST as registerRoute } from "@/app/oauth/register/route";
import { sha256 } from "@/server/crypto";

// Een koppeling zoals Claude en ChatGPT die maken: aanmelden, toestemming, token en daarna de functies.
export const BASE = "http://localhost:3100", MCP = `${BASE}/mcp`, CLAUDE = "https://claude.ai/api/mcp/auth_callback", GPT = "https://chatgpt.com/connector_platform_oauth_redirect", GPT_CIMD = "https://chatgpt.com/oauth/public-client.json", LOCAL = "http://localhost:41234/callback", CIMD = "https://claude.ai/oauth/claude-code-client-metadata";
export type U = Awaited<ReturnType<typeof user>>; export const ok = (r: { status: number; body: any }) => { expect(r.status, JSON.stringify(r.body)?.slice(0, 500)).toBe(200); return r.body; };
export const ip = () => `10.9.${randomBytes(1)[0]}.${randomBytes(1)[0]}`;
export const form = (f: (r: Request) => Promise<Response>, path: string, b: Record<string, string>) => f(new Request(BASE + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-real-ip": ip() }, body: new URLSearchParams(b) })).then(async (r) => ({ status: r.status, headers: r.headers, body: await r.json().catch(() => null) }));
export const register = async (uris = [LOCAL, CLAUDE], more: object = {}) => { const r = await registerRoute(new Request(`${BASE}/oauth/register`, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ip() }, body: JSON.stringify({ client_name: "Claude", redirect_uris: uris, token_endpoint_auth_method: "none", ...more }) })); return { status: r.status, body: await r.json() }; };
export const pkce = () => { const v = randomBytes(32).toString("base64url"); return { v, c: createHash("sha256").update(v).digest("base64url") }; };
export const ask = (o: Record<string, string>) => new URLSearchParams({ response_type: "code", code_challenge_method: "S256", scope: "crm offline_access", state: "abc 123", resource: MCP, ...o }).toString();
export async function link(u: U, o: { geld?: boolean; redirect?: string } = {}) {
  const redirect = o.redirect ?? CLAUDE, client = (await register([LOCAL, redirect])).body.client_id as string, p = pkce(), q = ask({ client_id: client, redirect_uri: redirect, code_challenge: p.c }); const g = ok(await u.post("/claude/authorize", { verzoek: q, akkoord: true, geld: o.geld ?? false })), url = new URL(g.url); expect(url.searchParams.get("state")).toBe("abc 123"); expect(url.searchParams.get("iss")).toBe(BASE); const code = url.searchParams.get("code")!; const t = await form(tokenRoute, "/oauth/token", { grant_type: "authorization_code", code, client_id: client, redirect_uri: redirect, code_verifier: p.v, resource: MCP }); expect(t.status, JSON.stringify(t.body)).toBe(200);
  return { client, code, verifier: p.v, redirect, access: t.body.access_token as string, refresh: t.body.refresh_token as string, body: t.body, id: (await db.mcpToken.findFirstOrThrow({ where: { tokenHash: sha256(t.body.access_token) } })).linkId };
}
export const raw = (token: string | null, body: unknown = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, headers: Record<string, string> = {}) => mcp(new Request(MCP, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-real-ip": ip(), ...(token && { authorization: `Bearer ${token}` }), ...headers }, body: JSON.stringify(body) }));
export async function claude(token: string) { const c = new Client({ name: "test", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(MCP), { fetch: ((u: any, i: any) => mcp(new Request(u, i))) as any, requestInit: { headers: { authorization: `Bearer ${token}` } } })); return { list: async () => (await c.listTools()).tools, use: async (name: string, args: object = {}) => { const r: any = await c.callTool({ name, arguments: args as any }); const t = r.content[0].text as string; return { error: !!r.isError, text: t, data: t.startsWith("{") ? JSON.parse(t) : null, images: r.content.filter((x: any) => x.type === "image") as { data: string; mimeType: string }[] }; }, info: c }; }
