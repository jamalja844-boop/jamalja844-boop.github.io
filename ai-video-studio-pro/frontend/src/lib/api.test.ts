import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, fmtDuration, fmtUsd, mediaUrl, setApiBase, setToken } from "./api";
import { costLabel } from "../components/PipelinePicker";
import type { AIModel } from "./types";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  setToken(null);
});

describe("formatting", () => {
  it("formats durations without rolling over to 60 seconds", () => {
    expect(fmtDuration(30)).toBe("30 s");
    expect(fmtDuration(59.6)).toBe("1:00 min");
    expect(fmtDuration(119.7)).toBe("2:00 min");
    expect(fmtDuration(900)).toBe("15:00 min");
  });
  it("formats money", () => {
    expect(fmtUsd(1.5)).toBe("$1.50");
  });
  it("labels model cost", () => {
    expect(costLabel({ cost_per_unit: 0, cost_unit: "second" } as AIModel)).toBe("gratis");
    expect(costLabel({ cost_per_unit: 0.1, cost_unit: "second" } as AIModel)).toBe("$0.10 per seconde");
  });
});

describe("api client", () => {
  it("prefixes media urls with the configured server", () => {
    setApiBase("https://studio.example.com/");
    expect(mediaUrl("/api/files/x.mp4")).toBe("https://studio.example.com/api/files/x.mp4");
    expect(mediaUrl(null)).toBeUndefined();
  });

  it("sends the token and JSON body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    setToken("abc");
    await expect(api("/api/x", { body: { a: 1 } })).resolves.toEqual({ ok: true });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer abc");
    expect(init.body).toBe('{"a":1}');
  });

  it("surfaces FastAPI error details and logs out on 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "Sessie verlopen" }), { status: 401 })));
    const onLogout = vi.fn();
    window.addEventListener("avs:logout", onLogout);
    setToken("abc");
    const err = (await api("/api/x").catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(err.message).toBe("Sessie verlopen");
    expect(onLogout).toHaveBeenCalled();
    expect(localStorage.getItem("avs.token")).toBeNull();
  });

  it("joins validation errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: [{ msg: "a" }, { msg: "b" }] }), { status: 422 })));
    await expect(api("/api/x")).rejects.toThrow("a; b");
  });
});
