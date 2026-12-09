import { describe, expect, it } from "vitest";
import { remainingSeconds } from "./JobProgress";
import type { Job } from "../lib/types";

const base = { status: "running", progress: 0, started_at: "2026-01-01T00:00:00Z", typical_seconds: null } as unknown as Job;
const t0 = Date.parse("2026-01-01T00:00:00Z");

describe("remainingSeconds", () => {
  it("extrapolates from progress", () => {
    expect(remainingSeconds({ ...base, progress: 0.25 }, t0 + 60_000)).toBeCloseTo(180);
  });
  it("uses past runs before there is enough progress", () => {
    expect(remainingSeconds({ ...base, progress: 0.02, typical_seconds: 300 }, t0 + 60_000)).toBeCloseTo(240);
  });
  it("is unknown without progress or history, and for queued jobs", () => {
    expect(remainingSeconds(base, t0 + 60_000)).toBeNull();
    expect(remainingSeconds({ ...base, status: "queued", progress: 0.5 }, t0 + 60_000)).toBeNull();
  });
});
