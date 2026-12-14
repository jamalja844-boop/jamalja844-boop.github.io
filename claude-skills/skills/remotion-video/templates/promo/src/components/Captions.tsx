import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

// Cues uit whisperx-subtitles (transcribe.py --formats json -> cues[]): { start, end, lines }
export type Cue = { start: number; end: number; lines: string[] };

const RTL = /[֐-ࣿ]/;

export const Captions: React.FC<{ cues: Cue[] }> = ({ cues }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = f / fps;
  const cue = cues.find((c) => t >= c.start && t <= c.end);
  if (!cue) return null;
  const vertical = height > width;
  const rtl = RTL.test(cue.lines.join(" "));
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: height * (vertical ? 0.3 : 0.07) }}>
      <div dir={rtl ? "rtl" : "ltr"} style={{ textAlign: "center", color: "white", fontWeight: 700, lineHeight: 1.25,
        fontSize: Math.min(width, height) * (vertical ? 0.055 : 0.042), textShadow: "0 0 6px #000, 0 2px 4px #000",
        fontFamily: rtl ? "'Noto Naskh Arabic', 'Noto Sans Arabic', sans-serif" : undefined, maxWidth: "86%" }}>
        {cue.lines.map((l, i) => <div key={i}>{l}</div>)}
      </div>
    </AbsoluteFill>
  );
};
