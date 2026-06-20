import { z } from "zod";
import type {
  Interpreter,
  InterpretContext,
  InterpretResult,
  RawRecord,
  Signal,
} from "@signal-engine/core";
import { SignalCategory, SignalType } from "@signal-engine/core";
import { JobPosting } from "./job";

// What we ask the LLM to return. `recordIndex` ties each inference back to the
// job posting that justifies it, so evidence (url/snippet) is never fabricated.
const LlmJobSignal = z.object({
  type: SignalType,
  category: SignalCategory,
  confidence: z.number(),
  summary: z.string(),
  recordIndex: z.number().int(),
});
const LlmJobsOutput = z.object({ signals: z.array(LlmJobSignal) });
type LlmJobsOutput = z.infer<typeof LlmJobsOutput>;

const SYSTEM_PROMPT = [
  "You are a B2B buying-signal analyst.",
  "Given a list of job postings and a taxonomy of signals, identify which signals each posting supports.",
  "Only use signal types from the provided taxonomy. Set recordIndex to the 0-based index of the posting.",
  "Be conservative: emit a signal only when the posting text clearly supports it. confidence is 0..1.",
].join(" ");

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function buildPrompt(taxonomy: InterpretContext["taxonomy"], postings: JobPosting[]): string {
  const taxonomyLines = taxonomy
    .map(
      (entry) =>
        `- ${entry.type} (${entry.category}): ${entry.description} Examples: ${entry.examples.join("; ")}`,
    )
    .join("\n");

  const postingLines = postings
    .map((p, i) => {
      const parts = [`title: ${p.title}`];
      if (p.department) parts.push(`department: ${p.department}`);
      if (p.location) parts.push(`location: ${p.location}`);
      if (p.description) parts.push(`description: ${p.description.slice(0, 800)}`);
      return `[${i}] ${parts.join(" | ")}`;
    })
    .join("\n");

  return [
    "TAXONOMY:",
    taxonomyLines,
    "",
    "JOB POSTINGS:",
    postingLines,
  ].join("\n");
}

export const jobsInterpreter: Interpreter = {
  name: "jobs-interpreter",
  kind: "ats",
  async interpret(records: RawRecord[], ctx: InterpretContext): Promise<InterpretResult> {
    if (records.length === 0) return { signals: [] };

    // Narrow records into normalized postings; keep aligned with their source record.
    const postings: JobPosting[] = [];
    const sourceRecords: RawRecord[] = [];
    for (const record of records) {
      const parsed = JobPosting.safeParse(record.data);
      if (parsed.success) {
        postings.push(parsed.data);
        sourceRecords.push(record);
      }
    }
    if (postings.length === 0) return { signals: [] };

    let output: LlmJobsOutput;
    try {
      output = await ctx.llm.extract<LlmJobsOutput>({
        schema: LlmJobsOutput,
        system: SYSTEM_PROMPT,
        prompt: buildPrompt(ctx.taxonomy, postings),
      });
    } catch {
      // LLM unavailable/failed: degrade gracefully to no signals (run never throws).
      return { signals: [] };
    }

    const minByType = new Map(ctx.taxonomy.map((entry) => [entry.type, entry.minConfidence]));
    const signals: Signal[] = [];

    for (const candidate of output.signals) {
      const record = sourceRecords[candidate.recordIndex];
      const posting = postings[candidate.recordIndex];
      if (!record || !posting) continue; // can't attach real evidence -> skip

      const confidence = clamp01(candidate.confidence);
      const min = minByType.get(candidate.type) ?? 0;
      if (confidence < min) continue;

      const snippet = (posting.description || posting.title).slice(0, 500);
      signals.push({
        type: candidate.type,
        category: candidate.category,
        confidence,
        summary: candidate.summary.slice(0, 280),
        evidence: {
          connector: record.connector,
          url: record.url,
          snippet,
          fetchedAt: record.fetchedAt,
        },
      });
    }

    return { signals };
  },
};
