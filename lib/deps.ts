import { createAuthorizer } from "./auth";
import { createDemoHandler, type DemoHandlers } from "./demo";
import { buildEngine } from "./engine";
import { createAnalyzeHandler, type AnalyzeDeps } from "./handler";
import { InMemoryRateLimiter, createRateLimiter } from "./ratelimit";

// Built once per serverless instance from env.
const engine = buildEngine(process.env);
const isAuthorized = createAuthorizer(process.env);
const rateLimiter = createRateLimiter(process.env);

export const analyzeDeps: AnalyzeDeps = {
  engine,
  isAuthorized,
  rateLimiter,
  rateLimitKey(req: Request): string {
    return req.headers.get("x-api-key") ?? "anonymous";
  },
};

export const analyzeHandler = createAnalyzeHandler(analyzeDeps);

// --- Public demo proxy (keyless, IP rate-limited, CORS) ---------------------
function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip") ?? "anonymous";
}

const demoRateLimiter = new InMemoryRateLimiter({
  limit: Number(process.env.DEMO_RATE_LIMIT_MAX ?? "10"),
  windowMs: Number(process.env.DEMO_RATE_LIMIT_WINDOW_MS ?? "60000"),
});

const allowedOrigins = (process.env.DEMO_ALLOWED_ORIGINS ?? "*")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);

export const demoHandlers: DemoHandlers = createDemoHandler({
  engine,
  rateLimiter: demoRateLimiter,
  rateLimitKey: clientIp,
  allowedOrigins,
});
