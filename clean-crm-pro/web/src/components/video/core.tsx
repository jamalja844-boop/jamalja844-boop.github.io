"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { type ApiError, patch } from "@/lib/api";
import { fixedTimeline, timeline, type Captions, type Look, type Scene, type Timeline, type VideoFormat, type Voice, type Word } from "@/shared/video";

/** De video zoals de server hem kent. */
export type Vid = { id: string; name: string; service: string | null; place: string | null; format: VideoFormat; seconds: number; scenes: Scene[]; look: Look; captions: Captions; voice: Voice; voiceName: string | null; musicId: string | null; tl: Timeline; issues: { level: "STOP" | "KEUR" | "LET_OP"; text: string; scene?: number; fix?: string }[]; ai: string[]; ready: boolean; current: boolean; locked: string | null; wantsPresenter: boolean; words: Record<string, Word[]>; voices: Record<string, { id: string; seconds: number; stale: boolean; exact: boolean; at: string }>; presenter: { id: string; provider: string; seconds: number | null; name: string | null; exact: boolean } | null; presenterOld: boolean; orders: any[]; assets: Record<string, any>; status: string; progress: number; error: string | null; duration: number | string | null; size: number | null; renderedAt: string | null; approvedAt: string | null; approvedBy: string | null; updatedAt: string; skin: string; source: any };
const KEYS = ["name", "service", "place", "format", "seconds", "scenes", "look", "captions", "voice", "musicId"] as const;
export type Draft = Pick<Vid, (typeof KEYS)[number]>;
const pick = (p: Vid): Draft => Object.fromEntries(KEYS.map((k) => [k, p[k]])) as Draft;
export const nl1 = (n: number) => n.toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const clockText = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
/** Adres van het echte beeld van een scène. Het kenmerk verandert alleen als er iets aan dat beeld verandert. */
export const still = (p: Vid, s: Scene, w: number, cap = false) => `/api/v1/ads/videos/${p.id}/scenes/${s.id}/image?w=${w}${cap ? "" : "&cap=0"}&v=${hash(JSON.stringify([s, p.format, p.look.tone, p.look.logo, p.look.aiLabel, p.ai.length > 0, cap && p.captions.on, p.presenter?.id, p.voice.mode === "GEEN", p.assets[s.assetId ?? ""]?.id, p.skin]))}`;
export const newId = () => Math.random().toString(36).slice(2, 12).padEnd(8, "0");

/**
 * Bewaart wijzigingen vanzelf, kort na de laatste aanslag. Wat u typt wordt nooit overschreven door een antwoord van de server.
 * `flush` wacht tot alles is opgeslagen, voordat er wordt ingesproken, besteld of gerenderd.
 */
export function useDraft(p: Vid, on: boolean) {
  const qc = useQueryClient(), [d, sd] = useState<Draft>(() => pick(p)), [busy, sb] = useState(false), [err, se] = useState<ApiError | null>(null); const cur = useRef(d), sent = useRef<Draft>(d), seen = useRef(JSON.stringify(d)), chain = useRef<Promise<unknown>>(Promise.resolve()); cur.current = d; const dirty = JSON.stringify(d) !== JSON.stringify(sent.current);
  const save = async () => { const now = cur.current, was = sent.current, body = Object.fromEntries(KEYS.filter((k) => JSON.stringify(now[k]) !== JSON.stringify(was[k])).map((k) => [k, now[k]])); if (!Object.keys(body).length) return; sb(true); try { const r = await patch<Vid>(`/ads/videos/${p.id}`, body); sent.current = now; seen.current = JSON.stringify(pick(r)); qc.setQueryData([`/ads/videos/${p.id}`, {}], r); se(null); } catch (e) { se(e as ApiError); throw e; } finally { sb(false); } };
  const flush = () => { const r = chain.current.catch(() => {}).then(save); chain.current = r; return r; };
  useEffect(() => { if (!dirty || !on) return; const t = setTimeout(() => void flush().catch(() => {}), 650); return () => clearTimeout(t); }, [d]); // eslint-disable-line
  // Een wijziging van iemand anders of van de server overnemen, zolang hier niets openstaat.
  useEffect(() => { const n = JSON.stringify(pick(p)); if (n === seen.current) return; if (dirty || busy) return; seen.current = n; const x = pick(p); sent.current = x; sd(x); }, [p, dirty, busy]);
  useEffect(() => { if (!dirty && !busy) return; const h = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty, busy]);
  useEffect(() => () => { if (JSON.stringify(cur.current) !== JSON.stringify(sent.current)) void flush().catch(() => {}); }, []); // eslint-disable-line
  const set = (x: Partial<Draft>) => sd((y) => ({ ...y, ...x })), scene = (id: string, x: Partial<Scene>) => sd((y) => ({ ...y, scenes: y.scenes.map((s) => (s.id === id ? { ...s, ...x } : s)) }));
  return { d, set, scene, dirty, busy, err, flush, retry: () => void flush().catch(() => {}) };
}
/** De tijdlijn van wat er nu op het scherm staat, ook voordat het is opgeslagen. */
export function useTimeline(d: Draft, p: Vid): Timeline {
  return useMemo(() => { const same = d.voice.mode === p.voice.mode && d.voice.voiceId === p.voice.voiceId; if (d.voice.mode === "PRESENTATOR" && p.presenter?.provider === "EIGEN") { const m = new Map(p.tl.slots.map((s) => [s.id, s])); return d.scenes.every((s) => m.has(s.id)) && d.seconds === p.seconds ? (d.scenes.map((s) => s.id).join() === p.tl.slots.map((s) => s.id).join() ? p.tl : fixedTimeline(d.scenes, d.scenes.map((s) => { const x = m.get(s.id)!; return x.start + x.len; }), d.seconds)) : timeline(d.scenes, {}, d.seconds); } return timeline(d.scenes, same ? Object.fromEntries(Object.entries(p.voices).map(([k, v]) => [k, v.seconds])) : {}, d.seconds); }, [d.scenes, d.seconds, d.voice, p]);
}

/** Eén klok voor het voorbeeld en de tijdlijn, zodat alleen de onderdelen verversen die de tijd tonen. */
export type Clock = ReturnType<typeof makeClock>;
export function makeClock() { let t = 0, on = false; const l = new Set<() => void>(), go = () => l.forEach((f) => f()); return { get t() { return t; }, get on() { return on; }, seek(x: number) { t = Math.max(0, x); go(); }, play(x: boolean) { on = x; go(); }, sub: (f: () => void) => { l.add(f); return () => { l.delete(f); }; } }; }
export const useTick = <T,>(c: Clock, f: (c: Clock) => T): T => useSyncExternalStore(c.sub, () => f(c), () => f(c));
