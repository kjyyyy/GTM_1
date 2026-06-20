import type { Engine } from "@signal-engine/core";
import { Target } from "@signal-engine/core";
import type { RateLimiter } from "./ratelimit";

// Public, keyless demo proxy. The server holds the engine (and its LLM key); the
// browser/widget never sees a secret. Abuse is bounded by per-IP rate limiting and
// the engine's cache. CORS is enabled so the embeddable widget can call it from
// any allowed origin.
export interface DemoDeps {
  engine: Engine;
  rateLimiter: RateLimiter;
  rateLimitKey(req: Request): string;
  /** Allowed widget origins. ["*"] opens the demo to any origin. */
  allowedOrigins: string[];
}

export interface DemoHandlers {
  POST(req: Request): Promise<Response>;
  OPTIONS(req: Request): Response;
}

function resolveAllowOrigin(origin: string | null, allowed: string[]): string | null {
  if (allowed.includes("*")) return origin ?? "*";
  if (origin && allowed.includes(origin)) return origin;
  return null;
}

function corsHeaders(allowOrigin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
  if (allowOrigin) headers["access-control-allow-origin"] = allowOrigin;
  return headers;
}

export function createDemoHandler(deps: DemoDeps): DemoHandlers {
  function OPTIONS(req: Request): Response {
    const allowOrigin = resolveAllowOrigin(req.headers.get("origin"), deps.allowedOrigins);
    return new Response(null, { status: 204, headers: corsHeaders(allowOrigin) });
  }

  async function POST(req: Request): Promise<Response> {
    const origin = req.headers.get("origin");
    const allowOrigin = resolveAllowOrigin(origin, deps.allowedOrigins);
    const cors = corsHeaders(allowOrigin);

    // Block browser calls from origins not on the allowlist.
    if (origin !== null && allowOrigin === null) {
      return Response.json({ error: "origin_not_allowed" }, { status: 403, headers: cors });
    }

    const limit = await deps.rateLimiter.check(deps.rateLimitKey(req));
    if (!limit.ok) {
      return Response.json(
        { error: "rate_limited", retryAfter: limit.retryAfter },
        { status: 429, headers: { ...cors, "retry-after": String(limit.retryAfter) } },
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
        { status: 400, headers: cors },
      );
    }

    try {
      const report = await deps.engine.analyze(parsed.data);
      return Response.json(report, { status: 200, headers: cors });
    } catch {
      return Response.json({ error: "internal" }, { status: 500, headers: cors });
    }
  }

  return { POST, OPTIONS };
}
