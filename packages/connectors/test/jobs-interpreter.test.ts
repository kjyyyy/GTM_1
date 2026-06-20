import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  DEFAULT_TAXONOMY,
  type InterpretContext,
  type LlmClient,
  type RawRecord,
  UnconfiguredLlmClient,
} from "@signal-engine/core";
import { jobsInterpreter } from "../src/index";

type ExtractArgs<T> = { schema: z.ZodType<T>; system: string; prompt: string };

const fetchedAt = new Date().toISOString();

const records: RawRecord[] = [
  {
    connector: "greenhouse",
    url: "https://boards.greenhouse.io/acme/jobs/1",
    fetchedAt,
    data: {
      title: "Sales Development Representative",
      department: "Sales",
      description: "We are hiring 3 SDRs to scale our GTM motion.",
      url: "https://boards.greenhouse.io/acme/jobs/1",
    },
  },
  {
    connector: "greenhouse",
    url: "https://boards.greenhouse.io/acme/jobs/2",
    fetchedAt,
    data: {
      title: "Staff Backend Engineer",
      department: "Engineering",
      description: "Join our platform team.",
      url: "https://boards.greenhouse.io/acme/jobs/2",
    },
  },
];

function fakeLlm(result: unknown): LlmClient {
  return {
    extract<T>(_args: ExtractArgs<T>): Promise<T> {
      return Promise.resolve(result as T);
    },
  };
}

function ctx(llm: LlmClient): InterpretContext {
  return { llm, taxonomy: DEFAULT_TAXONOMY };
}

describe("jobsInterpreter", () => {
  it("maps LLM output to Signals with real evidence drawn from the source record", async () => {
    const llm = fakeLlm({
      signals: [
        {
          type: "gtm_team_buildout",
          category: "hiring",
          confidence: 0.9,
          summary: "Hiring SDRs to build the GTM team.",
          recordIndex: 0,
        },
      ],
    });

    const result = await jobsInterpreter.interpret(records, ctx(llm));
    expect(result.signals).toHaveLength(1);

    const signal = result.signals?.[0];
    expect(signal?.type).toBe("gtm_team_buildout");
    expect(signal?.confidence).toBe(0.9);
    expect(signal?.evidence.url).toBe("https://boards.greenhouse.io/acme/jobs/1");
    expect(signal?.evidence.snippet.length).toBeGreaterThan(0);
    expect(signal?.evidence.connector).toBe("greenhouse");
  });

  it("clamps confidence to [0,1] and drops entries below the taxonomy minimum", async () => {
    const llm = fakeLlm({
      signals: [
        {
          type: "gtm_team_buildout",
          category: "hiring",
          confidence: 1.7, // clamp -> 1
          summary: "Strong GTM hiring signal.",
          recordIndex: 0,
        },
        {
          type: "engineering_expansion",
          category: "hiring",
          confidence: 0.2, // below 0.6 minimum -> dropped
          summary: "Weak eng signal.",
          recordIndex: 1,
        },
      ],
    });

    const result = await jobsInterpreter.interpret(records, ctx(llm));
    expect(result.signals).toHaveLength(1);
    expect(result.signals?.[0]?.confidence).toBe(1);
  });

  it("skips candidates whose recordIndex has no matching record", async () => {
    const llm = fakeLlm({
      signals: [
        {
          type: "gtm_team_buildout",
          category: "hiring",
          confidence: 0.9,
          summary: "Out of range.",
          recordIndex: 99,
        },
      ],
    });
    const result = await jobsInterpreter.interpret(records, ctx(llm));
    expect(result.signals).toEqual([]);
  });

  it("returns [] without throwing when the LLM is unavailable", async () => {
    const result = await jobsInterpreter.interpret(records, ctx(new UnconfiguredLlmClient()));
    expect(result.signals).toEqual([]);
  });

  it("returns [] for no records (no LLM call)", async () => {
    let called = false;
    const llm: LlmClient = {
      extract<T>(_args: ExtractArgs<T>): Promise<T> {
        called = true;
        return Promise.reject(new Error("should not be called"));
      },
    };
    const result = await jobsInterpreter.interpret([], ctx(llm));
    expect(result.signals).toEqual([]);
    expect(called).toBe(false);
  });
});
