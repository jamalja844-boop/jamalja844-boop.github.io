// Eigen, gegenereerde illustratie-avatars per AI-medewerker (geen externe afbeeldingen).
const LOOKS: Record<string, { skin: string; hair: string; style: number; glasses?: boolean }> = {
  directie: { skin: "#f1c7a5", hair: "#3b2a20", style: 1, glasses: true },
  planner: { skin: "#e8b48e", hair: "#1f1a17", style: 0 },
  hr: { skin: "#c98e66", hair: "#2b1d14", style: 2 },
  offerte: { skin: "#f3d0b5", hair: "#8a5a2b", style: 0, glasses: true },
  klantenservice: { skin: "#a86f4c", hair: "#140f0c", style: 3 },
  administratie: { skin: "#f0c9ab", hair: "#c48a3f", style: 2 },
  kwaliteit: { skin: "#d9a27c", hair: "#2a201a", style: 4 },
  sales: { skin: "#eec1a0", hair: "#5a2e1a", style: 1 },
  marketing: { skin: "#b9805b", hair: "#1d1410", style: 3, glasses: true },
  debiteuren: { skin: "#f5d6bf", hair: "#6b4a2e", style: 4 },
  projectmanager: { skin: "#8d5a3c", hair: "#0f0b09", style: 2 },
  facturatie: { skin: "#e6b998", hair: "#4a2f1d", style: 2, glasses: true },
  it: { skin: "#e2ad87", hair: "#3a3a3a", style: 0, glasses: true },
};
const ICONS: Record<string, string> = {
  directie: "💼", planner: "📅", hr: "👥", offerte: "📄", klantenservice: "💬", administratie: "🧾",
  kwaliteit: "✅", sales: "📈", marketing: "📣", debiteuren: "💶", projectmanager: "🗺️", it: "🖥️", facturatie: "🧮",
};

export function Avatar({ k, color, size = 48, status }: { k: string; color: string; size?: number; status?: string }) {
  const l = LOOKS[k] || { skin: "#e8b48e", hair: "#333", style: 0 };
  const hair = [
    <path key="h" d="M30 38c0-14 9-22 20-22s20 8 20 22c-3-6-10-10-20-10s-17 4-20 10z" fill={l.hair} />,
    <path key="h" d="M28 42c0-16 10-26 22-26s22 10 22 26l-4-2c-2-8-8-14-18-14s-16 6-18 14z" fill={l.hair} />,
    <g key="h"><path d="M27 46c0-18 10-30 23-30s23 12 23 30v22h-8V44c-3-8-8-12-15-12s-12 4-15 12v24h-8z" fill={l.hair} /></g>,
    <g key="h"><circle cx="50" cy="30" r="17" fill={l.hair} /><circle cx="36" cy="36" r="8" fill={l.hair} /><circle cx="64" cy="36" r="8" fill={l.hair} /></g>,
    <path key="h" d="M31 40c0-13 8-22 19-22 8 0 14 4 17 10l3-4 2 14c-4-6-12-9-22-9-9 0-15 4-19 11z" fill={l.hair} />,
  ][l.style % 5];
  return (
    <span style={{ position: "relative", display: "inline-block", width: size, height: size, flex: "none" }}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
        <defs>
          <clipPath id={`c-${k}`}><circle cx="50" cy="50" r="50" /></clipPath>
        </defs>
        <g clipPath={`url(#c-${k})`}>
          <rect width="100" height="100" fill={color} />
          <circle cx="50" cy="50" r="50" fill="#fff" opacity=".12" />
          <path d="M18 100c2-20 15-30 32-30s30 10 32 30z" fill="#fff" opacity=".9" />
          <path d="M42 72l8 10 8-10" fill={color} opacity=".8" />
          <rect x="44" y="58" width="12" height="12" rx="4" fill={l.skin} />
          <ellipse cx="50" cy="44" rx="17" ry="19" fill={l.skin} />
          {hair}
          <circle cx="43" cy="46" r="2" fill="#2a1d15" />
          <circle cx="57" cy="46" r="2" fill="#2a1d15" />
          <path d="M44 54c3 3 9 3 12 0" stroke="#7a3b2a" strokeWidth="2" fill="none" strokeLinecap="round" />
          {l.glasses && (
            <g stroke="#222" strokeWidth="1.6" fill="none">
              <circle cx="43" cy="46" r="5" />
              <circle cx="57" cy="46" r="5" />
              <path d="M48 46h4" />
            </g>
          )}
        </g>
      </svg>
      <span style={{ position: "absolute", right: -4, bottom: -4, fontSize: size * 0.32, lineHeight: 1, background: "var(--card)", borderRadius: "50%", padding: 2 }}>
        {ICONS[k] || "🤖"}
      </span>
      {status && (
        <span className={`dot st-${status}`} style={{ position: "absolute", left: 0, top: 0, border: "2px solid var(--card)", width: size * 0.24, height: size * 0.24 }} />
      )}
    </span>
  );
}
