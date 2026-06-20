import { describe, expect, it } from "vitest";
import { type Engine, SignalReport, type Target } from "@signal-engine/core";
import { createAuthorizer } from "../lib/auth";
import { createAnalyzeHandler } from "../lib/handler";
import { InMemoryRateLimiter } from "../lib/ratelimit";
import { GET as healthGET } from "../app/api/health/route";

function reportFor(target: Target): SignalReport {
  return {
    target,
    generatedAt: new Date().toISOString(),
    signals: [],
    techStack: [],
    errors: [],
  };
}

const engine: Engine = {
  analyze: (target) => Promise.resolve(reportFor(target)),
};

function makeHandler(limit = 10): (req: Request) => Promise<Response> {
  return createAnalyzeHandler({
    engine,
    isAuthorized: createAuthorizer({ SIGNAL_ENGINE_API_KEYS: "test-key" }),
    rateLimiter: new InMemoryRateLimiter({ limit, windowMs: 60_000 }),
    rateLimitKey: (req) => req.headers.get("x-api-key") ?? "anon",
  });
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://api.test/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/analyze", () => {
  it("200: valid key + body returns a schema-valid SignalReport", async () => {
    const res = await makeHandler()(post({ domain: "acme.com" }, { "x-api-key": "test-key" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(() => SignalReport.parse(json)).not.toThrow();
    expect(json.target.domain).toBe("acme.com");
  });

  it("401: missing/invalid key", async () => {
    const missing = await makeHandler()(post({ domain: "acme.com" }));
    expect(missing.status).toBe(401);
    expect((await missing.json()).error).toBe("unauthorized");

    const wrong = await makeHandler()(post({ domain: "acme.com" }, { "x-api-key": "nope" }));
    expect(wrong.status).toBe(401);
  });

  it("400: malformed body returns Zod issues", async () => {
    const badDomain = await makeHandler()(
      post({ domain: "not a domain!" }, { "x-api-key": "test-key" }),
    );
    expect(badDomain.status).toBe(400);
    const json = await badDomain.json();
    expect(json.error).toBe("invalid_request");
    expect(Array.isArray(json.issues)).toBe(true);

    const notJson = await makeHandler()(post("{ broken", { "x-api-key": "test-key" }));
    expect(notJson.status).toBe(400);
  });

  it("429: over the rate limit returns retryAfter", async () => {
    const handler = makeHandler(1);
    const first = await handler(post({ domain: "acme.com" }, { "x-api-key": "test-key" }));
    expect(first.status).toBe(200);

    const second = await handler(post({ domain: "acme.com" }, { "x-api-key": "test-key" }));
    expect(second.status).toBe(429);
    const json = await second.json();
    expect(json.error).toBe("rate_limited");
    expect(json.retryAfter).toBeGreaterThan(0);
    expect(second.headers.get("retry-after")).toBeTruthy();
  });
});

describe("GET /api/health", () => {
  it("returns ok", async () => {
    const res = healthGET();
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("ok");
  });
});
