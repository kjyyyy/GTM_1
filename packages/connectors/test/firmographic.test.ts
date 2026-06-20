import { describe, expect, it } from "vitest";
import { createEngine, createRegistry, type Target } from "@signal-engine/core";
import { firmographicStub } from "../src/index";
import { ctxWith } from "./helpers";

const TARGET: Target = { domain: "acme.com" };
const noFetch: typeof fetch = () => Promise.reject(new Error("stub must not fetch"));

describe("firmographic stub", () => {
  it("returns [] when unconfigured", async () => {
    const records = await firmographicStub.collect(TARGET, ctxWith(noFetch));
    expect(records).toEqual([]);
  });

  it("returns [] even when a key is present (no real provider call in v1)", async () => {
    const records = await firmographicStub.collect(
      TARGET,
      ctxWith(noFetch, { env: { FIRMOGRAPHIC_API_KEY: "byo-key" } }),
    );
    expect(records).toEqual([]);
  });

  it("integrates into the engine without changing output", async () => {
    const engine = createEngine({
      registry: createRegistry({
        sources: [firmographicStub],
        interpreters: [],
      }),
      fetch: noFetch,
    });

    const report = await engine.analyze(TARGET);
    expect(report.signals).toEqual([]);
    expect(report.techStack).toEqual([]);
    expect(report.errors).toEqual([]);
  });
});
