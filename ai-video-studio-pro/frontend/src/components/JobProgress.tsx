import { useEffect, useState } from "react";
import { fmtDuration } from "../lib/api";
import type { Job } from "../lib/types";
import { Progress } from "./ui";

/** Seconds still to go, from how long the job has run and how far it got; falls back to past runs. */
export function remainingSeconds(job: Job, now: number): number | null {
  if (job.status !== "running" || !job.started_at) return null;
  const elapsed = (now - Date.parse(job.started_at)) / 1000;
  if (job.progress >= 0.08 && elapsed > 5) return Math.max(0, elapsed / job.progress - elapsed);
  if (job.typical_seconds) return Math.max(0, job.typical_seconds - elapsed);
  return null;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export default function JobProgress({ job }: { job: Job }) {
  const waiting = job.status === "queued";
  const running = job.status === "running";
  const now = useNow(waiting || running);
  const elapsed = job.started_at ? (now - Date.parse(job.started_at)) / 1000 : 0;
  const left = remainingSeconds(job, now);
  const retryAt = job.run_after && Date.parse(job.run_after) > now ? new Date(job.run_after) : null;
  const noWorker = waiting && job.workers_online === 0;
  const logs = job.recent_logs ?? [];

  return (
    <div className="space-y-2">
      {running && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-base font-semibold">Bezig: {job.step || "starten"}</span>
            <span className="text-sm tabular-nums text-muted">
              {Math.round(job.progress * 100)}% · {fmtDuration(elapsed)} bezig
              {left !== null && <> · nog ongeveer {fmtDuration(Math.max(left, 1))}</>}
            </span>
          </div>
          <Progress value={job.progress} working />
        </>
      )}
      {waiting && !noWorker && (
        <>
          <p className="text-sm">
            {retryAt
              ? `Er ging iets mis; nieuwe poging om ${retryAt.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}.`
              : job.queue_position && job.queue_position > 1
                ? `Wacht op zijn beurt: plek ${job.queue_position} in de wachtrij.`
                : "Start zo: de worker pakt deze taak binnen enkele seconden op."}
          </p>
          <Progress value={0} working />
        </>
      )}
      {noWorker && (
        <div className="rounded border border-fail/40 bg-fail/10 p-3 text-sm">
          <p className="font-semibold text-fail">Deze taak start niet: er draait geen worker.</p>
          <p className="mt-1 text-muted">
            De worker is het onderdeel dat video's maakt. Start hem in PowerShell in de map van de studio met{" "}
            <code className="rounded bg-ink px-1">docker compose up -d worker</code>. Blijft deze melding staan, bekijk dan
            de fout met <code className="rounded bg-ink px-1">docker compose logs --tail 50 worker</code>.
          </p>
        </div>
      )}
      {logs.length > 0 && (waiting || running) && (
        <ol className="max-h-32 space-y-0.5 overflow-y-auto font-mono text-xs text-muted" aria-live="polite">
          {logs.map((l, i) => (
            <li key={i} className={l.level === "error" ? "text-fail" : l.level === "warning" ? "text-tally" : ""}>
              {new Date(l.ts).toLocaleTimeString("nl-NL")} {l.message}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
