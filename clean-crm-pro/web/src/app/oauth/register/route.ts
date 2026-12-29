import { oauthPost } from "@/server/claude/http";
import { register } from "@/server/claude/oauth";
export const runtime = "nodejs"; export const dynamic = "force-dynamic";
export const POST = oauthPost(register);
