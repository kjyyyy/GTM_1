import { describe, expect, it } from "vitest";
import { createEngine, createRegistry, SignalReport } from "../src/index";
import { fakeInterpreter, fakeSource, makeSignal, TARGET } from "./helpers";

describe("SignalReport invariant", () => {
  it("every report the engine produces parses as SignalReport", async () => {
    const engine = createEngine({
      registry: createRegistry({
        sources: [fakeSource({ name: "alpha" }), fakeSource({ name: "beta" })],
        interpreters: [
          fakeInterpreter({
            signals: [makeSignal()],
            techStack: [
              {
                name: "HubSpot",
                category: "crm",
                confidence: 0.95,
                detectedVia: "script",
              },
            ],
          }),
        ],
      }),
    });

    const report = await engine.analyze(TARGET);
    expect(() => SignalReport.parse(report)).not.toThrow();
  });

  it("produces a schema-valid (empty) report even when all sources fail", async () => {
    const engine = createEngine({
      registry: createRegistry({
        sources: [fakeSource({ name: "broken", reject: new Error("nope") })],
        interpreters: [fakeInterpreter({ signals: [makeSignal()] })],
      }),
    });

    const report = await engine.analyze(TARGET);
    expect(() => SignalReport.parse(report)).not.toThrow();
    expect(report.signals).toHaveLength(0);
    expect(report.errors).toHaveLength(1);
  });
});
