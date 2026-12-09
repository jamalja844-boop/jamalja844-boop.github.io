import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { api, fmtDuration, fmtUsd, mediaUrl } from "../lib/api";
import { LANGUAGES, type Estimate, type Job, type Project, type Scene } from "../lib/types";
import { ErrorNote, Field, Modal, PageHeader, Section, Status } from "../components/ui";
import PipelinePicker from "../components/PipelinePicker";
import JobProgress from "../components/JobProgress";

const ACTIVE = ["queued", "running"];

export default function ProjectDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sel, setSel] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const project = useQuery({
    queryKey: ["project", id], queryFn: () => api<Project>(`/api/projects/${id}`),
    refetchInterval: (q) => (q.state.data?.last_job && ACTIVE.includes(q.state.data.last_job.status) ? 2500 : false),
  });
  const estimate = useQuery({ queryKey: ["estimate", id], queryFn: () => api<Estimate>(`/api/projects/${id}/estimate`) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["project", id] }); qc.invalidateQueries({ queryKey: ["estimate", id] }); };
  const job = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<Job>(`/api/projects/${id}/jobs`, { body }),
    onSuccess: refresh,
  });
  const cancel = useMutation({ mutationFn: (jid: string) => api(`/api/jobs/${jid}/cancel`, { method: "POST" }), onSuccess: refresh });
  const resume = useMutation({ mutationFn: (jid: string) => api(`/api/jobs/${jid}/resume`, { method: "POST" }), onSuccess: refresh });
  const del = useMutation({ mutationFn: () => api(`/api/projects/${id}`, { method: "DELETE" }), onSuccess: () => nav("/projects") });
  const dup = useMutation({ mutationFn: () => api<Project>(`/api/projects/${id}/duplicate`, { method: "POST" }), onSuccess: (p) => nav(`/projects/${p.id}`) });

  const p = project.data;
  if (project.error) return <ErrorNote error={project.error} />;
  if (!p) return <p className="text-muted">Laden…</p>;
  const lj = p.last_job;
  const busy = !!lj && ACTIVE.includes(lj.status);
  const scenes = p.scenes ?? [];
  const scene = scenes.find((s) => s.id === sel) ?? null;
  const total = scenes.reduce((a, s) => a + s.duration_seconds, 0) || p.duration_seconds;

  return (
    <>
      <PageHeader title={p.title} intro={p.topic}
        actions={<>
          <button className="btn btn-primary" disabled={busy || job.isPending} onClick={() => job.mutate({ kind: "produce" })}>{p.status === "done" ? "Opnieuw produceren" : "Video maken"}</button>
          <button className="btn" disabled={busy} onClick={() => confirm("Het huidige storyboard wordt vervangen. Doorgaan?") && job.mutate({ kind: "plan" })}>Nieuw storyboard</button>
          <button className="btn" disabled={busy || !scenes.length || scenes.some((s) => !s.clip_url)} onClick={() => job.mutate({ kind: "export" })}>Opnieuw exporteren</button>
          <button className="btn btn-ghost" onClick={() => setSettingsOpen(true)}>Instellingen</button>
        </>} />
      <ErrorNote error={job.error} />

      {lj && (
        <div className="panel mb-6 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-2"><Status value={lj.status} /> <span className="text-muted">{lj.step || lj.kind}</span></span>
            <span className="flex gap-2">
              {busy && <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => cancel.mutate(lj.id)}>Annuleren</button>}
              {["failed", "cancelled"].includes(lj.status) && <button className="btn px-2 py-1 text-xs" onClick={() => resume.mutate(lj.id)}>Hervatten waar het stopte</button>}
            </span>
          </div>
          {busy && <JobProgress job={lj} />}
          {lj.error && <p className="mt-2 text-sm text-fail">{lj.error}</p>}
          {lj.status === "awaiting_approval" && <BudgetApproval project={p} estimate={estimate.data} onDone={refresh} />}
        </div>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="panel overflow-hidden">
          {p.output_url ? (
            <video key={p.output_url} src={mediaUrl(p.output_url)} controls playsInline className={`w-full bg-black ${p.aspect_ratio === "9:16" ? "mx-auto max-h-[70vh] w-auto" : ""}`} />
          ) : scene?.clip_url ? (
            <video key={scene.clip_url} src={mediaUrl(scene.clip_url)} controls playsInline className="w-full bg-black" />
          ) : (
            <div className="grid aspect-video place-items-center p-6 text-center text-muted">{scenes.length ? "Nog geen export. Maak de video om hem hier te bekijken." : "Nog geen storyboard."}</div>
          )}
          {p.output_url && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3 text-sm">
              <span className="text-muted">{p.resolution}, {p.aspect_ratio}, {fmtDuration(total)}</span>
              <a className="btn btn-primary px-3 py-1" href={mediaUrl(p.output_url)} download>MP4 downloaden</a>
            </div>
          )}
        </div>
        <div className="panel p-4 text-sm">
          <h2 className="mb-2 text-lg font-semibold">Kosten</h2>
          <dl className="grid grid-cols-2 gap-y-1">
            <dt className="text-muted">Geschat</dt><dd>{fmtUsd(estimate.data?.total ?? 0)}</dd>
            <dt className="text-muted">Werkelijk</dt><dd>{fmtUsd(p.cost_actual)}</dd>
            <dt className="text-muted">Goedgekeurd budget</dt><dd>{fmtUsd(p.budget_limit)}</dd>
          </dl>
          {!!estimate.data?.lines.length && (
            <ul className="mt-3 space-y-1 border-t border-line pt-2 text-xs text-muted">
              {estimate.data.lines.map((l) => <li key={l.step} className="flex justify-between gap-2"><span>{l.step}: {l.model}</span><span>{fmtUsd(l.total)}</span></li>)}
            </ul>
          )}
          {(estimate.data?.total ?? 0) > p.budget_limit && lj?.status !== "awaiting_approval" && <BudgetApproval project={p} estimate={estimate.data} onDone={refresh} />}
          <h2 className="mb-1 mt-4 text-lg font-semibold">Personage</h2>
          <CharacterBox project={p} onDone={refresh} />
        </div>
      </div>

      {scenes.length > 0 && (
        <Section title={`Tijdlijn, ${scenes.length} scènes`}>
          <div className="flex h-16 w-full overflow-x-auto rounded-md border border-line bg-ink" role="list" aria-label="Scènetijdlijn">
            {scenes.map((s) => (
              <button key={s.id} role="listitem" onClick={() => setSel(s.id === sel ? null : s.id)} title={`${s.index + 1}. ${s.title || s.narration.slice(0, 40)}`}
                style={{ flexGrow: s.duration_seconds, minWidth: 28 }}
                className={`relative border-r border-ink text-left text-xs ${s.id === sel ? "ring-2 ring-inset ring-tally" : ""} ${s.status === "done" ? "bg-done/25" : s.status === "running" ? "animate-pulse bg-tally/40" : s.status === "failed" ? "bg-fail/30" : "bg-raised"}`}>
                {s.image_url && <img src={mediaUrl(s.image_url)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />}
                <span className="relative px-1.5 font-medium">{s.index + 1}</span>
                <span className="absolute bottom-0.5 left-1.5 text-[10px] text-muted">{s.duration_seconds.toFixed(1)}s</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Breedte = duur. Groen is klaar, amber wordt gemaakt, rood is mislukt. Klik op een scène om hem te bewerken.</p>
          {scene && <SceneEditor key={scene.id} project={p} scene={scene} busy={busy} onJob={(b) => job.mutate(b)} onSaved={refresh} />}
        </Section>
      )}

      <div className="flex flex-wrap gap-2">
        <button className="btn btn-ghost" onClick={() => dup.mutate()}>Dupliceren</button>
        <button className="btn btn-danger" onClick={() => confirm("Project en alle bestanden verwijderen?") && del.mutate()}>Verwijderen</button>
      </div>
      {settingsOpen && <SettingsModal project={p} onClose={() => { setSettingsOpen(false); refresh(); }} />}
    </>
  );
}

function BudgetApproval({ project, estimate, onDone }: { project: Project; estimate?: Estimate; onDone: () => void }) {
  const [amount, setAmount] = useState(() => Math.ceil(((estimate?.total ?? 0) * 1.2) * 100) / 100);
  const m = useMutation({ mutationFn: () => api<{ approved: boolean; reason: string }>(`/api/projects/${project.id}/budget`, { body: { max_usd: amount } }), onSuccess: onDone });
  return (
    <div className="mt-3 rounded-md border border-tally/40 bg-tally/5 p-3">
      <p className="mb-2 text-sm">Deze productie gebruikt betaalde modellen (geschat {fmtUsd(estimate?.total ?? 0)}). Betaalde stappen starten pas na goedkeuring van een maximumbedrag.</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-muted" htmlFor="budget">Maximaal $</label>
        <input id="budget" type="number" min={0} step={0.5} className="input w-28" value={amount} onChange={(e) => setAmount(+e.target.value)} />
        <button className="btn btn-primary" onClick={() => m.mutate()} disabled={m.isPending}>Budget goedkeuren</button>
      </div>
      {m.data && !m.data.approved && <p className="mt-2 text-sm text-fail">{m.data.reason}</p>}
      <ErrorNote error={m.error} />
    </div>
  );
}

function CharacterBox({ project, onDone }: { project: Project; onDone: () => void }) {
  const up = useMutation({
    mutationFn: (file: File) => { const fd = new FormData(); fd.append("file", file); return api(`/api/projects/${project.id}/upload?kind=character`, { form: fd }); },
    onSuccess: onDone,
  });
  const c = project.character ?? {};
  return (
    <div className="flex gap-3">
      {project.character_image_url && <img src={mediaUrl(project.character_image_url)} alt="Referentiebeeld" className="size-16 rounded object-cover" />}
      <div className="min-w-0 flex-1">
        <p className="text-muted">{c.description ? <><span className="text-text">{c.name || "Personage"}</span>: {c.description}</> : "Geen vast personage."}</p>
        <label className="mt-1 inline-block cursor-pointer text-xs text-tally underline">Referentiebeeld uploaden
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && up.mutate(e.target.files[0])} />
        </label>
        <ErrorNote error={up.error} />
      </div>
    </div>
  );
}

function SceneEditor({ project, scene, busy, onJob, onSaved }: { project: Project; scene: Scene; busy: boolean; onJob: (b: Record<string, unknown>) => void; onSaved: () => void }) {
  const [s, setS] = useState({ title: scene.title, narration: scene.narration, visual_prompt: scene.visual_prompt, camera: scene.camera, duration_seconds: scene.duration_seconds, locked: scene.locked });
  const save = useMutation({ mutationFn: () => api(`/api/projects/${project.id}/scenes/${scene.id}`, { method: "PATCH", body: s }), onSuccess: onSaved });
  const upload = useMutation({
    mutationFn: ({ file, kind }: { file: File; kind: string }) => { const fd = new FormData(); fd.append("file", file); return api(`/api/projects/${project.id}/scenes/${scene.id}/upload?kind=${kind}`, { form: fd }); },
    onSuccess: onSaved,
  });
  const remove = useMutation({ mutationFn: () => api(`/api/projects/${project.id}/scenes/${scene.id}`, { method: "DELETE" }), onSuccess: onSaved });
  return (
    <div className="mt-4 grid gap-4 border-t border-line pt-4 lg:grid-cols-[2fr_1fr]">
      <div className="grid gap-3">
        <div className="flex items-center gap-2"><h3 className="text-lg font-semibold">Scène {scene.index + 1}</h3><Status value={scene.status} /></div>
        {scene.error && <p className="text-sm text-fail">{scene.error}</p>}
        <Field label="Gesproken tekst"><textarea className="input" rows={3} value={s.narration} onChange={(e) => setS({ ...s, narration: e.target.value })} /></Field>
        <Field label="Beeldbeschrijving (prompt)"><textarea className="input" rows={3} value={s.visual_prompt} onChange={(e) => setS({ ...s, visual_prompt: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Camera"><input className="input" value={s.camera} onChange={(e) => setS({ ...s, camera: e.target.value })} /></Field>
          <Field label="Duur (seconden)"><input type="number" min={1} max={60} step={0.5} className="input" value={s.duration_seconds} onChange={(e) => setS({ ...s, duration_seconds: +e.target.value })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.locked} onChange={(e) => setS({ ...s, locked: e.target.checked })} /> Vastzetten (niet opnieuw genereren bij volledige productie)</label>
        <ErrorNote error={save.error || upload.error} />
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => save.mutate()} disabled={save.isPending}>Wijzigingen opslaan</button>
          <button className="btn btn-primary" disabled={busy} onClick={async () => { await save.mutateAsync(); onJob({ kind: "scene", scene_id: scene.id, parts: ["voice", "visual", "clip"], reassemble: true }); }}>Opslaan en scène opnieuw maken</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => onJob({ kind: "scene", scene_id: scene.id, parts: ["voice"], reassemble: true })}>Alleen stem</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => onJob({ kind: "scene", scene_id: scene.id, parts: ["visual"], reassemble: true })}>Alleen beeld</button>
          <button className="btn btn-danger" onClick={() => confirm("Scène verwijderen?") && remove.mutate()}>Verwijderen</button>
        </div>
      </div>
      <div className="grid content-start gap-3 text-sm">
        {scene.clip_url ? <video src={mediaUrl(scene.clip_url)} controls playsInline className="w-full rounded bg-black" /> : scene.image_url && <img src={mediaUrl(scene.image_url)} alt="" className="w-full rounded" />}
        {scene.audio_url && <audio src={mediaUrl(scene.audio_url)} controls className="w-full" />}
        <p className="text-muted">Eigen materiaal gebruiken: een beeld wordt geanimeerd (beeld naar video), een video wordt gebruikt of gestileerd (video naar video).</p>
        <div className="flex flex-wrap gap-2">
          {(["image", "video"] as const).map((kind) => (
            <label key={kind} className="btn cursor-pointer">{kind === "image" ? "Beeld uploaden" : "Video uploaden"}
              <input type="file" accept={`${kind}/*`} className="sr-only" onChange={(e) => e.target.files?.[0] && upload.mutate({ file: e.target.files[0], kind })} />
            </label>
          ))}
        </div>
        {(scene.source_image || scene.source_video) && <p className="text-xs text-done">Eigen {scene.source_video ? "video" : "beeld"} gekoppeld.</p>}
      </div>
    </div>
  );
}

function SettingsModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const [f, setF] = useState({ title: project.title, topic: project.topic, script: project.script, language: project.language, style: project.style, duration_seconds: project.duration_seconds, resolution: project.resolution, aspect_ratio: project.aspect_ratio });
  const [pipeline, setPipeline] = useState<Record<string, string>>(project.pipeline ?? {});
  const [opts, setOpts] = useState<Record<string, unknown>>(project.options ?? {});
  const save = useMutation({ mutationFn: () => api(`/api/projects/${project.id}`, { method: "PATCH", body: { ...f, pipeline: Object.fromEntries(Object.entries(pipeline).filter(([, v]) => v)), options: opts } }), onSuccess: onClose });
  const music = useMutation({ mutationFn: (file: File) => { const fd = new FormData(); fd.append("file", file); return api<Project>(`/api/projects/${project.id}/upload?kind=music`, { form: fd }); },
    onSuccess: (p) => setOpts((o) => ({ ...o, music_file: p.options.music_file })) });
  return (
    <Modal title="Projectinstellingen" onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Titel"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Stijl"><input className="input" value={f.style} onChange={(e) => setF({ ...f, style: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Onderwerp"><textarea className="input" rows={2} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} /></Field></div>
        <Field label="Lengte (seconden, max 900)"><input type="number" min={5} max={900} className="input" value={f.duration_seconds} onChange={(e) => setF({ ...f, duration_seconds: +e.target.value })} /></Field>
        <Field label="Taal"><select className="input" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}>{Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Resolutie"><select className="input" value={f.resolution} onChange={(e) => setF({ ...f, resolution: e.target.value })}><option value="720p">720p</option><option value="1080p">1080p</option><option value="4k">4K</option></select></Field>
        <Field label="Ondertiteling"><select className="input" value={String(opts.subtitles ?? "burn")} onChange={(e) => setOpts({ ...opts, subtitles: e.target.value })}><option value="burn">In beeld</option><option value="soft">Apart spoor</option><option value="none">Geen</option></select></Field>
        <Field label="Muziekvolume"><input type="range" min={0} max={1} step={0.05} className="w-full" value={Number(opts.music_volume ?? 0.25)} onChange={(e) => setOpts({ ...opts, music_volume: +e.target.value })} /></Field>
        <Field label="Stem-ID (optioneel)" hint="Bijvoorbeeld een ElevenLabs voice_id of Piper-stembestand."><input className="input" value={String(opts.voice_id ?? "")} onChange={(e) => setOpts({ ...opts, voice_id: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={opts.music !== false} onChange={(e) => setOpts({ ...opts, music: e.target.checked })} /> Achtergrondmuziek</label>
        <label className="btn cursor-pointer self-end">Eigen muziek uploaden<input type="file" accept="audio/*" className="sr-only" onChange={(e) => e.target.files?.[0] && music.mutate(e.target.files[0])} /></label>
      </div>
      <h3 className="mb-2 mt-5 font-semibold">AI-modellen</h3>
      <PipelinePicker value={pipeline} onChange={setPipeline} resolution={f.resolution} />
      <ErrorNote error={save.error || music.error} />
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Annuleren</button><button className="btn btn-primary" onClick={() => save.mutate()}>Opslaan</button></div>
    </Modal>
  );
}
