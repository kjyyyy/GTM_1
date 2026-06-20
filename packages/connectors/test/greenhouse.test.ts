import { describe, expect, it } from "vitest";
import type { Target } from "@signal-engine/core";
import { greenhouse, greenhouseUrl, JobPosting } from "../src/index";
import { ctxWith, fixture, jsonResponse, stubFetch } from "./helpers";

const TARGET: Target = { domain: "acme.com", companyName: "Acme" };

describe("greenhouse connector", () => {
  it("parses a valid fixture into RawRecord[] with correct url/fetchedAt", async () => {
    const { fetch, calls } = stubFetch(jsonResponse(fixture("greenhouse.json")));
    const records = await greenhouse.collect(TARGET, ctxWith(fetch));

    expect(calls[0]?.url).toBe(greenhouseUrl("acme"));
    expect(records).toHaveLength(2);

    const first = records[0];
    expect(first?.connector).toBe("greenhouse");
    expect(first?.url).toBe("https://boards.greenhouse.io/acme/jobs/1001");
    expect(() => new Date(first?.fetchedAt ?? "")).not.toThrow();

    const posting = JobPosting.parse(first?.data);
    expect(posting.title).toContain("Sales Development Representative");
    expect(posting.department).toBe("Sales");
    // HTML entities decoded, tags stripped.
    expect(posting.description).toBe("We are hiring 3 SDRs to scale our GTM motion.");
  });

  it("returns [] for an empty board", async () => {
    const { fetch } = stubFetch(jsonResponse(JSON.stringify({ jobs: [] })));
    expect(await greenhouse.collect(TARGET, ctxWith(fetch))).toEqual([]);
  });

  it("returns [] on a 404", async () => {
    const { fetch } = stubFetch(jsonResponse("not found", 404));
    expect(await greenhouse.collect(TARGET, ctxWith(fetch))).toEqual([]);
  });

  it("returns [] on malformed JSON (does not throw)", async () => {
    const { fetch } = stubFetch(jsonResponse("{ this is not json", 200));
    await expect(greenhouse.collect(TARGET, ctxWith(fetch))).resolves.toEqual([]);
  });

  it("forwards the AbortSignal to fetch", async () => {
    const controller = new AbortController();
    const { fetch, calls } = stubFetch(jsonResponse(fixture("greenhouse.json")));
    await greenhouse.collect(TARGET, ctxWith(fetch, { signal: controller.signal }));
    expect(calls[0]?.init?.signal).toBe(controller.signal);
  });
});
