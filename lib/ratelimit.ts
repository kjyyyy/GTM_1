// Pluggable rate limiting. Default is an in-memory fixed-window limiter (fine for
// a single serverless instance / local dev). For multi-instance production, swap
// in an Upstash-backed RateLimiter behind this same interface — no route changes.

export interface RateLimitResult {
  ok: boolean;
  /** Seconds until the window resets (sent as `retryAfter` on a 429). */
  retryAfter: number;
}

export interface RateLimiter {
  check(key: string): Promise<RateLimitResult>;
}

export interface InMemoryRateLimiterOptions {
  limit?: number;
  windowMs?: number;
  now?: () => number;
}

export class InMemoryRateLimiter implements RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(options: InMemoryRateLimiterOptions = {}) {
    this.limit = options.limit ?? 60;
    this.windowMs = options.windowMs ?? 60_000;
    this.now = options.now ?? (() => Date.now());
  }

  check(key: string): Promise<RateLimitResult> {
    const now = this.now();
    const existing = this.hits.get(key);

    if (!existing || now >= existing.resetAt) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return Promise.resolve({ ok: true, retryAfter: 0 });
    }

    if (existing.count < this.limit) {
      existing.count += 1;
      return Promise.resolve({ ok: true, retryAfter: 0 });
    }

    const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return Promise.resolve({ ok: false, retryAfter });
  }
}

/**
 * Build the default RateLimiter from env. Currently always in-memory; this is
 * the seam where an Upstash limiter would be returned when UPSTASH_* is set.
 */
export function createRateLimiter(
  env: Readonly<Record<string, string | undefined>>,
): RateLimiter {
  const limit = Number(env.RATE_LIMIT_MAX ?? "60");
  const windowMs = Number(env.RATE_LIMIT_WINDOW_MS ?? "60000");
  return new InMemoryRateLimiter({
    limit: Number.isFinite(limit) ? limit : 60,
    windowMs: Number.isFinite(windowMs) ? windowMs : 60_000,
  });
}
