import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { words } from "@/shared/video";
import { bad } from "../http";
import { withTmp } from "../ads/assets";

export type Word = { w: string; s: number; e: number };
export const RATE = 48000;
/** Start ffmpeg. `tick` krijgt de voortgang in seconden, `stop` breekt het proces af. */
export function ffmpeg(args: string[], o: { timeout?: number; tick?: (sec: number) => void; stop?: () => Promise<boolean>; out?: boolean } = {}): Promise<{ log: string; out: Buffer }> {
  return new Promise((ok, no) => {
    const p = spawn("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...(o.tick ? ["-progress", "pipe:2", "-nostats"] : []), ...args], { stdio: ["ignore", "pipe", "pipe"] }); let log = ""; const out: Buffer[] = []; let ended = false, why = "";
    const kill = (w: string) => { why = w; p.kill("SIGKILL"); }; const t = setTimeout(() => kill("Het maken van de video duurde te lang"), o.timeout ?? 600000); const poll = o.stop ? setInterval(() => void o.stop!().then((x) => { if (x && !ended) kill("GESTOPT"); }).catch(() => {}), 2000) : null;
    p.stdout.on("data", (d) => out.push(d)); p.stderr.on("data", (d) => { const s = String(d); log = (log + s).slice(-40000); if (o.tick) { const m = [...s.matchAll(/out_time_us=(\d+)/g)].at(-1); if (m) o.tick(Number(m[1]) / 1e6); } });
    const done = () => { ended = true; clearTimeout(t); if (poll) clearInterval(poll); };
    p.on("error", (e: any) => { done(); no(new Error(e.code === "ENOENT" ? "Op de server ontbreekt ffmpeg. Installeer dit programma om video's te maken." : e.message)); });
    p.on("close", (c) => { done(); if (c === 0) ok({ log, out: Buffer.concat(out) }); else no(new Error(why || `Videobewerking mislukt: ${log.trim().split("\n").filter((l) => /error|invalid|no such|failed/i.test(l)).slice(-2).join(" ") || `code ${c}`}`)); });
  });
}
/** Maakt een opname klaar voor gebruik: gebrom en ruis eruit, stilte aan begin en eind weg, op vaste sterkte. */
export async function cleanVoice(buf: Buffer): Promise<{ data: Buffer; seconds: number }> {
  if (buf.length < 500) throw bad("De opname is leeg. Controleer of uw microfoon aanstaat."); if (buf.length > 40e6) throw bad("De opname is groter dan 40 MB");
  return withTmp(async (d) => {
    const i = join(d, "in"), o = join(d, "uit.m4a"); await writeFile(i, buf); const cut = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06";
    try { await ffmpeg(["-i", i, "-vn", "-ac", "1", "-af", `highpass=f=80,afftdn=nr=10:nf=-40,${cut},areverse,${cut},areverse,loudnorm=I=-16:TP=-1.5:LRA=9,aresample=${RATE}`, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", o], { timeout: 90000 }); } catch { throw bad("Deze opname kan niet worden gelezen. Gebruik een MP3-, WAV- of M4A-bestand of neem opnieuw op."); }
    const pcm = await decode(o); if (pcm.length < RATE * 0.3 || rms(pcm) < 0.002) throw bad("Er is geen stem te horen in deze opname"); return { data: await readFile(o), seconds: pcm.length / RATE };
  });
}
const rms = (p: Float32Array) => { let s = 0; for (let i = 0; i < p.length; i += 7) s += p[i] * p[i]; return Math.sqrt((s * 7) / Math.max(1, p.length)); };
export async function decode(path: string, speed = 1): Promise<Float32Array> { const { out } = await ffmpeg(["-i", path, "-vn", "-ac", "1", ...(speed !== 1 ? ["-af", `atempo=${speed}`] : []), "-ar", String(RATE), "-f", "f32le", "-"], { timeout: 120000 }); return new Float32Array(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength - (out.byteLength % 4))); }
export const decodeBuf = (b: Buffer, speed = 1) => withTmp(async (d) => { const p = join(d, "a"); await writeFile(p, b); return decode(p, speed); });
/** Stukken waarin gesproken wordt, in seconden. De drempel past zich aan de sterkte van de opname aan. */
export function speech(p: Float32Array): [number, number][] {
  const n = Math.round(RATE * 0.02), lv: number[] = []; for (let i = 0; i + n <= p.length; i += n) { let s = 0; for (let j = i; j < i + n; j += 3) s += p[j] * p[j]; lv.push(Math.sqrt((s * 3) / n)); }
  const loud = [...lv].sort((a, b) => a - b)[Math.floor(lv.length * 0.9)] ?? 0, th = Math.max(0.003, loud * 0.12); const out: [number, number][] = []; lv.forEach((v, i) => { if (v < th) return; const a = i * 0.02, l = out.at(-1); if (l && a - l[1] < 0.2) l[1] = a + 0.02; else out.push([a, a + 0.02]); }); return out.filter(([a, b]) => b - a > 0.05);
}
const weight = (w: string) => { const t = w.replace(/[^\p{L}\d]/gu, ""); return 1.4 + t.length + (t.match(/\d/g)?.length ?? 0) * 3; };
/** Schat per woord wanneer het klinkt: naar lengte verdeeld over de stukken waarin gesproken wordt. */
export function estimateWords(text: string, parts: [number, number][]): Word[] {
  const ws = words(text); if (!ws.length || !parts.length) return []; const total = parts.reduce((a, [s, e]) => a + e - s, 0), W = ws.reduce((a, w) => a + weight(w), 0); const at = (x: number) => { for (const [s, e] of parts) { if (x <= e - s) return s + x; x -= e - s; } return parts.at(-1)![1]; };
  let c = 0; return ws.map((w) => { const s = at((c / W) * total + 1e-6); c += weight(w); return { w, s, e: Math.max(s + 0.05, at((c / W) * total)) }; });
}
/** ElevenLabs geeft per letter een tijd; hier worden dat woorden. */
export function fromAlignment(text: string, a: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } | null | undefined): Word[] {
  const out: Word[] = []; if (!a) return out; let cur: Word | null = null; a.characters.forEach((ch, i) => { if (/\s/.test(ch)) { if (cur) out.push(cur); cur = null; return; } if (!cur) cur = { w: "", s: a.character_start_times_seconds[i], e: 0 }; cur.w += ch; cur.e = a.character_end_times_seconds[i]; }); if (cur) out.push(cur); const l = out.filter((x) => words(x.w).length); return l.length ? l : [];
}
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const near = (a: string, b: string) => { if (a === b) return 0; const m = Math.max(a.length, b.length); if (!m) return 0; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[b.length] / m; };
/** Legt het script naast wat er echt is gezegd. Woorden die niet zijn verstaan, krijgen een tijd tussen hun buren. */
export function matchWords(script: string, heard: Word[]): Word[] {
  const a = words(script), n = a.length, m = heard.length; if (!n || !m) return []; const c = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)); for (let i = 1; i <= n; i++) c[i][0] = i; for (let j = 1; j <= m; j++) c[0][j] = j; const H = heard.map((h) => norm(h.w)), A = a.map(norm); const cost = (i: number, j: number) => near(A[i - 1], H[j - 1]) * 1.6;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) c[i][j] = Math.min(c[i - 1][j - 1] + cost(i, j), c[i - 1][j] + 1, c[i][j - 1] + 1); const hit: (Word | null)[] = Array(n).fill(null); let i = n, j = m; while (i && j) { if (Math.abs(c[i][j] - c[i - 1][j - 1] - cost(i, j)) < 1e-9) { if (cost(i, j) < 0.8) hit[i - 1] = heard[j - 1]; i--; j--; } else if (Math.abs(c[i][j] - c[i - 1][j] - 1) < 1e-9) i--; else j--; }
  const out: Word[] = []; for (let k = 0; k < n; ) { if (hit[k]) { out.push({ w: a[k], s: hit[k]!.s, e: hit[k]!.e }); k++; continue; } let q = k; while (q < n && !hit[q]) q++; const s = out.at(-1)?.e ?? heard[0].s, e = Math.max(s + 0.1 * (q - k), hit[q]?.s ?? heard[m - 1].e), step = (e - s) / (q - k); for (let x = k; x < q; x++) out.push({ w: a[x], s: s + step * (x - k), e: s + step * (x - k + 1) }); k = q; } return out;
}
/** Waar elke scène eindigt in één doorlopende opname, bij voorkeur midden in een stilte. */
export function sceneEnds(says: string[], all: Word[], parts: [number, number][]): number[] {
  const gaps = parts.slice(1).map((p, i) => [parts[i][1], p[0]] as const); let k = 0; const ends: number[] = []; let last = 0; says.forEach((s, i) => { const n = words(s).length; k += n; if (!n) { ends.push(last); return; } const e = all[Math.min(k, all.length) - 1]?.e ?? last, nx = all[k]?.s ?? null; if (nx == null) { last = Math.max(e, parts.at(-1)?.[1] ?? e); ends.push(last); return; } const mid = (e + nx) / 2; const g = gaps.filter(([a, b]) => b - a >= 0.2 && Math.abs((a + b) / 2 - mid) < 1.2).sort((x, y) => Math.abs((x[0] + x[1]) / 2 - mid) - Math.abs((y[0] + y[1]) / 2 - mid))[0]; last = Math.max(last + 0.3, g ? (g[0] + g[1]) / 2 : mid); ends.push(last); void i; }); return ends;
}
/** Zet alle stukken stem op hun plek in één spoor. */
export async function voiceTrack(parts: { data: Buffer; at: number }[], total: number, speed: number, out: string) {
  const mix = new Float32Array(Math.round(total * RATE)); for (const p of parts) { const v = await decodeBuf(p.data, speed), o = Math.round(p.at * RATE); for (let i = 0; i < v.length && o + i < mix.length; i++) mix[o + i] += v[i]; } await writeWav(mix, out);
}
export async function writeWav(p: Float32Array, out: string) { const b = Buffer.alloc(44 + p.length * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + p.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(p.length * 2, 40); for (let i = 0; i < p.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(p[i] * 32767))), 44 + i * 2); await writeFile(out, b); }

/** Ondertitels in blokjes die in één oogopslag te lezen zijn. */
export function groups(ws: Word[], max: number): Word[][] { const out: Word[][] = []; for (const w of ws) { const g = out.at(-1), len = g?.reduce((a, x) => a + x.w.length + 1, 0) ?? 0; if (g && len + w.w.length <= max && w.s - g.at(-1)!.e < 0.7 && !/[.!?:]$/.test(g.at(-1)!.w)) g.push(w); else out.push([w]); } for (let i = out.length - 1; i > 0; i--) { const t = out[i].map((x) => x.w).join(" "), p = out[i - 1]; if (t.length <= 3 && !/[.!?]$/.test(p.at(-1)!.w) && p.length > 1) out[i].unshift(p.pop()!); } return out; }
const ts = (t: number, sep: string) => { const ms = Math.max(0, Math.round(t * 1000)); const f = (n: number, l = 2) => String(n).padStart(l, "0"); return `${f(Math.floor(ms / 3600000))}:${f(Math.floor(ms / 60000) % 60)}:${f(Math.floor(ms / 1000) % 60)}${sep}${f(ms % 1000, 3)}`; };
export function subtitles(ws: Word[], kind: "srt" | "vtt") { const g = groups(ws, 42); const sep = kind === "srt" ? "," : "."; return (kind === "vtt" ? "WEBVTT\n\n" : "") + g.map((x, i) => { const e = Math.min(x.at(-1)!.e + 0.25, g[i + 1]?.[0].s ?? 1e9); return `${kind === "srt" ? `${i + 1}\n` : ""}${ts(x[0].s, sep)} --> ${ts(e, sep)}\n${x.map((w) => w.w).join(" ")}\n`; }).join("\n"); }
