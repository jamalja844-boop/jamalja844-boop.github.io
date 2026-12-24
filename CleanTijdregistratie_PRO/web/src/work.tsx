// Werklijst: wat er per locatie moet gebeuren en wat er is gedaan. "Sanitair: Toiletten reinigen" valt onder het kopje Sanitair.
import React from "react";
import { t } from "./common/i18n";
import { Badge } from "./common/ui";

export const STANDARD_WORK = [
  "Werkplekken: Prullenbakken legen", "Werkplekken: Bureaus en tafels afnemen", "Werkplekken: Deurklinken en schakelaars reinigen",
  "Sanitair: Toiletten en urinoirs reinigen", "Sanitair: Wastafels, kranen en spiegels reinigen", "Sanitair: Toiletpapier, zeep en handdoeken aanvullen",
  "Keuken en pantry: Aanrecht en spoelbak reinigen", "Keuken en pantry: Buitenkant van apparaten afnemen",
  "Vloeren: Stofzuigen", "Vloeren: Dweilen", "Afsluiten: Ramen dicht en lichten uit", "Afsluiten: Deuren op slot",
];

function groups(items: string[]): [string, string[]][] {
  const g = new Map<string, string[]>();
  for (const i of items) { const k = i.includes(": ") ? i.split(": ")[0] : ""; g.set(k, [...(g.get(k) || []), i]); }
  return [...g];
}

export function WorkList({ items, done, onToggle }: { items: string[]; done: Record<string, boolean>; onToggle?: (item: string) => void }) {
  return (
    <div className="work">
      {groups(items).map(([g, list]) => (
        <div key={g} role="group" aria-label={g || t("worklist")}>
          {g && <div className="work-group">{g}<span>{list.filter((i) => done[i]).length}/{list.length}</span></div>}
          {list.map((i) => (
            <label key={i} className={`work-item ${done[i] ? "done" : ""} ${onToggle ? "" : "fixed"}`}>
              <input type="checkbox" checked={!!done[i]} disabled={!onToggle} onChange={() => onToggle?.(i)} />
              <span>{g ? i.slice(g.length + 2) : i}</span>
              {!onToggle && !done[i] && <Badge color="amber">{t("not_done")}</Badge>}
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

export function WorkBadge({ done, total }: { done: number; total: number }) {
  return total ? <Badge color={done === total ? "green" : "amber"}>✓ {done}/{total}</Badge> : null;
}

export function WorkRing({ done, total }: { done: number; total: number }) {
  const c = 2 * Math.PI * 20;
  return (
    <svg className="ring" viewBox="0 0 48 48" role="img" aria-label={`${done} / ${total} ${t("done")}`}>
      <circle cx="24" cy="24" r="20" /><circle className="fill" cx="24" cy="24" r="20" strokeDasharray={c} strokeDashoffset={c * (1 - done / Math.max(1, total))} />
      <text x="24" y="28.5" textAnchor="middle">{done}/{total}</text>
    </svg>
  );
}
