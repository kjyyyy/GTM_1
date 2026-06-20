import { describe, expect, it } from "vitest";
import type { Target } from "@signal-engine/core";
import { JobPosting, lever, leverUrl } from "../src/index";
import { ctxWith, fixture, jsonResponse, stubFetch } from "./helpers";

const TARGET: Target = { domain: "acme.com", companyName: "Acme" };

describe("lever connector", () => {
  it("parses a valid fixture into RawRecord[] with correct url/fetchedAt", async () => {
    const { fetch, calls } = stubFetch(jsonResponse(fixture("lever.json")));
    const records = await lever.collect(TARGET, ctxWith(fetch));

    expect(calls[0]?.url).toBe(leverUrl("acme"));
    expect(records).toHaveLength(2);

    const first = records[0];
    expect(first?.connector).toBe("lever");
    expect(first?.url).toContain("https://jobs.lever.co/acme/");

    const posting = JobPosting.parse(first?.data);
    expect(posting.title).toBe("Account Executive");
    expect(posting.department).toBe("Go-To-Market");
    expect(posting.description).toContain("Salesforce to HubSpot");
  });

  it("returns [] for an empty board", async () => {
    const { fetch } = stubFetch(jsonResponse("[]"));
    expect(await lever.collect(TARGET, ctxWith(fetch))).toEqual([]);
  });

  it("returns [] on a 404", async () => {
    const { fetch } = stubFetch(jsonResponse("not found", 404));
    expect(await lever.collect(TARGET, ctxWith(fetch))).toEqual([]);
  });

  it("returns [] on malformed JSON (does not throw)", async () => {
    const { fetch } = stubFetch(jsonResponse("<<not json", 200));
    await expect(lever.collect(TARGET, ctxWith(fetch))).resolves.toEqual([]);
  });
});
