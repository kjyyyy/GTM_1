import { z } from "zod";
import type { RawRecord, SourceContext, Target } from "@signal-engine/core";

/**
 * Normalized job posting shape that every ATS connector maps into, so the
 * jobs-interpreter consumes ONE shape regardless of provider.
 */
export const JobPosting = z.object({
  title: z.string(),
  location: z.string().optional(),
  department: z.string().optional(),
  description: z.string(),
  url: z.string().url(),
});
export type JobPosting = z.infer<typeof JobPosting>;

export function jobRecord(connector: string, posting: JobPosting, fetchedAt: string): RawRecord {
  return { connector, url: posting.url, fetchedAt, data: posting };
}

/**
 * Best-effort ATS board slug. Prefers the explicit companyName, else the
 * domain's leading label. Operators with a non-obvious slug can override per
 * connector via env. Slug guessing is intentionally simple for v1.
 */
export function deriveSlug(target: Target): string {
  const raw = target.companyName ?? target.domain.split(".")[0] ?? "";
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const TAG_RE = /<[^>]*>/g;
const WS_RE = /\s+/g;

/**
 * Strip HTML to plain text. Pure string work — no DOM, no browser. Decodes
 * common entities first (ATS APIs return entity-encoded markup), then removes
 * tags. `&amp;` is decoded last to avoid double-decoding.
 */
export function stripHtml(html: string): string {
  return html
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(TAG_RE, " ")
    .replace(WS_RE, " ")
    .trim();
}

/**
 * Fetch JSON via the injected fetch. Returns null for not-found (non-2xx) or
 * malformed JSON so the caller can return [] without throwing. Genuine network
 * errors propagate (the engine records them as a non-fatal ConnectorError).
 */
export async function fetchJson(url: string, ctx: SourceContext): Promise<unknown | null> {
  const res = await ctx.fetch(url, {
    signal: ctx.signal,
    headers: { accept: "application/json" },
  });
  if (!res.ok) return null;
  try {
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}
