import { describe, expect, it } from "vitest";
import { type Engine, SignalReport, type Target } from "@signal-engine/core";
import { createDemoHandler, type DemoDeps } from "../lib/demo";
import { InMemoryRateLimiter } from "../lib/ratelimit";

function reportFor(target: Target): SignalReport {
  return {
    target,
    generatedAt: new Date().toISOString(),
    signals: [],
    techStack: [],
    errors: [],
  };
}

const engine: Engine = { analyze: (target) => Promise.resolve(reportFor(target)) };

function makeHandler(overrides: Partial<DemoDeps> = {}): ReturnType<typeof createDemoHandler> {
  return createDemoHandler({
    engine,
    rateLimiter: new InMemoryRateLimiter({ limit: 10, windowMs: 60_000 }),
    rateLimitKey: () => "test-ip",
    allowedOrigins: ["*"],
    ...overrides,
  });
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://api.test/api/demo", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/demo (public proxy)", () => {
  it("200: returns a schema-valid report (no API key required)", async () => {
    const res = await makeHandler().POST(post({ domain: "acme.com" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(() => SignalReport.parse(json)).not.toThrow();
  });

  it("reflects an allowed origin in CORS headers", async () => {
    const res = await makeHandler({ allowedOrigins: ["https://ok.com"] }).POST(
      post({ domain: "acme.com" }, { origin: "https://ok.com" }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://ok.com");
  });

  it("403: blocks a disallowed browser origin", async () => {
    const res = await makeHandler({ allowedOrigins: ["https://ok.com"] }).POST(
      post({ domain: "acme.com" }, { origin: "https://evil.com" }),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("400: invalid domain", async () => {
    const res = await makeHandler().POST(post({ domain: "not a domain!" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_request");
  });

  it("429: over the per-IP rate limit", async () => {
    const handler = makeHandler({ rateLimiter: new InMemoryRateLimiter({ limit: 1 }) });
    expect((await handler.POST(post({ domain: "acme.com" }))).status).toBe(200);
    const limited = await handler.POST(post({ domain: "acme.com" }));
    expect(limited.status).toBe(429);
    expect((await limited.json()).retryAfter).toBeGreaterThan(0);
  });
});

describe("OPTIONS /api/demo (CORS preflight)", () => {
  it("returns 204 with CORS headers", () => {
    const res = makeHandler().OPTIONS(post({}, { origin: "https://any.com" }));
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
    expect(res.headers.get("access-control-allow-origin")).toBe("https://any.com");
  });
});
