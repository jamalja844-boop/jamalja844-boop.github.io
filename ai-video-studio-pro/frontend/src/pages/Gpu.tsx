import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fmtUsd } from "../lib/api";
import { Empty, ErrorNote, Field, Modal, PageHeader, Section, Status } from "../components/ui";

interface Target { id: string; name: string; kind: string; kind_label: string; endpoint: string; secret_id: string | null; hourly_cost: number; detected: Record<string, unknown>; status: string; enabled: boolean }
interface Gpu { name: string; vram_gb: number; vram_free_gb?: number; vendor?: string }
interface Local { hostname: string; os: string; cpu: string; cpu_cores: number; ram_gb: number; ram_free_gb: number; disk_free_gb: number; gpus: Gpu[]; best_vram_gb: number }

export default function GpuPage() {
  const qc = useQueryClient();
  const local = useQuery({ queryKey: ["gpu-local"], queryFn: () => api<Local>("/api/gpu/local") });
  const kinds = useQuery({ queryKey: ["gpu-kinds"], queryFn: () => api<Record<string, string>>("/api/gpu/kinds") });
  const targets = useQuery({ queryKey: ["gpu-targets"], queryFn: () => api<Target[]>("/api/gpu/targets") });
  const [edit, setEdit] = useState<Partial<Target> | null>(null);
  const [cloud, setCloud] = useState<Target | null>(null);
  const [compat, setCompat] = useState<Target | null>(null);
  const inval = () => qc.invalidateQueries({ queryKey: ["gpu-targets"] });
  const detect = useMutation({ mutationFn: (id: string) => api(`/api/gpu/targets/${id}/detect`, { method: "POST" }), onSuccess: inval });
  const del = useMutation({ mutationFn: (id: string) => api(`/api/gpu/targets/${id}`, { method: "DELETE" }), onSuccess: inval });
  const l = local.data;
  return (
    <>
      <PageHeader title="GPU's" intro="Kies waar AI-modellen draaien: je eigen computer, een lokale AI-server, RunPod, Vast.ai of een officiële video-API. Gehuurde GPU's worden alleen na bevestiging gestart."
        actions={<button className="btn btn-primary" onClick={() => setEdit({ kind: "lan_server", hourly_cost: 0, enabled: true })}>GPU-doel toevoegen</button>} />
      <Section title="Deze server">
        {l ? (
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted">Systeem</dt><dd>{l.os}</dd>
              <dt className="text-muted">Processor</dt><dd>{l.cpu}, {l.cpu_cores} threads</dd>
              <dt className="text-muted">Geheugen</dt><dd>{l.ram_free_gb} van {l.ram_gb} GB vrij</dd>
              <dt className="text-muted">Schijf vrij</dt><dd>{l.disk_free_gb} GB</dd>
            </dl>
            <div>{l.gpus.length ? l.gpus.map((g) => <p key={g.name}><span className="font-medium">{g.name}</span> <span className="text-muted">{g.vram_gb} GB VRAM{g.vram_free_gb !== undefined ? `, ${g.vram_free_gb} GB vrij` : ""}</span></p>)
              : <p className="text-muted">Geen GPU gevonden. Lichte taken (script via Ollama op CPU, stemmen, montage) werken; videogeneratie vraagt een GPU-server of externe API.</p>}</div>
          </div>
        ) : <ErrorNote error={local.error} />}
      </Section>
      <Section title="GPU-doelen">
        <ErrorNote error={detect.error} />
        {targets.data?.length ? (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>Naam</th><th>Type</th><th>Status</th><th>Gevonden</th><th>Kosten/uur</th><th /></tr></thead>
            <tbody>{targets.data.map((t) => (
              <tr key={t.id}>
                <td>{t.name}<div className="text-xs text-muted">{t.endpoint}</div></td>
                <td>{t.kind_label}</td>
                <td><Status value={t.status} /></td>
                <td className="text-xs text-muted">{summary(t.detected)}</td>
                <td>{fmtUsd(t.hourly_cost)}</td>
                <td className="whitespace-nowrap text-right">
                  <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => detect.mutate(t.id)}>Detecteren</button>
                  <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setCompat(t)}>Modelcompatibiliteit</button>
                  {["runpod", "vastai"].includes(t.kind) && <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setCloud(t)}>GPU huren</button>}
                  <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setEdit(t)}>Bewerken</button>
                  <button className="btn btn-ghost px-2 py-1 text-xs text-fail" onClick={() => confirm("Verwijderen?") && del.mutate(t.id)}>Verwijderen</button>
                </td>
              </tr>))}</tbody>
          </table></div>
        ) : <Empty>Nog geen GPU-doelen. Voeg bijvoorbeeld je ComfyUI-server toe (http://192.168.1.20:8188).</Empty>}
      </Section>
      {edit && kinds.data && <TargetModal value={edit} kinds={kinds.data} onClose={() => { setEdit(null); inval(); }} />}
      {cloud && <CloudModal target={cloud} onClose={() => setCloud(null)} />}
      {compat && <CompatModal target={compat} onClose={() => setCompat(null)} />}
    </>
  );
}

function summary(d: Record<string, unknown>): string {
  if (!d || !Object.keys(d).length) return "–";
  if (d.error) return String(d.error).slice(0, 80);
  const gpus = (d.gpus as Gpu[] | undefined) ?? [];
  if (gpus.length) return gpus.map((g) => `${g.name} (${g.vram_gb} GB)`).join(", ");
  if (d.pods) return `${(d.pods as unknown[]).length} pods`;
  if (d.instances) return `${(d.instances as unknown[]).length} instances`;
  if (d.ollama_version) return `Ollama ${d.ollama_version}`;
  return "verbonden";
}

function TargetModal({ value, kinds, onClose }: { value: Partial<Target>; kinds: Record<string, string>; onClose: () => void }) {
  const [f, setF] = useState(value);
  const secrets = useQuery({ queryKey: ["secrets"], queryFn: () => api<{ id: string; name: string; last4: string }[]>("/api/admin/secrets") });
  const save = useMutation({ mutationFn: () => api(f.id ? `/api/gpu/targets/${f.id}` : "/api/gpu/targets", { method: f.id ? "PUT" : "POST", body: { name: f.name, kind: f.kind, endpoint: f.endpoint ?? "", secret_id: f.secret_id || null, hourly_cost: f.hourly_cost ?? 0, config: {}, enabled: f.enabled !== false } }), onSuccess: onClose });
  return (
    <Modal title="GPU-doel" onClose={onClose}>
      <div className="grid gap-4">
        <Field label="Type"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Naam"><input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        {!["local", "runpod", "vastai"].includes(f.kind ?? "") && <Field label="Adres" hint="ComfyUI- of Ollama-server, bijvoorbeeld http://192.168.1.20:8188"><input className="input" value={f.endpoint ?? ""} onChange={(e) => setF({ ...f, endpoint: e.target.value })} /></Field>}
        {f.kind !== "local" && <Field label="API-sleutel"><select className="input" value={f.secret_id ?? ""} onChange={(e) => setF({ ...f, secret_id: e.target.value })}><option value="">Geen</option>{secrets.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
        <Field label="Kosten per uur (USD)" hint="Gebruikt voor kostenschatting vooraf."><input type="number" min={0} step={0.01} className="input" value={f.hourly_cost ?? 0} onChange={(e) => setF({ ...f, hourly_cost: +e.target.value })} /></Field>
      </div>
      <ErrorNote error={save.error} />
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Annuleren</button><button className="btn btn-primary" disabled={!f.name} onClick={() => save.mutate()}>Opslaan</button></div>
    </Modal>
  );
}

function CompatModal({ target, onClose }: { target: Target; onClose: () => void }) {
  const q = useQuery({ queryKey: ["compat", target.id], queryFn: () => api<{ vram_gb: number; models: { id: string; name: string; min_vram_gb: number; compatible: boolean; reason: string }[] }>(`/api/gpu/targets/${target.id}/compatibility`) });
  return (
    <Modal title={`Compatibiliteit: ${target.name}`} onClose={onClose} wide>
      <p className="mb-3 text-sm text-muted">Beschikbaar VRAM: {q.data?.vram_gb ?? "?"} GB. Voer eerst Detecteren uit.</p>
      <ul className="divide-y divide-line text-sm">{q.data?.models.map((m) => (
        <li key={m.id} className="flex justify-between gap-2 py-2"><span>{m.name}</span><span className={m.compatible ? "text-done" : "text-fail"}>{m.compatible ? "Past" : m.reason}</span></li>))}</ul>
    </Modal>
  );
}

function CloudModal({ target, onClose }: { target: Target; onClose: () => void }) {
  const [minVram, setMinVram] = useState(24);
  const [maxPrice, setMaxPrice] = useState(1.5);
  const [gpuId, setGpuId] = useState("");
  const [image, setImage] = useState("runpod/comfyui:latest");
  const isRunpod = target.kind === "runpod";
  const offers = useQuery({ queryKey: ["cloud", target.id, minVram, maxPrice], queryFn: () => isRunpod
    ? api<Record<string, unknown>[]>(`/api/gpu/targets/${target.id}/runpod/gpus`)
    : api<Record<string, unknown>[]>(`/api/gpu/targets/${target.id}/vast/offers?min_vram_gb=${minVram}&max_dph=${maxPrice}`) });
  const create = useMutation({ mutationFn: () => api<{ id: string }>(`/api/gpu/targets/${target.id}/runpod/pods`, { body: { name: "ai-video-studio", image, gpu_id: gpuId, confirm_paid: true } }) });
  return (
    <Modal title={isRunpod ? "RunPod GPU starten" : "Vast.ai aanbiedingen"} onClose={onClose} wide>
      {!isRunpod && <div className="mb-3 grid grid-cols-2 gap-3"><Field label="Min. VRAM (GB)"><input type="number" className="input" value={minVram} onChange={(e) => setMinVram(+e.target.value)} /></Field><Field label="Max. prijs per uur ($)"><input type="number" step={0.1} className="input" value={maxPrice} onChange={(e) => setMaxPrice(+e.target.value)} /></Field></div>}
      <ErrorNote error={offers.error} />
      <ul className="max-h-72 divide-y divide-line overflow-auto text-sm">
        {offers.data?.map((o, i) => {
          const id = String(o.id ?? o.gpuTypeId ?? i);
          return (
            <li key={id} className="flex items-center justify-between gap-2 py-2">
              <span>{String(o.displayName ?? o.gpu_name ?? o.name ?? id)} <span className="text-muted">{String(o.memoryInGb ?? o.vram_gb ?? "")} GB {o.dph_total ? `, $${Number(o.dph_total).toFixed(2)}/u` : ""}</span></span>
              {isRunpod && <input type="radio" name="gpu" aria-label={`Kies ${id}`} checked={gpuId === id} onChange={() => setGpuId(id)} />}
            </li>
          );
        })}
      </ul>
      {isRunpod && (
        <div className="mt-4 grid gap-3">
          <Field label="Container-image" hint="Bijvoorbeeld een ComfyUI-image met poort 8188."><input className="input" value={image} onChange={(e) => setImage(e.target.value)} /></Field>
          <p className="rounded-md border border-tally/40 bg-tally/5 p-3 text-sm">Een pod kost geld zolang hij draait, ook zonder taken. Stop hem in de RunPod-console of via deze app wanneer je klaar bent.</p>
          <ErrorNote error={create.error} />
          {create.data && <p className="text-sm text-done">Pod {create.data.id} aangemaakt. Voeg zijn ComfyUI-adres toe als provider.</p>}
          <button className="btn btn-primary" disabled={!gpuId || create.isPending} onClick={() => confirm("Betaalde GPU-pod starten?") && create.mutate()}>Betaalde pod starten</button>
        </div>
      )}
    </Modal>
  );
}
