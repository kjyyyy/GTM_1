import { describe, expect, it, vi } from "vitest";
import {
  type Cache,
  createEngine,
  createRegistry,
  type SignalReport,
} from "../src/index";
import {
  fakeInterpreter,
  fakeSource,
  makeRecord,
  makeSignal,
  TARGET,
} from "./helpers";

describe("engine.analyze", () => {
  it("returns a schema-valid report from a fake source", async () => {
    const engine = createEngine({
      registry: createRegistry({
        sources: [fakeSource({ name: "alpha" })],
        interpreters: [fakeInterpreter({ signals: [makeSignal()] })],
      }),
    });

    const report = await engine.analyze(TARGET);

    expect(report.target.domain).toBe("acme.com");
    expect(report.signals).toHaveLength(1);
    expect(report.errors).toHaveLength(0);
    expect(report.generatedAt).toMatch(/\dT\d/);
  });

  it("returns a partial report (errors[] fatal:false) when one source rejects", async () => {
    const engine = createEngine({
      registry: createRegistry({
        sources: [
          fakeSource({ name: "good" }),
          fakeSource({ name: "bad", reject: new Error("boom") }),
        ],
        interpreters: [fakeInterpreter({ signals: [makeSignal()] })],
      }),
    });

    const report = await engine.analyze(TARGET);

    expect(report.signals).toHaveLength(1);
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0]).toMatchObject({ connector: "bad", fatal: false });
    expect(report.errors[0]?.message).toContain("boom");
  });

  it("runs sources in parallel (max concurrency >= source count)", async () => {
    let active = 0;
    let maxActive = 0;
    const gate = async (): Promise<void> => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 25));
      active -= 1;
    };

    const engine = createEngine({
      registry: createRegistry({
        sources: [
          fakeSource({ name: "a", onCollect: gate }),
          fakeSource({ name: "b", onCollect: gate }),
          fakeSource({ name: "c", onCollect: gate }),
        ],
        interpreters: [fakeInterpreter({ signals: [makeSignal()] })],
      }),
    });

    await engine.analyze(TARGET);
    expect(maxActive).toBe(3);
  });

  it("clamps confidence to [0,1] and drops signals below the taxonomy minimum", async () => {
    const engine = createEngine({
      registry: createRegistry({
        sources: [fakeSource({ name: "alpha" })],
        interpreters: [
          fakeInterpreter({
            signals: [
              makeSignal({ confidence: 1.7 }), // clamped to 1 -> kept
              makeSignal({ confidence: 0.1 }), // below gtm_team_buildout min (0.6) -> dropped
            ],
          }),
        ],
      }),
    });

    const report = await engine.analyze(TARGET);
    expect(report.signals).toHaveLength(1);
    expect(report.signals[0]?.confidence).toBe(1);
  });

  it("times out a slow source without failing the whole run", async () => {
    const engine = createEngine({
      sourceTimeoutMs: 20,
      registry: createRegistry({
        sources: [
          fakeSource({
            name: "slow",
            onCollect: () => new Promise((r) => setTimeout(r, 200)),
          }),
        ],
        interpreters: [fakeInterpreter({ signals: [makeSignal()] })],
      }),
    });

    const report = await engine.analyze(TARGET);
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0]).toMatchObject({ connector: "slow", fatal: false });
    expect(report.errors[0]?.message).toContain("timed out");
  });

  it("returns the cached report without re-running sources on a hit", async () => {
    const cachedReport: SignalReport = {
      target: TARGET,
      generatedAt: "2026-01-01T00:00:00.000Z",
      signals: [],
      techStack: [],
      errors: [],
    };
    const cache: Cache = {
      get: vi.fn().mockResolvedValue(cachedReport),
      set: vi.fn().mockResolvedValue(undefined),
    };
    const collect = vi.fn().mockResolvedValue([makeRecord()]);
    const engine = createEngine({
      cache,
      registry: createRegistry({
        sources: [{ name: "alpha", kind: "ats", collect }],
        interpreters: [fakeInterpreter({ signals: [makeSignal()] })],
      }),
    });

    const report = await engine.analyze(TARGET);

    expect(report).toBe(cachedReport);
    expect(collect).not.toHaveBeenCalled();
    expect(cache.get).toHaveBeenCalledWith("analyze:acme.com");
  });
});
