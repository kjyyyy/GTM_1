import type { Engine } from "@signal-engine/core";
import { Target } from "@signal-engine/core";
import type { RateLimiter } from "./ratelimit";

export interface AnalyzeDeps {
  engine: Engine;
  isAuthorized(req: Request): boolean;
  rateLimiter: RateLimiter;
  rateLimitKey(req: Request): string;
}

/**
 * Build the POST /api/analyze handler. Flow (BUILD.md 2.1 / 2.7):
 *   auth -> rate limit -> validate body -> engine.analyze -> SignalReport.
 * The handler only ever calls the engine; it never touches a data source.
 * Partial source failures are 200 with errors[]; only true bugs become 500.
 */
export function createAnalyzeHandler(deps: AnalyzeDeps): (req: Request) => Promise<Response> {
  return async function POST(req: Request): Promise<Response> {
    if (!deps.isAuthorized(req)) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }

    const limit = await deps.rateLimiter.check(deps.rateLimitKey(req));
    if (!limit.ok) {
      return Response.json(
        { error: "rate_limited", retryAfter: limit.retryAfter },
        { status: 429, headers: { "retry-after": String(limit.retryAfter) } },
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      body = undefined;
    }

    const parsed = Target.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_request", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    try {
      const report = await deps.engine.analyze(parsed.data);
      return Response.json(report, { status: 200 });
    } catch {
      // Engine should not throw for partial failures; a throw here is a true bug.
      return Response.json({ error: "internal" }, { status: 500 });
    }
  };
}
