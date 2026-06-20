import { describe, expect, it } from "vitest";
import { NoopCache, type SignalReport } from "@signal-engine/core";
import { createCache, UpstashCache } from "../lib/cache";

function report(domain: string): SignalReport {
  return {
    target: { domain },
    generatedAt: new Date().toISOString(),
    signals: [],
    techStack: [],
    errors: [],
  };
}

/** A fake Upstash REST endpoint backed by an in-memory map. */
function fakeUpstash(): { fetch: typeof fetch; store: Map<string, string> } {
  const store = new Map<string, string>();
  const fetchImpl: typeof fetch = async (_input, init) => {
    const args = JSON.parse(String(init?.body ?? "[]")) as (string | number)[];
    const [cmd, key, value] = args;
    if (cmd === "SET" && typeof key === "string" && typeof value === "string") {
      store.set(key, value);
      return Response.json({ result: "OK" });
    }
    if (cmd === "GET" && typeof key === "string") {
      return Response.json({ result: store.get(key) ?? null });
    }
    return Response.json({ result: null });
  };
  return { fetch: fetchImpl, store };
}

describe("createCache", () => {
  it("returns NoopCache when Upstash env is absent", () => {
    expect(createCache({})).toBeInstanceOf(NoopCache);
  });

  it("returns UpstashCache when Upstash env is present", () => {
    const cache = createCache({
      UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "token",
    });
    expect(cache).toBeInstanceOf(UpstashCache);
  });
});

describe("UpstashCache", () => {
  it("misses on an empty store", async () => {
    const { fetch } = fakeUpstash();
    const cache = new UpstashCache({ url: "https://x.upstash.io", token: "t", fetch });
    expect(await cache.get("analyze:acme.com")).toBeNull();
  });

  it("round-trips a schema-valid report (set then hit)", async () => {
    const { fetch } = fakeUpstash();
    const cache = new UpstashCache({ url: "https://x.upstash.io", token: "t", fetch });
    await cache.set("analyze:acme.com", report("acme.com"), 60);

    const hit = await cache.get("analyze:acme.com");
    expect(hit?.target.domain).toBe("acme.com");
  });

  it("treats corrupt cached data as a miss", async () => {
    const { fetch, store } = fakeUpstash();
    store.set("analyze:bad.com", "{ not valid json");
    const cache = new UpstashCache({ url: "https://x.upstash.io", token: "t", fetch });
    expect(await cache.get("analyze:bad.com")).toBeNull();
  });
});
