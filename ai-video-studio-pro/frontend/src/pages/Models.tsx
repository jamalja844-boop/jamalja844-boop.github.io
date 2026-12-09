import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { CAPABILITY_LABEL, type AIModel, type Provider } from "../lib/types";
import { Empty, ErrorNote, Field, JsonInput, Modal, PageHeader, Section, Status } from "../components/ui";
import { costLabel } from "../components/PipelinePicker";

interface Kind { kind: string; label: string; description: string; capabilities: string[]; is_ai: boolean; needs_api_key: boolean; default_base_url: string }
interface Kinds { kinds: Kind[]; comfyui_workflows: Record<string, { label: string; capability: string }> }
interface SecretRow { id: string; name: string; last4: string }

export default function Models() {
  const qc = useQueryClient();
  const kinds = useQuery({ queryKey: ["kinds"], queryFn: () => api<Kinds>("/api/provider-kinds") });
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => api<Provider[]>("/api/providers") });
  const models = useQuery({ queryKey: ["models"], queryFn: () => api<AIModel[]>("/api/models"), refetchInterval: (q) => (q.state.data?.some((m) => m.install_state === "installing") ? 3000 : false) });
  const [editProv, setEditProv] = useState<Partial<Provider> | null>(null);
  const [editModel, setEditModel] = useState<Partial<AIModel> | null>(null);
  const [remote, setRemote] = useState<Provider | null>(null);
  const inval = () => { qc.invalidateQueries({ queryKey: ["providers"] }); qc.invalidateQueries({ queryKey: ["models"] }); };
  const test = useMutation({ mutationFn: (id: string) => api(`/api/providers/${id}/test`, { method: "POST" }), onSuccess: inval });
  const delProv = useMutation({ mutationFn: (id: string) => api(`/api/providers/${id}`, { method: "DELETE" }), onSuccess: inval });
  const delModel = useMutation({ mutationFn: (id: string) => api(`/api/models/${id}`, { method: "DELETE" }), onSuccess: inval });
  const install = useMutation({ mutationFn: (id: string) => api(`/api/models/${id}/install`, { method: "POST" }), onSuccess: inval });

  return (
    <>
      <PageHeader title="AI-modellen" intro="Koppel lokale en externe AI-providers en kies welke modellen de studio mag gebruiken. Betaalde modellen hebben een prijs per eenheid zodat kosten vooraf worden geschat."
        actions={<button className="btn btn-primary" onClick={() => setEditProv({ kind: "ollama", base_url: "http://localhost:11434", enabled: true, config: {} })}>Provider toevoegen</button>} />
      <ErrorNote error={test.error || delProv.error || install.error} />
      <Section title="Providers">
        {providers.data?.length ? (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>Naam</th><th>Type</th><th>Adres</th><th>Verbinding</th><th /></tr></thead>
            <tbody>
              {providers.data.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}{p.is_paid && <span className="ml-2 rounded bg-tally/15 px-1.5 text-xs text-tally">betaald</span>}{p.is_ai === false && <span className="ml-2 rounded bg-raised px-1.5 text-xs text-muted">geen AI</span>}</td>
                  <td className="text-muted">{kinds.data?.kinds.find((k) => k.kind === p.kind)?.label ?? p.kind}</td>
                  <td className="max-w-48 truncate text-muted">{p.base_url || "lokaal"}</td>
                  <td>{p.last_check?.detail ? <span className={p.last_check.ok ? "text-done" : "text-fail"}>{p.last_check.detail}</span> : <span className="text-muted">niet getest</span>}</td>
                  <td className="whitespace-nowrap text-right">
                    <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => test.mutate(p.id)}>Testen</button>
                    <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setRemote(p)}>Beschikbare modellen</button>
                    <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setEditProv(p)}>Bewerken</button>
                    <button className="btn btn-ghost px-2 py-1 text-xs text-fail" onClick={() => confirm(`Provider ${p.name} en zijn modellen verwijderen?`) && delProv.mutate(p.id)}>Verwijderen</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty>Nog geen providers.</Empty>}
      </Section>
      <Section title="Modellen" actions={<button className="btn" disabled={!providers.data?.length} onClick={() => setEditModel({ provider_id: providers.data?.[0]?.id, capability: "text", params: {}, cost_unit: "call", max_clip_seconds: 5, enabled: true })}>Model toevoegen</button>}>
        {models.data?.length ? (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>Model</th><th>Functie</th><th>Provider</th><th>Kosten</th><th>VRAM</th><th>Status</th><th /></tr></thead>
            <tbody>
              {models.data.map((m) => (
                <tr key={m.id} className={m.enabled ? "" : "opacity-50"}>
                  <td>{m.name}<div className="text-xs text-muted">{m.model_ref}</div></td>
                  <td>{CAPABILITY_LABEL[m.capability] ?? m.capability}</td>
                  <td className="text-muted">{m.provider_name}</td>
                  <td className="whitespace-nowrap">{costLabel(m)}</td>
                  <td>{m.min_vram_gb ? `${m.min_vram_gb} GB` : "–"}</td>
                  <td><Status value={m.install_state === "installed" ? "done" : m.install_state === "installing" ? "running" : m.install_state === "failed" ? "failed" : m.install_state === "not_installed" ? "not_installed" : "extern"} /></td>
                  <td className="whitespace-nowrap text-right">
                    {["ollama", "piper"].includes(m.provider_kind) && <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => install.mutate(m.id)}>{m.install_state === "installed" ? "Updaten" : "Installeren"}</button>}
                    <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setEditModel(m)}>Bewerken</button>
                    <button className="btn btn-ghost px-2 py-1 text-xs text-fail" onClick={() => confirm(`Model ${m.name} verwijderen?`) && delModel.mutate(m.id)}>Verwijderen</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty>Nog geen modellen.</Empty>}
      </Section>
      {editProv && kinds.data && <ProviderModal value={editProv} kinds={kinds.data.kinds} onClose={() => { setEditProv(null); inval(); }} />}
      {editModel && kinds.data && providers.data && <ModelModal value={editModel} kinds={kinds.data} providers={providers.data} onClose={() => { setEditModel(null); inval(); }} />}
      {remote && <RemoteModal provider={remote} onClose={() => setRemote(null)} onPick={(name, cap) => { setRemote(null); setEditModel({ provider_id: remote.id, name, model_ref: name, capability: cap, params: {}, cost_unit: "call", max_clip_seconds: 5, enabled: true }); }} />}
    </>
  );
}

function ProviderModal({ value, kinds, onClose }: { value: Partial<Provider>; kinds: Kind[]; onClose: () => void }) {
  const [f, setF] = useState<Partial<Provider>>({ config: {}, enabled: true, is_paid: false, ...value });
  const secrets = useQuery({ queryKey: ["secrets"], queryFn: () => api<SecretRow[]>("/api/admin/secrets") });
  const gpus = useQuery({ queryKey: ["gpu-targets"], queryFn: () => api<{ id: string; name: string }[]>("/api/gpu/targets") });
  const kind = kinds.find((k) => k.kind === f.kind);
  const save = useMutation({ mutationFn: () => api(f.id ? `/api/providers/${f.id}` : "/api/providers", { method: f.id ? "PUT" : "POST", body: { name: f.name, kind: f.kind, base_url: f.base_url ?? "", secret_id: f.secret_id || null, gpu_target_id: f.gpu_target_id || null, config: f.config ?? {}, enabled: f.enabled, is_paid: f.is_paid } }), onSuccess: onClose });
  return (
    <Modal title={f.id ? "Provider bewerken" : "Provider toevoegen"} onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type"><select className="input" value={f.kind} disabled={!!f.id} onChange={(e) => { const k = kinds.find((x) => x.kind === e.target.value); setF({ ...f, kind: e.target.value, base_url: k?.default_base_url ?? "", is_paid: ["replicate", "fal", "elevenlabs"].includes(e.target.value) }); }}>
          {kinds.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </select></Field>
        <Field label="Naam"><input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={kind?.label} /></Field>
        <p className="text-sm text-muted sm:col-span-2">{kind?.description} Kan: {kind?.capabilities.map((c) => CAPABILITY_LABEL[c] ?? c).join(", ")}.</p>
        <Field label="Adres (URL)"><input className="input" value={f.base_url ?? ""} onChange={(e) => setF({ ...f, base_url: e.target.value })} /></Field>
        <Field label="API-sleutel" hint="Sleutels beheer je versleuteld onder Beheer > API-sleutels.">
          <select className="input" value={f.secret_id ?? ""} onChange={(e) => setF({ ...f, secret_id: e.target.value })}>
            <option value="">{kind?.needs_api_key ? "Kies een sleutel" : "Geen"}</option>
            {secrets.data?.map((s) => <option key={s.id} value={s.id}>{s.name} (…{s.last4})</option>)}
          </select>
        </Field>
        <Field label="Draait op GPU" hint="Voor kostenschatting van gehuurde GPU's."><select className="input" value={f.gpu_target_id ?? ""} onChange={(e) => setF({ ...f, gpu_target_id: e.target.value })}><option value="">Niet gekoppeld</option>{gpus.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
        <div className="flex flex-col justify-end gap-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.is_paid} onChange={(e) => setF({ ...f, is_paid: e.target.checked })} /> Betaalde dienst</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.enabled !== false} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Ingeschakeld</label>
        </div>
        <div className="sm:col-span-2"><Field label="Extra configuratie (JSON, optioneel)" hint='Bijvoorbeeld {"timeout": 1800} of headers voor een eigen API.'><JsonInput value={f.config} onChange={(v) => setF({ ...f, config: v as Record<string, unknown> })} rows={3} /></Field></div>
      </div>
      <ErrorNote error={save.error} />
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Annuleren</button><button className="btn btn-primary" disabled={!f.name || !f.kind} onClick={() => save.mutate()}>Opslaan</button></div>
    </Modal>
  );
}

function ModelModal({ value, kinds, providers, onClose }: { value: Partial<AIModel>; kinds: Kinds; providers: Provider[]; onClose: () => void }) {
  const [f, setF] = useState<Partial<AIModel>>(value);
  const prov = providers.find((p) => p.id === f.provider_id);
  const caps = kinds.kinds.find((k) => k.kind === prov?.kind)?.capabilities ?? [];
  const params = (f.params ?? {}) as Record<string, unknown>;
  const save = useMutation({ mutationFn: () => api(f.id ? `/api/models/${f.id}` : "/api/models", { method: f.id ? "PUT" : "POST", body: {
    provider_id: f.provider_id, name: f.name, capability: f.capability, model_ref: f.model_ref ?? "", version: f.version ?? "", params,
    min_vram_gb: f.min_vram_gb ?? 0, cost_per_unit: f.cost_per_unit ?? 0, cost_unit: f.cost_unit ?? "call", max_clip_seconds: f.max_clip_seconds ?? 5, enabled: f.enabled !== false } }), onSuccess: onClose });
  return (
    <Modal title={f.id ? "Model bewerken" : "Model toevoegen"} onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Provider"><select className="input" value={f.provider_id} onChange={(e) => setF({ ...f, provider_id: e.target.value })}>{providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Functie"><select className="input" value={f.capability} onChange={(e) => setF({ ...f, capability: e.target.value })}>{caps.map((c) => <option key={c} value={c}>{CAPABILITY_LABEL[c] ?? c}</option>)}</select></Field>
        <Field label="Weergavenaam"><input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Modelreferentie" hint="Ollama: qwen3:8b. Replicate: eigenaar/model. fal: fal-ai/... ElevenLabs: voice_id."><input className="input" value={f.model_ref ?? ""} onChange={(e) => setF({ ...f, model_ref: e.target.value })} /></Field>
        {prov?.kind === "comfyui" && (
          <Field label="ComfyUI-workflow" hint="Of plak hieronder een eigen workflow in API-formaat met {{prompt}}, {{width}}, {{seed}} ...">
            <select className="input" value={String(params.workflow ?? "")} onChange={(e) => setF({ ...f, params: { ...params, workflow: e.target.value }, capability: kinds.comfyui_workflows[e.target.value]?.capability ?? f.capability })}>
              <option value="">Eigen workflow</option>{Object.entries(kinds.comfyui_workflows).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
        )}
        <Field label="Kosten per eenheid (USD)"><input type="number" min={0} step={0.001} className="input" value={f.cost_per_unit ?? 0} onChange={(e) => setF({ ...f, cost_per_unit: +e.target.value })} /></Field>
        <Field label="Eenheid"><select className="input" value={f.cost_unit} onChange={(e) => setF({ ...f, cost_unit: e.target.value })}>
          <option value="call">per aanroep</option><option value="second">per seconde video/audio</option><option value="minute">per minuut</option><option value="image">per beeld</option><option value="1k_chars">per 1000 tekens</option>
        </select></Field>
        <Field label="Minimaal VRAM (GB)"><input type="number" min={0} className="input" value={f.min_vram_gb ?? 0} onChange={(e) => setF({ ...f, min_vram_gb: +e.target.value })} /></Field>
        <Field label="Maximale cliplengte (seconden)" hint="Langere scènes worden uit meerdere clips samengesteld."><input type="number" min={1} className="input" value={f.max_clip_seconds ?? 5} onChange={(e) => setF({ ...f, max_clip_seconds: +e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Parameters (JSON)" hint='Bijv. {"overrides": {"unet": "wan2.2_ti2v_5B_fp16.safetensors", "steps": 25}, "fps": 16} of een input_template voor Replicate/fal.'><JsonInput value={params} onChange={(v) => setF({ ...f, params: v as Record<string, unknown> })} /></Field></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.enabled !== false} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Ingeschakeld</label>
      </div>
      <ErrorNote error={save.error} />
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Annuleren</button><button className="btn btn-primary" disabled={!f.name || !f.capability} onClick={() => save.mutate()}>Opslaan</button></div>
    </Modal>
  );
}

function RemoteModal({ provider, onClose, onPick }: { provider: Provider; onClose: () => void; onPick: (name: string, cap: string) => void }) {
  const q = useQuery({ queryKey: ["remote", provider.id], queryFn: () => api<{ name: string; capability?: string; folder?: string; label?: string }[]>(`/api/providers/${provider.id}/remote-models`) });
  return (
    <Modal title={`Modellen op ${provider.name}`} onClose={onClose} wide>
      <ErrorNote error={q.error} />
      {q.isLoading && <p className="text-muted">Ophalen…</p>}
      {q.data?.length === 0 && <Empty>Geen modellen gevonden op deze provider.</Empty>}
      <ul className="max-h-[60vh] divide-y divide-line overflow-auto">
        {q.data?.map((m) => (
          <li key={`${m.folder}-${m.name}`} className="flex items-center justify-between gap-2 py-2 text-sm">
            <span>{m.label ?? m.name} {m.folder && <span className="text-muted">({m.folder})</span>}</span>
            <button className="btn px-2 py-1 text-xs" onClick={() => onPick(m.name, m.capability ?? "text")}>Toevoegen</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
