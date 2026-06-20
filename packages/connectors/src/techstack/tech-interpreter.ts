import type {
  Interpreter,
  InterpretContext,
  InterpretResult,
  RawRecord,
  TechStackEntry,
} from "@signal-engine/core";
import { matchFingerprints, PageSnapshot } from "./fingerprint";

/**
 * Deterministic tech-stack interpreter. No LLM. Parses each page snapshot and
 * runs the fingerprint matcher, deduping by technology name (highest confidence).
 */
export const techInterpreter: Interpreter = {
  name: "tech-interpreter",
  kind: "techstack",
  interpret(records: RawRecord[], _ctx: InterpretContext): Promise<InterpretResult> {
    const byName = new Map<string, TechStackEntry>();

    for (const record of records) {
      const parsed = PageSnapshot.safeParse(record.data);
      if (!parsed.success) continue;
      for (const entry of matchFingerprints(parsed.data)) {
        const existing = byName.get(entry.name);
        if (!existing || entry.confidence > existing.confidence) {
          byName.set(entry.name, entry);
        }
      }
    }

    return Promise.resolve({ techStack: [...byName.values()] });
  },
};
