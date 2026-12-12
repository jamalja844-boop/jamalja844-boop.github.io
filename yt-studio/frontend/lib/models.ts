import type { ProviderInfo } from "@/lib/api";

export function modelOptions(providers: ProviderInfo[], kind: string) {
  const opts: { value: string; label: string; disabled: boolean }[] = [];
  for (const p of providers) {
    if (!p.kinds.includes(kind)) continue;
    for (const m of p.models.filter((m) => m.kind === kind)) {
      const price = !p.paid ? "gratis" : kind === "llm" ? `$${m.input_per_mtok}/$${m.output_per_mtok} per M tokens` : `$${m.unit_price} / ${m.unit}`;
      opts.push({ value: `${p.name}:${m.id}`, label: `${p.label} — ${m.label} (${price})${p.configured ? "" : " · niet geconfigureerd"}`, disabled: !p.configured });
    }
  }
  return opts;
}
