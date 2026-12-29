import { oauthPost } from "@/server/claude/http";
import { token } from "@/server/claude/oauth";
export const runtime = "nodejs"; export const dynamic = "force-dynamic";
export const POST = oauthPost(token);
