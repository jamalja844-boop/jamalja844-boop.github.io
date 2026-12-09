import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, fmtDuration } from "../lib/api";
import { LANGUAGES, type Job, type Project } from "../lib/types";
import { ErrorNote, Field, PageHeader, Section } from "../components/ui";
import PipelinePicker from "../components/PipelinePicker";

const STYLES = ["cinematisch", "documentaire", "anime", "3D-animatie", "aquarel", "fotorealistisch", "retro jaren 80", "minimalistisch"];
const PRESETS = [15, 30, 60, 180, 300, 600, 900];

export default function NewProject() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [f, setF] = useState({
    title: "", topic: "", script: "", language: "nl", style: "cinematisch", duration_seconds: 30, resolution: "1080p",
    aspect_ratio: "16:9", subtitles: "burn", music: true, charName: "", charDesc: "",
  });
  const [pipeline, setPipeline] = useState<Record<string, string>>({});
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });

  const create = useMutation({
    mutationFn: async (start: "plan" | "produce" | null) => {
      const p = await api<Project>("/api/projects", { body: {
        title: f.title || `Nieuw project: ${f.topic.slice(0, 50)}`, topic: f.topic, script: f.script, language: f.language,
        style: f.style, duration_seconds: f.duration_seconds, resolution: f.resolution, aspect_ratio: f.aspect_ratio,
        pipeline: Object.keys(pipeline).length ? Object.fromEntries(Object.entries(pipeline).filter(([, v]) => v)) : undefined,
        options: { subtitles: f.subtitles, music: f.music },
        character: f.charDesc ? { name: f.charName, description: f.charDesc } : {},
      } });
      if (start) await api<Job>(`/api/projects/${p.id}/jobs`, { body: { kind: start } });
      return p;
    },
    onSuccess: (p) => { qc.invalidateQueries({ queryKey: ["projects"] }); nav(`/projects/${p.id}`); },
  });

  const valid = f.topic.trim().length > 2 || f.script.trim().length > 10;
  return (
    <>
      <PageHeader title="Nieuwe video" intro="Beschrijf de video. De studio schrijft het script, maakt het storyboard, beelden, stem, muziek en ondertiteling, en monteert alles tot één MP4." />
      <Section title="Onderwerp">
        <div className="grid gap-4">
          <Field label="Waar gaat de video over?"><textarea className="input" rows={3} value={f.topic} onChange={(e) => set("topic", e.target.value)} placeholder="Bijvoorbeeld: hoe bijen honing maken, uitgelegd voor kinderen" /></Field>
          <Field label="Eigen script (optioneel)" hint="Laat leeg om het script door AI te laten schrijven. Lege regels scheiden scènes.">
            <textarea className="input" rows={4} value={f.script} onChange={(e) => set("script", e.target.value)} />
          </Field>
          <Field label="Titel (optioneel)"><input className="input" value={f.title} onChange={(e) => set("title", e.target.value)} /></Field>
        </div>
      </Section>
      <Section title="Vorm">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Lengte: ${fmtDuration(f.duration_seconds)}`} hint="Van 5 seconden tot 15 minuten.">
            <input type="range" min={5} max={900} step={5} className="w-full accent-[var(--color-tally)]" value={f.duration_seconds} onChange={(e) => set("duration_seconds", +e.target.value)} />
            <div className="mt-1 flex flex-wrap gap-1">{PRESETS.map((s) => <button type="button" key={s} className={`btn px-2 py-0.5 text-xs ${f.duration_seconds === s ? "btn-primary" : ""}`} onClick={() => set("duration_seconds", s)}>{fmtDuration(s)}</button>)}</div>
          </Field>
          <Field label="Taal"><select className="input" value={f.language} onChange={(e) => set("language", e.target.value)}>{Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Stijl"><input className="input" list="styles" value={f.style} onChange={(e) => set("style", e.target.value)} /><datalist id="styles">{STYLES.map((s) => <option key={s} value={s} />)}</datalist></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Resolutie"><select className="input" value={f.resolution} onChange={(e) => set("resolution", e.target.value)}><option value="720p">720p</option><option value="1080p">1080p</option><option value="4k">4K</option></select></Field>
            <Field label="Beeldverhouding"><select className="input" value={f.aspect_ratio} onChange={(e) => set("aspect_ratio", e.target.value)}><option value="16:9">16:9 liggend</option><option value="9:16">9:16 staand</option><option value="1:1">1:1 vierkant</option></select></Field>
          </div>
          <Field label="Ondertiteling"><select className="input" value={f.subtitles} onChange={(e) => set("subtitles", e.target.value)}><option value="burn">In beeld gebrand</option><option value="soft">Als aparte ondertitelspoor</option><option value="none">Geen</option></select></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.music} onChange={(e) => set("music", e.target.checked)} /> Achtergrondmuziek toevoegen</label>
        </div>
      </Section>
      <Section title="Hoofdpersonage (optioneel)">
        <p className="mb-3 text-sm text-muted">Voor een consistent personage in alle scènes: dezelfde beschrijving en seed worden in elk beeld gebruikt. Na het aanmaken kun je ook een referentiebeeld uploaden.</p>
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <Field label="Naam"><input className="input" value={f.charName} onChange={(e) => set("charName", e.target.value)} /></Field>
          <Field label="Uiterlijk"><input className="input" value={f.charDesc} onChange={(e) => set("charDesc", e.target.value)} placeholder="een vrouw van 30 met kort rood haar, groene regenjas" /></Field>
        </div>
      </Section>
      <Section title="AI-modellen per stap">
        <PipelinePicker value={pipeline} onChange={setPipeline} resolution={f.resolution} />
      </Section>
      <ErrorNote error={create.error} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={!valid || create.isPending} onClick={() => create.mutate("produce")}>Video volledig maken</button>
        <button className="btn" disabled={!valid || create.isPending} onClick={() => create.mutate("plan")}>Eerst storyboard maken</button>
        <button className="btn btn-ghost" disabled={!valid || create.isPending} onClick={() => create.mutate(null)}>Alleen opslaan</button>
      </div>
    </>
  );
}
