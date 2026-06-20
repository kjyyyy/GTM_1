import { describe, expect, it } from "vitest";
import type { Target } from "@signal-engine/core";
import { ashby, ashbyUrl, JobPosting } from "../src/index";
import { ctxWith, fixture, jsonResponse, stubFetch } from "./helpers";

const TARGET: Target = { domain: "acme.com", companyName: "Acme" };

describe("ashby connector", () => {
  it("parses a valid fixture into RawRecord[] with correct url/fetchedAt", async () => {
    const { fetch, calls } = stubFetch(jsonResponse(fixture("ashby.json")));
    const records = await ashby.collect(TARGET, ctxWith(fetch));

    expect(calls[0]?.url).toBe(ashbyUrl("acme"));
    expect(records).toHaveLength(1);

    const first = records[0];
    expect(first?.connector).toBe("ashby");
    expect(first?.url).toBe("https://jobs.ashbyhq.com/acme/rev-1");

    const posting = JobPosting.parse(first?.data);
    expect(posting.title).toBe("RevOps Manager");
    expect(posting.department).toBe("Revenue Operations");
  });

  it("returns [] for an empty board", async () => {
    const { fetch } = stubFetch(jsonResponse(JSON.stringify({ jobs: [] })));
    expect(await ashby.collect(TARGET, ctxWith(fetch))).toEqual([]);
  });

  it("returns [] on a 404", async () => {
    const { fetch } = stubFetch(jsonResponse("not found", 404));
    expect(await ashby.collect(TARGET, ctxWith(fetch))).toEqual([]);
  });

  it("returns [] on malformed JSON (does not throw)", async () => {
    const { fetch } = stubFetch(jsonResponse("nope", 200));
    await expect(ashby.collect(TARGET, ctxWith(fetch))).resolves.toEqual([]);
  });
});
