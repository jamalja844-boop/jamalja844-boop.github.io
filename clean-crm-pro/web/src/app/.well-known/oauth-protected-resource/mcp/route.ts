import { oauthInfo } from "@/server/claude/http";
import { protectedResource } from "@/server/claude/oauth";
export const runtime = "nodejs"; export const dynamic = "force-dynamic";
export const GET = oauthInfo(protectedResource);
