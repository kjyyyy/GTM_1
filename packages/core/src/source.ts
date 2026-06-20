import type { Signal, Target, TechStackEntry } from "./types";
import type { LlmClient } from "./llm";
import type { TaxonomyConfig } from "./taxonomy";

export interface RawRecord {
  connector: string;
  url: string;
  fetchedAt: string;
  data: unknown; // connector-specific; interpreters narrow it
}

export interface SourceContext {
  fetch: typeof fetch; // injected for testability (mock in tests)
  signal?: AbortSignal; // for timeouts
  env: Readonly<Record<string, string | undefined>>;
}

export type SourceKind = "ats" | "techstack" | "firmographic";

export interface Source {
  readonly name: string; // unique, e.g. "greenhouse"
  readonly kind: SourceKind;
  /** Collect raw records for a target. MUST NOT throw for "not found" — return []. */
  collect(target: Target, ctx: SourceContext): Promise<RawRecord[]>;
}

export interface InterpretResult {
  signals?: Signal[];
  techStack?: TechStackEntry[];
}

export interface InterpretContext {
  llm: LlmClient; // provider-agnostic, BYO key (see llm.ts)
  taxonomy: TaxonomyConfig; // the "you define the rule" surface
}

export interface Interpreter {
  readonly name: string;
  readonly kind: SourceKind;
  /** Map raw records -> typed signals (or tech entries via the report assembler). */
  interpret(records: RawRecord[], ctx: InterpretContext): Promise<InterpretResult>;
}
