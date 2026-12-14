import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig, Easing } from "remotion";

// Geanimeerd bedrijfslogo: lijnen tekenen zich, vulling en naam verschijnen
export const LogoReveal: React.FC<{ name: string; color: string }> = ({ name, color }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const draw = interpolate(f, [0, 1.2 * fps], [1, 0], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  const fill = interpolate(f, [1.0 * fps, 1.5 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pop = spring({ frame: f, fps, config: { damping: 14 } });
  const nameIn = spring({ frame: f - 1.3 * fps, fps, config: { damping: 200 } });
  const L = 600;
  return (
    <AbsoluteFill style={{ backgroundColor: "#0b0d12", justifyContent: "center", alignItems: "center", gap: 40, fontFamily: "Inter, 'Noto Sans', Arial, sans-serif" }}>
      <svg width={300} height={300} viewBox="0 0 200 200" style={{ transform: `scale(${0.7 + 0.3 * pop}) rotate(${(1 - pop) * -40}deg)` }}>
        <circle cx={100} cy={100} r={84} fill="none" stroke={color} strokeWidth={10} strokeDasharray={L} strokeDashoffset={L * draw} strokeLinecap="round" />
        <path d="M55 135 L90 70 L112 110 L127 88 L150 135 Z" fill={color} fillOpacity={fill} stroke={color} strokeWidth={8}
          strokeDasharray={L} strokeDashoffset={L * draw} strokeLinejoin="round" />
      </svg>
      <div style={{ color: "white", fontSize: 84, fontWeight: 800, letterSpacing: "-0.02em", opacity: nameIn, transform: `translateY(${(1 - nameIn) * 30}px)` }}>{name}</div>
    </AbsoluteFill>
  );
};
