"use client";
import { useEffect, useMemo, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { capSize, effective, FORMAT_LABEL, groups, layout, sizeOf, TRANSITIONS, type Timeline } from "@/shared/video";
import { Btn, clsx } from "@/components/ui";
import { type Clock, clockText, type Draft, still, useTick, type Vid } from "./core";

/**
 * Speelt het voorbeeld af met de echte beelden, stem, muziek en ondertiteling. Alles komt van de eigen server.
 * Het beeld staat hierin stil; in de video zelf beweegt het.
 */
export function Player({ p, d, tl, clock }: { p: Vid; d: Draft; tl: Timeline; clock: Clock }) {
  const on = useTick(clock, (c) => c.on), at = useTick(clock, (c) => tl.slots.findIndex((s) => c.t < s.start + s.len)), sound = useRef(new Map<string, HTMLAudioElement>()), [W, H] = sizeOf(d.format), i = at < 0 ? tl.slots.length - 1 : at;
  const srcs = useMemo(() => { const m: Record<string, string> = {}; if (p.voice.mode === "PRESENTATOR" && p.presenter?.provider === "EIGEN") m["#"] = `/api/v1/ads/videos/${p.id}/presenter/file?v=${p.presenter.id}`; else for (const [k, v] of Object.entries(p.voices)) m[k] = `/api/v1/ads/videos/${p.id}/scenes/${k}/voice?v=${v.id}`; if (p.musicId) m["*"] = `/api/v1/ads/assets/${p.musicId}/file`; return m; }, [p.id, p.voice.mode, p.presenter, p.voices, p.musicId]);
  useEffect(() => { const m = sound.current; for (const [k, a] of m) if (a.dataset.src !== srcs[k]) { a.pause(); m.delete(k); } }, [srcs]);
  useEffect(() => {
    const m = sound.current, hush = () => m.forEach((a) => a.pause()); if (!on) return hush; for (const [k, src] of Object.entries(srcs)) if (!m.has(k)) { const a = new Audio(src); a.dataset.src = src; a.preload = "auto"; m.set(k, a); } let raf = 0, last = performance.now();
    const cue = (k: string, want: boolean, pos: number, rate = 1, vol = 1) => { const a = m.get(k); if (!a) return; if (!want) { if (!a.paused) a.pause(); return; } a.volume = vol; if (a.paused && !a.ended) { a.playbackRate = rate; try { a.currentTime = Math.max(0, pos); } catch { /* nog niet geladen */ } void a.play().catch(() => {}); } };
    const step = (now: number) => { const x = clock.t + Math.min(0.25, (now - last) / 1000); last = now; if (x >= tl.total) { clock.play(false); clock.seek(0); return; } clock.seek(x); cue("*", true, x, 1, Math.min(1, (d.look.music / 100) * 0.55)); if (srcs["#"]) cue("#", true, x); else for (const s of tl.slots) cue(s.id, x >= s.voiceAt && x < s.voiceAt + s.voiceLen, (x - s.voiceAt) * tl.speed, tl.speed); raf = requestAnimationFrame(step); }; const hide = () => { if (document.hidden) clock.play(false); };
    m.forEach((a) => { if (a.ended) a.currentTime = 0; }); raf = requestAnimationFrame(step); document.addEventListener("visibilitychange", hide); return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", hide); hush(); };
  }, [on, srcs, tl, clock, d.look.music]);
  useEffect(() => { const m = sound.current; return () => { m.forEach((a) => { a.pause(); a.removeAttribute("src"); }); m.clear(); }; }, []);
  // Een sprong op de tijdlijn terwijl er wordt afgespeeld: het geluid begint opnieuw op de juiste plek.
  const prev = useRef(0); useEffect(() => clock.sub(() => { if (Math.abs(clock.t - prev.current) > 0.4) sound.current.forEach((a) => a.pause()); prev.current = clock.t; }), [clock]);
  const saved = new Map(p.scenes.map((s) => [s.id, s])); return <div><div className={clsx("group relative mx-auto overflow-hidden rounded-2xl bg-[#0a1a28] shadow-card", d.format === "9:16" ? "max-w-[min(100%,300px)] max-lg:max-w-[230px]" : d.format === "1:1" ? "max-w-[min(100%,360px)]" : "")} style={{ aspectRatio: `${W} / ${H}`, containerType: "inline-size" }}>
    {tl.slots.map((s, n) => { const x = saved.get(s.id); return x && <Shot key={s.id} src={still(p, x, d.format === "16:9" ? 800 : 640)} n={n} i={i} clock={clock} start={s.start} tr={d.look.transition} />; })}{d.captions.on && tl.slots[i] && <Caption p={p} d={d} i={i} clock={clock} W={W} H={H} />}
    <button type="button" aria-label={on ? "Voorbeeld pauzeren" : "Voorbeeld afspelen"} onClick={() => clock.play(!on)} className="absolute inset-0 z-[4] grid place-items-center focus-visible:outline-offset-[-4px]"><span className={clsx("grid size-14 place-items-center rounded-full bg-black/60 text-white transition-opacity", on && "opacity-0 group-hover:opacity-100")}>{on ? <Pause size={24} /> : <Play size={24} className="ml-0.5" />}</span></button></div>
    <div className="mt-2.5 flex items-center justify-center gap-2 text-[14px] text-ink-2"><Btn sm v="ghost" icon={RotateCcw} aria-label="Naar het begin" onClick={() => clock.seek(0)} /><Time clock={clock} total={tl.total} /><span>{FORMAT_LABEL[d.format].label}</span></div></div>;
}
const Time = ({ clock, total }: { clock: Clock; total: number }) => <span className="num">{useTick(clock, (c) => clockText(Math.min(c.t, total)))} van {clockText(total)}</span>;
/** Eén beeld in de stapel. Alleen het beeld dat nu wisselt, verandert tijdens de overgang. */
function Shot({ src, n, i, clock, start, tr }: { src: string; n: number; i: number; clock: Clock; start: number; tr: string }) {
  const ref = useRef<HTMLImageElement>(null), dur = TRANSITIONS.find((t) => t.value === tr)?.seconds ?? 0; useEffect(() => { const e = ref.current; if (!e) return; const draw = () => { const k = n === i && n > 0 && dur ? Math.min(1, Math.max(0, (clock.t - start) / dur)) : 1, s = e.style; const q = k < 1 ? 1 - (1 - k) ** 3 : 1; s.opacity = tr === "VERVAAG" && k < 1 ? String(q) : "1"; s.transform = tr === "SCHUIF" && k < 1 ? `translateX(${(1 - q) * 100}%)` : ""; s.clipPath = tr === "VEEG" && k < 1 ? `polygon(0 0, ${q * 125}% 0, ${q * 125 - 25}% 100%, 0 100%)` : ""; }; draw(); return n === i ? clock.sub(draw) : undefined; }, [n, i, clock, start, dur, tr]);
  return <img ref={ref} src={src} alt="" className={clsx("absolute inset-0 size-full object-cover", n === i ? "z-[2]" : n === i - 1 ? "z-[1]" : "invisible")} />;
}
function Caption({ p, d, i, clock, W, H }: { p: Vid; d: Draft; i: number; clock: Clock; W: number; H: number }) {
  const s = d.scenes[i], a = s?.assetId ? p.assets[s.assetId] : null, k = layout(d.format, effective(s, !!a, !!p.presenter || ((s.kind === "SPLIT" || s.kind === "PRESENTATOR") && d.voice.mode !== "GEEN"))).cap, ws = p.words[s.id], gs = useMemo(() => groups(ws ?? [], d.captions.style === "REGEL" ? Math.round(k.max * 1.5) : k.max), [ws, d.captions.style, k.max]);
  const at = useTick(clock, (c) => { const j = gs.findIndex((g, n) => c.t >= g[0].s && c.t < Math.min(g.at(-1)!.e + 0.3, gs[n + 1]?.[0].s ?? 1e9)); if (j < 0) return ""; const g = gs[j]; let w = 0; g.forEach((x, n) => { if (c.t >= x.s) w = n; }); return `${j}.${w}`; }); if (!at) return null; const [j, w] = at.split(".").map(Number), g = gs[j]; if (!g) return null; const fs = capSize(d.format, k, g.map((x) => x.w).join(" ").length) * 0.642, u = (n: number) => `${(n / W) * 100}cqw`, o = u(d.format === "9:16" ? 6 : 5);
  return <p className="absolute z-[3] -translate-x-1/2 -translate-y-1/2 font-display whitespace-nowrap text-white" style={{ left: `${(k.x / W) * 100}%`, top: `${(k.y / H) * 100}%`, fontSize: u(fs), fontWeight: 800, letterSpacing: "-.012em", WebkitTextStroke: `${o} #04121f`, paintOrder: "stroke fill" }}>{g.map((x, n) => <span key={n} style={d.captions.style === "WOORD" && n === w ? { color: "#8fd0ff" } : undefined}>{x.w}{n < g.length - 1 && " "}</span>)}</p>;
}
