import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SourceContext } from "@signal-engine/core";

const here = dirname(fileURLToPath(import.meta.url));

export function fixture(name: string): string {
  return readFileSync(join(here, "fixtures", name), "utf8");
}

export function jsonResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** A fetch that always returns the given Response and records its calls. */
export function stubFetch(response: Response): {
  fetch: typeof fetch;
  calls: { url: string; init?: RequestInit }[];
} {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn: typeof fetch = (input, init) => {
    calls.push({ url: String(input), init });
    return Promise.resolve(response.clone());
  };
  return { fetch: fn, calls };
}

export function ctxWith(
  fetchImpl: typeof fetch,
  extra: Partial<SourceContext> = {},
): SourceContext {
  return { fetch: fetchImpl, env: {}, ...extra };
}
