// Public API surface for @signal-engine/core. Named exports only.

export {
  ConnectorError,
  Evidence,
  Signal,
  SignalCategory,
  SignalReport,
  SignalType,
  Target,
  TechStackEntry,
} from "./types";

export type {
  Interpreter,
  InterpretContext,
  InterpretResult,
  RawRecord,
  Source,
  SourceContext,
  SourceKind,
} from "./source";

export type { TaxonomyConfig, TaxonomyEntry } from "./taxonomy";
export { DEFAULT_TAXONOMY } from "./taxonomy";

export type { LlmClient } from "./llm";
export { LlmUnavailableError, UnconfiguredLlmClient } from "./llm";

export type { Cache } from "./cache";
export { NoopCache } from "./cache";

export type { Registry, RegistryInput } from "./registry";
export { createRegistry } from "./registry";

export type { Engine, EngineConfig } from "./engine";
export { createEngine } from "./engine";
