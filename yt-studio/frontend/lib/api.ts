// Kleine, typeveilige API-client. Alle verzoeken gaan same-origin naar /api (Next.js proxy -> FastAPI).

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    cache: "no-store",
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/")) {
    window.location.href = "/login";
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const d = await res.json();
      msg = typeof d.detail === "string" ? d.detail : Array.isArray(d.detail) ? d.detail.map((x: { msg: string }) => x.msg).join(", ") : msg;
    } catch { /* geen JSON */ }
    throw new ApiError(res.status, msg);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export type User = { id: number; email: string; full_name: string; role: "admin" | "editor" | "viewer"; language: string; is_active: boolean };
export type Channel = { id: number; name: string; youtube_channel_id: string | null; language: string; niche: string; description: string; target_audience: string; connected: boolean; connected_at: string | null; project_count: number };
export type Project = {
  id: number; channel_id: number; channel_name: string; title: string; topic: string; language: string; video_format: "short" | "long";
  target_duration_sec: number; manual_script: string | null; model_selection: Record<string, string>; agents_enabled: string[];
  budget_usd: number; approved_budget_usd: number; spent_usd: number; status: string; youtube_video_id: string | null; created_at: string;
  last_run: { id: number; status: string; progress: number; current_agent: string | null } | null;
};
export type Step = { id: number; agent: string; name: string; order: number; status: string; attempts: number; output: Record<string, any> | null; error: string | null; provider: string | null; model: string | null; cost_usd: number; started_at: string | null; finished_at: string | null };
export type RunEvent = { id: number; level: string; agent: string | null; message: string; data: Record<string, unknown>; created_at: string };
export type Run = { id: number; project_id: number; status: string; progress: number; current_agent: string | null; error: string | null; created_at: string; steps: Step[]; events: RunEvent[]; approvals: { id: number; kind: string; status: string; amount_usd: number }[] };
export type Approval = { id: number; project_id: number; project_title: string | null; run_id: number | null; kind: "cost" | "publish"; status: string; amount_usd: number; payload: Record<string, any>; note: string | null; requested_at: string };
export type ModelInfo = { id: string; label: string; kind: string; input_per_mtok: number; output_per_mtok: number; unit_price: number; unit: string; default: boolean };
export type ProviderInfo = { name: string; label: string; kinds: string[]; paid: boolean; configured: boolean; docs_url: string; models: ModelInfo[]; credentials: Record<string, string | null>; oauth_configured?: boolean };
export type AgentInfo = { key: string; name: string; description: string; capability: string; has_skill: boolean; order: number; required: boolean };
export type Artifact = { id: number; kind: string; mime: string; meta: Record<string, any>; step_id: number | null; created_at: string; url: string };
