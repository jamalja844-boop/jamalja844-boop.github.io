import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, fmtUsd } from "../lib/api";
import { STEP_CAPS, STEP_LABEL, type AIModel } from "../lib/types";

const HINT: Record<string, string> = {
  script: "Zonder tekstmodel wordt je eigen script in scènes verdeeld.",
  image: "Zonder beeldmodel: titelkaarten met FFmpeg (geen AI).",
  video: "Zonder videomodel worden beelden met Ken Burns-beweging geanimeerd (geen AI).",
  tts: "Zonder keuze: een geïnstalleerde Piper-stem in de taal van de video, anders eSpeak (robotstem).",
  music: "Optioneel. Je kunt ook eigen muziek uploaden.",
  transcribe: "Optioneel: Whisper voor exacte ondertiteltiming.",
  upscale: "Alleen bij 4K. Zonder model: lanczos-schaling (geen AI).",
};

export function costLabel(m: AIModel) {
  if (!m.cost_per_unit) return "gratis";
  const unit: Record<string, string> = { second: "per seconde", minute: "per minuut", image: "per beeld", "1k_chars": "per 1000 tekens", call: "per aanroep" };
  return `${fmtUsd(m.cost_per_unit)} ${unit[m.cost_unit] ?? m.cost_unit}`;
}

export default function PipelinePicker({ value, onChange, resolution }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void; resolution: string }) {
  const models = useQuery({ queryKey: ["models"], queryFn: () => api<AIModel[]>("/api/models") });
  const steps = Object.keys(STEP_CAPS).filter((s) => s !== "upscale" || resolution === "4k");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {steps.map((step) => {
        const options = (models.data ?? []).filter((m) => m.enabled && STEP_CAPS[step].includes(m.capability) && m.is_ai !== false && !["not_installed", "failed"].includes(m.install_state));
        return (
          <label key={step} className="block">
            <span className="label">{STEP_LABEL[step]}</span>
            <select className="input" value={value[step] ?? ""} onChange={(e) => onChange({ ...value, [step]: e.target.value })}>
              <option value="">Geen (lokale terugval)</option>
              {options.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.provider_name}, {costLabel(m)})</option>)}
            </select>
            <span className="mt-1 block text-xs text-muted">{HINT[step]}</span>
          </label>
        );
      })}
      {models.data && !models.data.some((m) => m.is_ai) && (
        <p className="text-sm text-muted sm:col-span-2">Er zijn nog geen AI-modellen gekoppeld. Voeg ze toe bij <Link to="/models" className="text-tally underline">AI-modellen</Link>.</p>
      )}
    </div>
  );
}
