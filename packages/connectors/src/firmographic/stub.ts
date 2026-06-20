import type { RawRecord, Source, SourceContext, Target } from "@signal-engine/core";

/**
 * Firmographic connector STUB — interface boundary ONLY.
 *
 * v1 does NOT do real firmographic scraping or resell a paid data provider
 * (see .cursor/rules/60-scope-guard.mdc). This documents where a licensed
 * firmographic source would plug in: bring your own key via FIRMOGRAPHIC_API_KEY
 * and implement `collect()` against your provider. It returns [] when
 * unconfigured so the engine runs identically with the stub registered.
 */
export const firmographicStub: Source = {
  name: "firmographic",
  kind: "firmographic",
  collect(_target: Target, ctx: SourceContext): Promise<RawRecord[]> {
    const apiKey = ctx.env.FIRMOGRAPHIC_API_KEY;
    if (!apiKey) return Promise.resolve([]);
    // Boundary intentionally returns []: no real provider call ships in v1.
    return Promise.resolve([]);
  },
};
