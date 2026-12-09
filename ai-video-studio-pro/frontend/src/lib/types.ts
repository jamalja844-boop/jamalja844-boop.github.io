export type Role = "admin" | "editor" | "viewer";
export interface User { id: string; email: string; full_name: string; role: Role; is_active: boolean; permissions: string[] }
export interface Scene {
  id: string; index: number; title: string; narration: string; visual_prompt: string; camera: string;
  duration_seconds: number; seed: number; status: string; error: string | null; locked: boolean; audio_seconds: number;
  image_url?: string; video_url?: string; audio_url?: string; clip_url?: string; source_image_url?: string;
  source_image?: string | null; source_video?: string | null;
}
export interface Job {
  id: string; project_id: string | null; kind: string; status: string; step: string; progress: number;
  attempts: number; max_attempts: number; error: string | null; cost_estimate: number; cost_actual: number;
  created_at: string; started_at: string | null; finished_at: string | null; payload: Record<string, unknown>;
  queue_position?: number | null; workers_online?: number; run_after?: string | null; typical_seconds?: number | null;
  recent_logs?: { ts: string; level: string; message: string }[];
}
export interface Project {
  id: string; title: string; topic: string; script: string; language: string; style: string; duration_seconds: number;
  resolution: string; aspect_ratio: string; fps: number; status: string; pipeline: Record<string, string>;
  options: Record<string, unknown>; character: { name?: string; description?: string; reference_image?: string; seed?: number };
  budget_limit: number; cost_estimate: number; cost_actual: number; output_file: string | null; output_url?: string;
  character_image_url?: string; created_at: string; updated_at: string; scenes?: Scene[]; last_job?: Job | null;
}
export interface AIModel {
  id: string; provider_id: string; provider_name: string; provider_kind: string; name: string; capability: string;
  model_ref: string; version: string; params: Record<string, unknown>; min_vram_gb: number; cost_per_unit: number;
  cost_unit: string; max_clip_seconds: number; enabled: boolean; install_state: string; is_ai: boolean | null;
}
export interface Provider {
  id: string; name: string; kind: string; base_url: string; secret_id: string | null; gpu_target_id: string | null;
  config: Record<string, unknown>; enabled: boolean; is_paid: boolean; last_check: { ok?: boolean; detail?: string };
  is_ai: boolean | null; model_count: number;
}
export interface Estimate { total: number; lines: { step: string; model: string; api_cost: number; gpu_cost: number; total: number }[]; scenes: number; seconds: number }

export const CAPABILITY_LABEL: Record<string, string> = {
  text: "Script (tekst)", text_to_image: "Tekst naar beeld", text_to_video: "Tekst naar video",
  image_to_video: "Beeld naar video", video_to_video: "Video naar video", tts: "AI-stem", music: "AI-muziek",
  transcribe: "Ondertiteling (spraakherkenning)", upscale: "Upscaling",
};
export const STEP_CAPS: Record<string, string[]> = {
  script: ["text"], image: ["text_to_image"], video: ["text_to_video", "image_to_video", "video_to_video"],
  tts: ["tts"], music: ["music"], transcribe: ["transcribe"], upscale: ["upscale"],
};
export const STEP_LABEL: Record<string, string> = {
  script: "Script en storyboard", image: "Beelden", video: "Videoclips", tts: "Stem", music: "Muziek",
  transcribe: "Ondertiteling", upscale: "4K-upscaling",
};
export const STATUS_LABEL: Record<string, string> = {
  draft: "Concept", storyboard: "Storyboard klaar", producing: "Wordt gemaakt", done: "Klaar", failed: "Mislukt",
  queued: "In wachtrij", running: "Bezig", succeeded: "Gelukt", cancelled: "Geannuleerd",
  awaiting_approval: "Wacht op budget", pending: "Nog maken", extern: "Extern", not_installed: "Niet geïnstalleerd", online: "Online", offline: "Offline", unknown: "Onbekend",
};
export const LANGUAGES: Record<string, string> = {
  nl: "Nederlands", en: "Engels", de: "Duits", fr: "Frans", es: "Spaans", ar: "Arabisch", tr: "Turks", it: "Italiaans", pt: "Portugees", pl: "Pools",
};
