import type { Interpreter, Source, SourceKind } from "./source";

/** Holds the enabled Sources and Interpreters. The engine resolves work from here only. */
export interface Registry {
  readonly sources: readonly Source[];
  readonly interpreters: readonly Interpreter[];
  sourcesByKind(kind: SourceKind): readonly Source[];
  interpreterForKind(kind: SourceKind): Interpreter | undefined;
}

export interface RegistryInput {
  sources: readonly Source[];
  interpreters: readonly Interpreter[];
}

/**
 * Build a Registry. Enforces unique source names so a new data source is just a
 * new `Source` registered here — no engine changes required.
 */
export function createRegistry(input: RegistryInput): Registry {
  const seenSources = new Set<string>();
  for (const source of input.sources) {
    if (seenSources.has(source.name)) {
      throw new Error(`Registry: duplicate source name "${source.name}"`);
    }
    seenSources.add(source.name);
  }

  const seenInterpreters = new Set<string>();
  for (const interpreter of input.interpreters) {
    if (seenInterpreters.has(interpreter.name)) {
      throw new Error(`Registry: duplicate interpreter name "${interpreter.name}"`);
    }
    seenInterpreters.add(interpreter.name);
  }

  const sources = [...input.sources];
  const interpreters = [...input.interpreters];

  return {
    sources,
    interpreters,
    sourcesByKind(kind) {
      return sources.filter((source) => source.kind === kind);
    },
    interpreterForKind(kind) {
      return interpreters.find((interpreter) => interpreter.kind === kind);
    },
  };
}
