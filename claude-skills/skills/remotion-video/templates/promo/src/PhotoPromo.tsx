import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { Captions, type Cue } from "./components/Captions";

export type PromoProps = {
  images: string[];
  eyebrow: string;
  headline: string;
  cta: string;
  brandColor: string;
  durationInSeconds: number;
  music: string | null;
  voiceover: string | null;
  captions: Cue[];
};

const MOVES = [
  { from: 1.18, to: 1.0, x: [0, -2] },
  { from: 1.0, to: 1.15, x: [-2, 2] },
  { from: 1.12, to: 1.0, x: [2, 0] },
  { from: 1.0, to: 1.18, x: [0, 2] },
];

// Lokale fotoanimatie: camerabeweging (zoom + pan), géén generatieve AI
const KenBurns: React.FC<{ src: string; index: number; frames: number }> = ({ src, index, frames }) => {
  const f = useCurrentFrame();
  const m = MOVES[index % MOVES.length];
  const p = interpolate(f, [0, frames], [0, 1], { extrapolateRight: "clamp" });
  const eased = p * p * (3 - 2 * p);
  const scale = m.from + (m.to - m.from) * eased;
  const x = m.x[0] + (m.x[1] - m.x[0]) * eased;
  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#000" }}>
      <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale}) translateX(${x}%)` }} />
    </AbsoluteFill>
  );
};

const Headline: React.FC<{ eyebrow: string; text: string; color: string }> = ({ eyebrow, text, color }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const vertical = height > width;
  const words = text.split(" ");
  const out = interpolate(f, [3.2 * fps, 3.7 * fps], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ justifyContent: "center", padding: vertical ? "0 8%" : "0 9%", opacity: out,
      background: "linear-gradient(90deg, rgba(0,0,0,.75), rgba(0,0,0,0) 70%)" }}>
      <div style={{ color, fontSize: width * 0.018 * (vertical ? 1.8 : 1), letterSpacing: "0.3em", fontWeight: 700, textTransform: "uppercase",
        opacity: interpolate(f, [5, 20], [0, 1], { extrapolateRight: "clamp" }) }}>{eyebrow}</div>
      <div style={{ color: "white", fontWeight: 800, lineHeight: 1, letterSpacing: "-0.03em", marginTop: 20,
        fontSize: width * (vertical ? 0.11 : 0.065), maxWidth: vertical ? "100%" : "60%" }}>
        {words.map((w, i) => {
          const s = spring({ frame: f - 10 - i * 4, fps, config: { damping: 200 } });
          return <span key={i} style={{ display: "inline-block", marginRight: "0.25em", transform: `translateY(${(1 - s) * 60}px)`, opacity: s }}>{w}</span>;
        })}
      </div>
    </AbsoluteFill>
  );
};

const CallToAction: React.FC<{ text: string; color: string }> = ({ text, color }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const s = spring({ frame: f, fps, config: { damping: 12, mass: 0.6 } });
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: height * (height > width ? 0.16 : 0.1) }}>
      <div style={{ background: color, color: "#111", fontWeight: 800, borderRadius: 999, padding: "0.6em 1.4em",
        fontSize: Math.min(width, height) * 0.045, transform: `scale(${s})`, boxShadow: "0 20px 60px rgba(0,0,0,.4)" }}>{text}</div>
    </AbsoluteFill>
  );
};

export const PhotoPromo: React.FC<PromoProps> = (props) => {
  const { fps, durationInFrames } = useVideoConfig();
  const T = Math.round(0.6 * fps); // overgangsduur
  const n = Math.max(1, props.images.length);
  const per = Math.round((durationInFrames + T * (n - 1)) / n);
  return (
    <AbsoluteFill style={{ fontFamily: "Inter, 'Noto Sans', Helvetica, Arial, sans-serif", backgroundColor: "#000" }}>
      <TransitionSeries>
        {props.images.map((src, i) => (
          <React.Fragment key={src + i}>
            <TransitionSeries.Sequence durationInFrames={per}>
              <KenBurns src={src} index={i} frames={per} />
            </TransitionSeries.Sequence>
            {i < n - 1 && (
              <TransitionSeries.Transition presentation={i % 2 ? slide({ direction: "from-right" }) : fade()} timing={linearTiming({ durationInFrames: T })} />
            )}
          </React.Fragment>
        ))}
      </TransitionSeries>
      <Sequence durationInFrames={4 * fps}><Headline eyebrow={props.eyebrow} text={props.headline} color={props.brandColor} /></Sequence>
      <Sequence from={durationInFrames - Math.round(3.5 * fps)}><CallToAction text={props.cta} color={props.brandColor} /></Sequence>
      {props.captions.length > 0 && <Captions cues={props.captions} />}
      {props.music && <Audio src={staticFile(props.music)} volume={(f) => interpolate(f, [0, fps, durationInFrames - 2 * fps, durationInFrames], [0, props.voiceover ? 0.18 : 0.6, props.voiceover ? 0.18 : 0.6, 0], { extrapolateRight: "clamp" })} />}
      {props.voiceover && <Audio src={staticFile(props.voiceover)} />}
    </AbsoluteFill>
  );
};
