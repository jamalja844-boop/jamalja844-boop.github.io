import { FORMATS } from "./ads";
/** Videostudio: alles wat scherm en server samen moeten weten, zodat de tijdlijn in de editor precies die van de video is. */
export const VIDEO_SECONDS = [10, 15, 20, 30, 60] as const;
export const VIDEO_FORMATS = ["9:16", "1:1", "16:9"] as const;
export type VideoFormat = (typeof VIDEO_FORMATS)[number];
export const FORMAT_LABEL: Record<VideoFormat, { label: string; use: string }> = { "9:16": { label: "Staand", use: "Reels, Shorts, TikTok en verhalen" }, "1:1": { label: "Vierkant", use: "Facebook, Instagram en LinkedIn" }, "16:9": { label: "Liggend", use: "YouTube en uw website" } };
export const FPS = 30, WORDS_PER_SECOND = 2.5, MAX_SPEED = 1.12;

export type SceneKind = "BEELD" | "SPLIT" | "PRESENTATOR" | "TEKST" | "SLOT";
export type Move = "IN" | "UIT" | "LINKS" | "RECHTS" | "STIL";
/** `seconds` is alleen gevuld als de gebruiker de lengte zelf heeft vastgezet. */
export type Scene = { id: string; kind: SceneKind; say: string; title: string; sub: string; assetId: string | null; move: Move; from: number; seconds: number | null };
export const SCENE_KINDS: { value: SceneKind; label: string; help: string }[] = [
  { value: "BEELD", label: "Foto of video", help: "Uw beeld vult het scherm, met een korte kop erboven." },
  { value: "SPLIT", label: "Presentator met voorbeeld", help: "De presentator vertelt, terwijl het voorbeeld ernaast in beeld staat." },
  { value: "PRESENTATOR", label: "Presentator", help: "De presentator vult het scherm." },
  { value: "TEKST", label: "Tekstkaart", help: "Een korte tekst in uw huiskleur." },
  { value: "SLOT", label: "Afsluiter", help: "Logo, telefoonnummer en website." },
];
export const MOVES: { value: Move; label: string }[] = [{ value: "IN", label: "Rustig inzoomen" }, { value: "UIT", label: "Rustig uitzoomen" }, { value: "LINKS", label: "Naar links bewegen" }, { value: "RECHTS", label: "Naar rechts bewegen" }, { value: "STIL", label: "Stilstaand" }];
export type Transition = "VEEG" | "VERVAAG" | "SCHUIF" | "KNIP";
export const TRANSITIONS: { value: Transition; label: string; help: string; seconds: number }[] = [
  { value: "VEEG", label: "Glasveeg", help: "Een trekker veegt het volgende beeld in, zoals over een raam.", seconds: 0.5 }, { value: "VERVAAG", label: "Vervagen", help: "Beelden lopen rustig in elkaar over.", seconds: 0.4 },
  { value: "SCHUIF", label: "Schuiven", help: "Het volgende beeld schuift in beeld.", seconds: 0.4 }, { value: "KNIP", label: "Direct", help: "Geen overgang.", seconds: 0 },
];
export type VoiceMode = "GEEN" | "OPNAME" | "ELEVENLABS" | "PRESENTATOR";
export type Voice = { mode: VoiceMode; voiceId: string | null };
export type Captions = { on: boolean; style: "WOORD" | "REGEL" };
export type Tone = "DONKER" | "LICHT" | "KLEUR";
export type Look = { transition: Transition; tone: Tone; logo: boolean; music: number; aiLabel: boolean };
export const DEFAULT_LOOK: Look = { transition: "VEEG", tone: "DONKER", logo: true, music: 35, aiLabel: true };
export const DEFAULT_CAPTIONS: Captions = { on: true, style: "WOORD" };
export const VIDEO_STATUS = { CONCEPT: { label: "Concept", tone: "grey" }, WACHT: { label: "In de wachtrij", tone: "blue" }, BEZIG: { label: "Wordt gemaakt", tone: "blue" }, KLAAR: { label: "Te beoordelen", tone: "amber" }, GOED: { label: "Goedgekeurd", tone: "green" }, OUD: { label: "Aangepast na maken", tone: "amber" }, FOUT: { label: "Mislukt", tone: "red" } } as const;
export type VideoStatus = keyof typeof VIDEO_STATUS;

export const words = (s: string) => s.trim().split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w));
export const wordBudget = (seconds: number) => Math.round((seconds - (seconds >= 30 ? 4.5 : seconds > 10 ? 3 : 2)) * WORDS_PER_SECOND);
export type Slot = { id: string; start: number; len: number; voiceAt: number; voiceLen: number };
export type Timeline = { slots: Slot[]; total: number; speed: number; over: number; spoken: number };
const LEAD = 0.25, TAIL = 0.3, MIN = 1.6, frame = (n: number) => Math.round(n * FPS) / FPS;
const FLEX: Record<SceneKind, number> = { BEELD: 1, SPLIT: 1, PRESENTATOR: 0.4, TEKST: 0.8, SLOT: 1.3 };
/** Leestijd als er geen stem is; anders een schatting van de spreektijd. */
export const guess = (s: Scene) => { const n = words(s.say).length; return n ? n / WORDS_PER_SECOND : 0; };
/**
 * Verdeelt de scènes over de gekozen lengte. De video wordt altijd precies zo lang als gekozen.
 * Past de stem niet, dan mag hij hooguit twaalf procent sneller. Is dat niet genoeg, dan is `over` het aantal seconden dat er te veel is.
 */
export function timeline(scenes: Scene[], voice: Record<string, number>, target: number): Timeline {
  const spoken = scenes.map((s) => voice[s.id] ?? guess(s)); const floor = (s: Scene, v: number, sp: number) => Math.max(s.kind === "SLOT" ? 2.2 : MIN, v ? LEAD + v / sp + TAIL : 0, s.seconds ?? 0);
  const need = (sp: number) => scenes.reduce((a, s, i) => a + floor(s, spoken[i], sp), 0); let speed = 1; if (need(1) > target) { speed = MAX_SPEED; for (let x = 1.01; x < MAX_SPEED; x += 0.01) if (need(x) <= target) { speed = x; break; } }
  const base = scenes.map((s, i) => floor(s, spoken[i], speed)); const sum = base.reduce((a, b) => a + b, 0), over = Math.max(0, Math.round((sum - target) * 10) / 10), rest = Math.max(0, target - sum); const flex = scenes.map((s) => (s.seconds ? 0 : FLEX[s.kind])); if (!flex.some(Boolean) && flex.length) flex[flex.length - 1] = 1; const f = flex.reduce((a, b) => a + b, 0) || 1;
  let at = 0, edge = 0; const total = over > 0.05 ? sum : target; const slots = scenes.map((s, i) => { at += base[i] + (rest * flex[i]) / f; const end = i === scenes.length - 1 ? frame(total) : frame(at); const r = { id: s.id, start: edge, len: end - edge, voiceAt: edge + LEAD, voiceLen: spoken[i] / speed }; edge = end; return r; });
  return { slots, total: frame(total), speed: Math.round(speed * 100) / 100, over: over > 0.05 ? over : 0, spoken: spoken.reduce((a, b) => a + b, 0) };
}
/** Bij een gefilmde presentator bepaalt zijn opname waar de scènes wisselen. De afsluiter krijgt de tijd die overblijft. */
export function fixedTimeline(scenes: Scene[], ends: number[], target: number): Timeline {
  let edge = 0; const n = scenes.length; const slots = scenes.map((s, i) => { const end = i === n - 1 ? frame(Math.max(target, (ends[i] ?? edge) + (s.kind === "SLOT" ? 0 : 0.2))) : frame(Math.max(edge + 0.5, ends[i] ?? edge)); const r = { id: s.id, start: edge, len: end - edge, voiceAt: edge, voiceLen: Math.max(0, (ends[i] ?? edge) - edge) }; edge = end; return r; });
  const over = Math.round((edge - target) * 10) / 10; return { slots, total: edge, speed: 1, over: over > 0.05 ? over : 0, spoken: ends[n - 1] ?? 0 };
}

// ── AI-diensten ──
export type VideoProviderKey = "ELEVENLABS" | "RUNWAY" | "KLING" | "GOOGLE" | "HEYGEN";
export type ClipModel = { key: string; provider: "RUNWAY" | "KLING" | "GOOGLE"; label: string; sub: string; perSecond: number; seconds: number[]; /** Kan ook zonder foto, alleen met een beschrijving */ text: boolean; square: boolean; /** Prijs staat vast in de prijslijst; anders een schatting naar boven */ exact: boolean };
/** Prijzen in dollars per seconde volgens de openbare prijslijst van de dienst, nagekeken op 28 december 2026. */
export const CLIP_MODELS: ClipModel[] = [
  { key: "gen4_turbo", provider: "RUNWAY", label: "Runway Gen-4 Turbo", sub: "Snel en voordelig", perSecond: 0.05, seconds: [5, 10], text: false, square: true, exact: true },
  { key: "gen4.5", provider: "RUNWAY", label: "Runway Gen-4.5", sub: "Hoogste kwaliteit van Runway", perSecond: 0.12, seconds: [4, 6, 8, 10], text: true, square: false, exact: true },
  { key: "veo3.1_fast", provider: "RUNWAY", label: "Google Veo 3.1 Fast", sub: "Via uw Runway-account", perSecond: 0.1, seconds: [4, 6, 8], text: true, square: false, exact: true },
  { key: "veo3.1", provider: "RUNWAY", label: "Google Veo 3.1", sub: "Via uw Runway-account", perSecond: 0.2, seconds: [4, 6, 8], text: true, square: false, exact: true },
  { key: "kling3.0_standard", provider: "RUNWAY", label: "Kling 3.0", sub: "Via uw Runway-account", perSecond: 0.09, seconds: [5, 10], text: true, square: true, exact: true },
  { key: "kling-4.0-flash", provider: "KLING", label: "Kling 4.0 Flash", sub: "Rechtstreeks bij Kling", perSecond: 0.094, seconds: [5, 10], text: true, square: true, exact: false },
  { key: "gemini-omni-1.2-flash", provider: "GOOGLE", label: "Google Gemini Omni", sub: "Opvolger van Veo bij Google", perSecond: 0.07, seconds: [4, 6, 8, 10], text: true, square: false, exact: false },
];
export const HEYGEN_PER_SECOND = 0.12;
/** ElevenLabs rekent per teken. Prijs in dollars per 1000 tekens zonder abonnementskorting, dus een schatting naar boven. */
export const VOICE_PER_1000 = 0.1; export const voicePrice = (units: number) => (units / 1000) * VOICE_PER_1000;

// ── AI-foto's ──
export const IMAGE_RATIOS = ["1:1", "4:5", "9:16", "1.91:1"] as const; export type ImageRatio = (typeof IMAGE_RATIOS)[number];
export const IMAGE_RATIO_LABEL: Record<ImageRatio, string> = { "1:1": "Vierkant", "4:5": "Staand", "9:16": "Schermvullend", "1.91:1": "Liggend" };
/** `each`: prijs per foto in dollars. `sizes`: wat de dienst per vorm levert; daarna snijdt het CRM de foto op maat. */
export type ImageModel = { key: string; provider: "RUNWAY" | "GOOGLE"; label: string; sub: string; each: number; exact: boolean; sizes: Record<ImageRatio, string>; size?: string };
const G: Record<ImageRatio, string> = { "1:1": "1:1", "4:5": "4:5", "9:16": "9:16", "1.91:1": "16:9" };
/** Modellen volgens de officiële SDK's van Google en Runway, prijzen volgens hun prijslijst, nagekeken op 29 december 2026. */
export const IMAGE_MODELS: ImageModel[] = [
  { key: "gemini-nano-banana-2.1", provider: "GOOGLE", label: "Nano Banana 2.1", sub: "Scherp genoeg voor advertenties", each: 0.06, exact: false, sizes: G, size: "2K" },
  { key: "gemini-3.1-flash-lite-image", provider: "GOOGLE", label: "Nano Banana 2 Lite", sub: "Snel en voordelig", each: 0.04, exact: false, sizes: G, size: "1K" },
  { key: "nano_banana_2.1", provider: "RUNWAY", label: "Nano Banana 2.1", sub: "Via uw Runway-account", each: 0.06, exact: true, sizes: { "1:1": "2048:2048", "4:5": "1856:2304", "9:16": "1536:2752", "1.91:1": "2752:1536" } },
  { key: "gen4_image", provider: "RUNWAY", label: "Runway Gen-4 Image", sub: "Via uw Runway-account", each: 0.08, exact: true, sizes: { "1:1": "1080:1080", "4:5": "1080:1440", "9:16": "1080:1920", "1.91:1": "1920:1080" } },
];
export const imageModel = (k?: string | null) => IMAGE_MODELS.find((m) => m.key === k);
export const PROVIDER_INFO: Record<VideoProviderKey, { label: string; what: string; need: string; where: string; host: string; setting: string }> = {
  ELEVENLABS: { label: "ElevenLabs", what: "Spreekt het script uit met een stem uit uw eigen account, ook met uw eigen stem.", need: "Een betaald abonnement met API-sleutel. Voor uw eigen stem maakt u die eerst aan in uw ElevenLabs-account.", where: "elevenlabs.io, Developers, API Keys", host: "https://elevenlabs.io/app/developers/api-keys", setting: "vidEleven" },
  HEYGEN: { label: "HeyGen", what: "Laat een AI-presentator het script uitspreken, ook een digitale versie van uzelf.", need: "Een API-sleutel en API-tegoed. API-tegoed staat los van een gewoon HeyGen-abonnement.", where: "app.heygen.com, Settings, API", host: "https://app.heygen.com/settings", setting: "vidHeygen" },
  RUNWAY: { label: "Runway", what: "Maakt foto's en bewegend beeld. Via Runway gebruikt u ook Google Veo, Kling en Nano Banana.", need: "Een ontwikkelaarsaccount met API-sleutel en tegoed. Dit staat los van een gewoon Runway-abonnement.", where: "dev.runwayml.com, API Keys", host: "https://dev.runwayml.com", setting: "vidRunway" },
  KLING: { label: "Kling AI", what: "Maakt van een foto of beschrijving een bewegend beeld.", need: "Een API-sleutel en API-tegoed bij Kling.", where: "kling.ai, API-platform", host: "https://kling.ai/dev", setting: "vidKling" },
  GOOGLE: { label: "Google", what: "Maakt foto's en bewegend beeld, van een beschrijving of een eigen foto.", need: "Een API-sleutel van Google AI Studio met betaling ingeschakeld.", where: "aistudio.google.com, API keys", host: "https://aistudio.google.com/apikey", setting: "vidGoogle" },
};
export const clipModel = (k: string) => CLIP_MODELS.find((m) => m.key === k);
export const usd = (n: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(n);
export const CONSENT = "Ik bevestig dat dit de stem van {naam} is, dat {naam} toestemming heeft gegeven om deze stem met AI na te maken en te gebruiken in reclame voor Clean Schoonmaakbedrijf B.V., en dat deze toestemming op elk moment kan worden ingetrokken.";

// ── Indeling: het voorbeeld in de editor en de video gebruiken dezelfde maten ──
export type Box = { x: number; y: number; w: number; h: number; r: number };
export type Cap = { x: number; y: number; size: number; max: number };
export const sizeOf = (f: VideoFormat) => FORMATS[f] as readonly [number, number];
/** Een scène zonder beeld wordt een tekstkaart, zodat er nooit een leeg vlak in de video staat. */
export const effective = (s: Scene, hasMedia: boolean, hasPresenter: boolean): SceneKind => (s.kind === "SPLIT" && !hasPresenter ? (hasMedia ? "BEELD" : "TEKST") : s.kind === "SPLIT" && !hasMedia ? "PRESENTATOR" : s.kind === "PRESENTATOR" && !hasPresenter ? (hasMedia ? "BEELD" : "TEKST") : s.kind === "BEELD" && !hasMedia ? "TEKST" : s.kind);
/** Vaste indeling per formaat. Op staande video blijven boven en onder vrij voor de knoppen van het platform. */
export function layout(f: VideoFormat, k: SceneKind): { media: Box | null; presenter: Box | null; cap: Cap } {
  const [W, H] = sizeOf(f), full = { x: 0, y: 0, w: W, h: H, r: 0 };
  if (f === "9:16") return { BEELD: { media: full, presenter: null, cap: { x: 540, y: 1360, size: 80, max: 20 } }, PRESENTATOR: { media: null, presenter: full, cap: { x: 540, y: 1360, size: 80, max: 20 } }, SPLIT: { media: { x: 40, y: 268, w: 1000, h: 640, r: 40 }, presenter: { x: 0, y: 1056, w: 1080, h: 864, r: 0 }, cap: { x: 540, y: 1500, size: 76, max: 20 } }, TEKST: { media: null, presenter: null, cap: { x: 540, y: 1440, size: 60, max: 26 } }, SLOT: { media: null, presenter: null, cap: { x: 540, y: 1480, size: 56, max: 28 } } }[k];
  if (f === "1:1") return { BEELD: { media: full, presenter: null, cap: { x: 540, y: 925, size: 64, max: 26 } }, PRESENTATOR: { media: null, presenter: full, cap: { x: 540, y: 925, size: 64, max: 26 } }, SPLIT: { media: { x: 0, y: 0, w: 600, h: 1080, r: 0 }, presenter: { x: 600, y: 0, w: 480, h: 1080, r: 0 }, cap: { x: 540, y: 940, size: 58, max: 28 } }, TEKST: { media: null, presenter: null, cap: { x: 540, y: 965, size: 46, max: 34 } }, SLOT: { media: null, presenter: null, cap: { x: 540, y: 985, size: 42, max: 36 } } }[k];
  return { BEELD: { media: full, presenter: null, cap: { x: 960, y: 950, size: 68, max: 38 } }, PRESENTATOR: { media: null, presenter: full, cap: { x: 960, y: 950, size: 68, max: 38 } }, SPLIT: { media: { x: 64, y: 166, w: 1100, h: 700, r: 32 }, presenter: { x: 1220, y: 0, w: 700, h: 1080, r: 0 }, cap: { x: 1570, y: 930, size: 50, max: 21 } }, TEKST: { media: null, presenter: null, cap: { x: 960, y: 985, size: 50, max: 44 } }, SLOT: { media: null, presenter: null, cap: { x: 960, y: 995, size: 46, max: 46 } } }[k];
}
export type Word = { w: string; s: number; e: number };
/** Knipt de gesproken woorden in korte regels voor in beeld. */
export function groups(ws: Word[], max: number): Word[][] { const out: Word[][] = []; for (const w of ws) { const g = out.at(-1), len = g?.reduce((a, x) => a + x.w.length + 1, 0) ?? 0; if (g && len + w.w.length <= max && w.s - g.at(-1)!.e < 0.7 && !/[.!?:]$/.test(g.at(-1)!.w)) g.push(w); else out.push([w]); } for (let i = out.length - 1; i > 0; i--) { const t = out[i].map((x) => x.w).join(" "), p = out[i - 1]; if (t.length <= 3 && !/[.!?]$/.test(p.at(-1)!.w) && p.length > 1) out[i].unshift(p.pop()!); } return out; }
/** Lettergrootte van een ondertitelregel in de maat van het ondertitelbestand; in gewone pixels is dat maal 0,642. */
export const capSize = (f: VideoFormat, k: Cap, len: number) => Math.round(Math.min(k.size * 1.34, ((f === "9:16" ? 960 : f === "1:1" ? 980 : k.max < 24 ? 640 : 1700) / Math.max(1, len)) * 2.75));
