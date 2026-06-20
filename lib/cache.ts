import type { Cache, SignalReport as SignalReportType } from "@signal-engine/core";
import { NoopCache, SignalReport } from "@signal-engine/core";

export interface UpstashCacheOptions {
  url: string;
  token: string;
  /** Injected fetch for testability. Defaults to global fetch. */
  fetch?: typeof fetch;
}

/**
 * Optional Upstash Redis cache behind the core `Cache` interface, using the
 * Upstash REST API over plain fetch (no extra runtime dependency). Default
 * deployments use NoopCache; this is opt-in via UPSTASH_REDIS_REST_* env vars.
 */
export class UpstashCache implements Cache {
  private readonly url: string;
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: UpstashCacheOptions) {
    this.url = options.url.replace(/\/+$/, "");
    this.token = options.token;
    this.fetchImpl = options.fetch ?? fetch;
  }

  private async command(args: (string | number)[]): Promise<unknown> {
    const res = await this.fetchImpl(this.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`Upstash request failed: ${res.status}`);
    const json = (await res.json()) as { result?: unknown };
    return json.result ?? null;
  }

  async get(key: string): Promise<SignalReportType | null> {
    const result = await this.command(["GET", key]);
    if (typeof result !== "string") return null;
    try {
      return SignalReport.parse(JSON.parse(result));
    } catch {
      // Corrupt/stale entry -> treat as a miss rather than serving invalid data.
      return null;
    }
  }

  async set(key: string, value: SignalReportType, ttlSeconds: number): Promise<void> {
    await this.command(["SET", key, JSON.stringify(value), "EX", ttlSeconds]);
  }
}

/** NoopCache by default; UpstashCache when UPSTASH_REDIS_REST_* are configured. */
export function createCache(
  env: Readonly<Record<string, string | undefined>>,
  fetchImpl?: typeof fetch,
): Cache {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    return new UpstashCache({ url, token, fetch: fetchImpl });
  }
  return new NoopCache();
}
