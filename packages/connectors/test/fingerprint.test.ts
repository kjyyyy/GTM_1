import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Target } from "@signal-engine/core";
import {
  matchFingerprints,
  type PageSnapshot,
  techInterpreter,
  techstack,
} from "../src/index";
import { ctxWith, fixture } from "./helpers";

const TARGET: Target = { domain: "acme.com" };

function snapshot(overrides: Partial<PageSnapshot> = {}): PageSnapshot {
  return {
    url: "https://acme.com/",
    status: 200,
    headers: {},
    html: "",
    cookies: [],
    ...overrides,
  };
}

describe("tech-stack fingerprint matcher", () => {
  it("detects script signatures to the correct name/category/detectedVia", () => {
    const entries = matchFingerprints(snapshot({ html: fixture("techstack.html") }));
    const byName = new Map(entries.map((e) => [e.name, e]));

    expect(byName.get("HubSpot")).toMatchObject({ category: "marketing", detectedVia: "script" });
    expect(byName.get("Google Analytics")).toMatchObject({
      category: "analytics",
      detectedVia: "script",
    });
    expect(byName.get("Segment")?.detectedVia).toBe("script");
    expect(byName.get("Intercom")?.detectedVia).toBe("script");
  });

  it("detects header signatures (e.g. Cloudflare via Server header)", () => {
    const entries = matchFingerprints(snapshot({ headers: { server: "cloudflare" } }));
    const cf = entries.find((e) => e.name === "Cloudflare");
    expect(cf).toMatchObject({ category: "cdn", detectedVia: "header", confidence: 0.99 });
  });

  it("returns [] for a site with no known signatures", () => {
    expect(matchFingerprints(snapshot({ html: "<html><body>nothing here</body></html>" }))).toEqual(
      [],
    );
  });
});

describe("techstack source + interpreter (pure HTTP)", () => {
  it("captures a page snapshot and the interpreter maps it to TechStackEntry[]", async () => {
    const html = fixture("techstack.html");
    const stub: typeof fetch = () =>
      Promise.resolve(
        new Response(html, {
          status: 200,
          headers: { server: "cloudflare", "content-type": "text/html" },
        }),
      );

    const records = await techstack.collect(TARGET, ctxWith(stub));
    expect(records).toHaveLength(1);
    expect(records[0]?.connector).toBe("techstack");

    const result = await techInterpreter.interpret(records, {
      llm: { extract: () => Promise.reject(new Error("no llm for techstack")) },
      taxonomy: [],
    });
    const names = (result.techStack ?? []).map((e) => e.name);
    expect(names).toContain("HubSpot");
    expect(names).toContain("Cloudflare");
  });

  it("yields no tech entries for an unknown site", async () => {
    const stub: typeof fetch = () =>
      Promise.resolve(new Response("<html><body>plain</body></html>", { status: 200 }));
    const records = await techstack.collect(TARGET, ctxWith(stub));
    const result = await techInterpreter.interpret(records, {
      llm: { extract: () => Promise.reject(new Error("no llm")) },
      taxonomy: [],
    });
    expect(result.techStack).toEqual([]);
  });
});

describe("no headless-browser engine in tech-stack source", () => {
  it("does not reference playwright/puppeteer/chromium", () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "techstack");
    const banned = /playwright|puppeteer|chromium/i;
    for (const file of readdirSync(dir)) {
      const contents = readFileSync(join(dir, file), "utf8");
      expect(banned.test(contents)).toBe(false);
    }
  });
});
