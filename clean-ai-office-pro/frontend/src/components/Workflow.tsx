"use client";
import { Badge } from "./ui";

const NAMES: Record<string, string> = {
  klantenservice: "Klantenservice", offerte: "Offerte", planner: "Planner", projectmanager: "Projectmanager",
  administratie: "Administratie", directie: "Directieassistent", directeur: "U (directeur)", hr: "HR", kwaliteit: "Kwaliteit",
  sales: "Sales", marketing: "Marketing", debiteuren: "Debiteuren", facturatie: "Facturatie", it: "IT",
};

export default function Workflow({ wf }: { wf: any }) {
  return (
    <div className="card" style={{ marginBottom: 10 }}>
      <div className="row" style={{ marginBottom: 8 }}>
        <b>{wf.title}</b>
        <Badge s={wf.status} />
        <span className="small muted" style={{ marginLeft: "auto" }}>#{wf.id}</span>
      </div>
      <div className="steps">
        {wf.steps.map((s: any, i: number) => (
          <div key={i} className={`step ${s.status}`} title={s.resultaat || ""}>
            <b>{i + 1}. {NAMES[s.agent] || s.agent}</b>
            <div>{s.titel}</div>
            {s.resultaat && <div className="muted" style={{ marginTop: 4 }}>{s.resultaat.slice(0, 120)}</div>}
            {s.data?.approval_id && s.status === "wachtend" && <a href="/goedkeuringen">→ Goedkeuren</a>}
          </div>
        ))}
      </div>
    </div>
  );
}
