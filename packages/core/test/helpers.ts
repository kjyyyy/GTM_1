import type {
  Interpreter,
  InterpretContext,
  InterpretResult,
  RawRecord,
  Signal,
  Source,
  SourceContext,
  Target,
} from "../src/index";

export const TARGET: Target = { domain: "acme.com", companyName: "Acme" };

export function makeSignal(overrides: Partial<Signal> = {}): Signal {
  return {
    type: "gtm_team_buildout",
    category: "hiring",
    confidence: 0.9,
    summary: "Acme is hiring SDRs.",
    evidence: {
      connector: "fake",
      url: "https://example.com/jobs/1",
      snippet: "Open role: SDR",
      fetchedAt: "2026-01-01T00:00:00.000Z",
    },
    ...overrides,
  };
}

export function makeRecord(overrides: Partial<RawRecord> = {}): RawRecord {
  return {
    connector: "fake",
    url: "https://example.com/jobs/1",
    fetchedAt: "2026-01-01T00:00:00.000Z",
    data: { title: "SDR" },
    ...overrides,
  };
}

/** A source whose behavior is fully controlled by the test. */
export function fakeSource(opts: {
  name: string;
  records?: RawRecord[];
  reject?: Error;
  /** Optional hook to observe concurrency / call order. */
  onCollect?: () => Promise<void> | void;
}): Source {
  return {
    name: opts.name,
    kind: "ats",
    async collect(_target: Target, _ctx: SourceContext): Promise<RawRecord[]> {
      if (opts.onCollect) await opts.onCollect();
      if (opts.reject) throw opts.reject;
      return opts.records ?? [makeRecord({ connector: opts.name })];
    },
  };
}

/** An interpreter that returns a fixed result regardless of input. */
export function fakeInterpreter(result: InterpretResult): Interpreter {
  return {
    name: "fake-interpreter",
    kind: "ats",
    interpret(_records: RawRecord[], _ctx: InterpretContext): Promise<InterpretResult> {
      return Promise.resolve(result);
    },
  };
}
