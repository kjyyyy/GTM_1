import { z } from "zod";
import type { RawRecord, Source, SourceContext, TechStackEntry, Target } from "@signal-engine/core";
import fingerprintData from "./fingerprints.json";

// A fingerprint rule: which signals identify a given technology. Pure regex
// over HTTP response headers / HTML / cookies. No headless browser involved.
export const Fingerprint = z.object({
  name: z.string(),
  category: z.string(),
  header: z.record(z.string(), z.string()).optional(),
  html: z.array(z.string()).optional(),
  script: z.array(z.string()).optional(),
  cookie: z.array(z.string()).optional(),
});
export type Fingerprint = z.infer<typeof Fingerprint>;

// Parse the bundled ruleset at module load (validate the boundary once).
export const FINGERPRINTS: Fingerprint[] = z.array(Fingerprint).parse(fingerprintData);

// What the techstack Source captures via pure HTTP for the interpreter to match.
export const PageSnapshot = z.object({
  url: z.string().url(),
  status: z.number(),
  headers: z.record(z.string(), z.string()),
  html: z.string(),
  cookies: z.array(z.string()),
});
export type PageSnapshot = z.infer<typeof PageSnapshot>;

// Deterministic confidence by detection method (most specific first).
const CONFIDENCE: Record<TechStackEntry["detectedVia"], number> = {
  header: 0.99,
  cookie: 0.95,
  script: 0.9,
  html: 0.8,
};

interface Detection {
  detectedVia: TechStackEntry["detectedVia"];
  confidence: number;
}

function matchPatterns(haystack: string, patterns: string[] | undefined): boolean {
  if (!patterns) return false;
  return patterns.some((pattern) => new RegExp(pattern, "i").test(haystack));
}

function detect(fp: Fingerprint, snapshot: PageSnapshot): Detection | undefined {
  if (fp.header) {
    for (const [name, pattern] of Object.entries(fp.header)) {
      const value = snapshot.headers[name.toLowerCase()];
      if (value !== undefined && new RegExp(pattern, "i").test(value)) {
        return { detectedVia: "header", confidence: CONFIDENCE.header };
      }
    }
  }
  if (matchPatterns(snapshot.cookies.join("\n"), fp.cookie)) {
    return { detectedVia: "cookie", confidence: CONFIDENCE.cookie };
  }
  if (matchPatterns(snapshot.html, fp.script)) {
    return { detectedVia: "script", confidence: CONFIDENCE.script };
  }
  if (matchPatterns(snapshot.html, fp.html)) {
    return { detectedVia: "html", confidence: CONFIDENCE.html };
  }
  return undefined;
}

/** Deterministic fingerprint match. One entry per matched technology. */
export function matchFingerprints(
  snapshot: PageSnapshot,
  fingerprints: Fingerprint[] = FINGERPRINTS,
): TechStackEntry[] {
  const entries: TechStackEntry[] = [];
  for (const fp of fingerprints) {
    const detection = detect(fp, snapshot);
    if (detection) {
      entries.push({
        name: fp.name,
        category: fp.category,
        confidence: detection.confidence,
        detectedVia: detection.detectedVia,
      });
    }
  }
  return entries;
}

function headersToRecord(headers: Headers): Record<string, string> {
  const record: Record<string, string> = {};
  headers.forEach((value, key) => {
    record[key.toLowerCase()] = value;
  });
  return record;
}

function readCookies(headers: Headers): string[] {
  const getSetCookie = (headers as { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === "function") return getSetCookie.call(headers);
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

/**
 * Pure-HTTP tech-stack Source: fetch the homepage HTML + headers and hand the
 * snapshot to the deterministic interpreter. No headless browser engine is used.
 */
export const techstack: Source = {
  name: "techstack",
  kind: "techstack",
  async collect(target: Target, ctx: SourceContext): Promise<RawRecord[]> {
    const url = `https://${target.domain}/`;
    const res = await ctx.fetch(url, {
      signal: ctx.signal,
      redirect: "follow",
      headers: { "user-agent": "signal-engine/0.1 (+https://github.com/signal-engine)" },
    });

    let html = "";
    try {
      html = await res.text();
    } catch {
      html = "";
    }

    const snapshot: PageSnapshot = {
      url: res.url || url,
      status: res.status,
      headers: headersToRecord(res.headers),
      html,
      cookies: readCookies(res.headers),
    };

    return [
      {
        connector: "techstack",
        url: snapshot.url,
        fetchedAt: new Date().toISOString(),
        data: snapshot,
      },
    ];
  },
};
