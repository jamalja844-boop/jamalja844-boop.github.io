import { mcp } from "@/server/claude/server";
/** Het adres voor Claude, ChatGPT en Codex: APP_URL/mcp. */
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 120;
export { mcp as GET, mcp as POST, mcp as DELETE };
