import { createAuthorizer } from "./auth";
import { buildEngine } from "./engine";
import { createAnalyzeHandler, type AnalyzeDeps } from "./handler";
import { createRateLimiter } from "./ratelimit";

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
