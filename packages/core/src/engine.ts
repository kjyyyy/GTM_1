import type { Cache } from "./cache";
import { NoopCache } from "./cache";
import type { LlmClient } from "./llm";
import { UnconfiguredLlmClient } from "./llm";
import type { Registry } from "./registry";
import type { RawRecord, Source, SourceContext, SourceKind } from "./source";
import type { TaxonomyConfig } from "./taxonomy";
import { DEFAULT_TAXONOMY } from "./taxonomy";
import type { ConnectorError, Signal, TechStackEntry } from "./types";
import { SignalReport, Target } from "./types";

export interface EngineConfig {
  registry: Registry;
  /** Provider-agnostic LLM. Defaults to an unconfigured client (interpreters degrade to []). */
  llm?: LlmClient;
  taxonomy?: TaxonomyConfig;
  cache?: Cache;
  /** Injected fetch (so callers/tests control the network). Defaults to global fetch. */
  fetch?: typeof fetch;
  env?: Readonly<Record<string, string | undefined>>;
  /** Per-source timeout. Default 5000ms (BUILD.md 30-connectors). */
  sourceTimeoutMs?: number;
  /** TTL applied when writing to the cache. Default 3600s. */
  cacheTtlSeconds?: number;
}

export interface Engine {
  analyze(target: Target): Promise<SignalReport>;
}

const DEFAULT_SOURCE_TIMEOUT_MS = 5000;
const DEFAULT_CACHE_TTL_SECONDS = 3600;

function clampConfidence(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function errorMessage(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  return String(reason);
}

async function collectWithTimeout(
  source: Source,
  target: Target,
  baseFetch: typeof fetch,
  env: Readonly<Record<string, string | undefined>>,
  timeoutMs: number,
): Promise<RawRecord[]> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`source "${source.name}" timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  const ctx: SourceContext = {
    fetch: baseFetch,
    signal: controller.signal,
    env,
  };

  try {
    return await Promise.race([source.collect(target, ctx), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createEngine(config: EngineConfig): Engine {
  const registry = config.registry;
  const llm = config.llm ?? new UnconfiguredLlmClient();
  const taxonomy = config.taxonomy ?? DEFAULT_TAXONOMY;
  const cache = config.cache ?? new NoopCache();
  const baseFetch = config.fetch ?? fetch;
  const env = config.env ?? {};
  const timeoutMs = config.sourceTimeoutMs ?? DEFAULT_SOURCE_TIMEOUT_MS;
  const cacheTtl = config.cacheTtlSeconds ?? DEFAULT_CACHE_TTL_SECONDS;

  const minConfidenceByType = new Map<string, number>(
    taxonomy.map((entry) => [entry.type, entry.minConfidence]),
  );

  async function analyze(rawTarget: Target): Promise<SignalReport> {
    const target = Target.parse(rawTarget);

    const cacheKey = `analyze:${target.domain}`;
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const errors: ConnectorError[] = [];
    const recordsByKind = new Map<SourceKind, RawRecord[]>();

    // Run every enabled source IN PARALLEL; a failure is non-fatal.
    const sources = registry.sources;
    const settled = await Promise.allSettled(
      sources.map((source) => collectWithTimeout(source, target, baseFetch, env, timeoutMs)),
    );

    settled.forEach((result, index) => {
      const source = sources[index];
      if (!source) return;
      if (result.status === "fulfilled") {
        const bucket = recordsByKind.get(source.kind) ?? [];
        bucket.push(...result.value);
        recordsByKind.set(source.kind, bucket);
      } else {
        errors.push({
          connector: source.name,
          message: errorMessage(result.reason),
          fatal: false,
        });
      }
    });

    const signals: Signal[] = [];
    const techStack: TechStackEntry[] = [];

    // One interpreter per kind converts that kind's records into signals/tech entries.
    for (const [kind, records] of recordsByKind) {
      const interpreter = registry.interpreterForKind(kind);
      if (!interpreter) continue;
      try {
        const result = await interpreter.interpret(records, { llm, taxonomy });
        if (result.signals) signals.push(...result.signals);
        if (result.techStack) techStack.push(...result.techStack);
      } catch (reason) {
        errors.push({
          connector: interpreter.name,
          message: errorMessage(reason),
          fatal: false,
        });
      }
    }

    // Clamp confidences; drop signals weaker than their taxonomy minimum.
    const finalizedSignals = signals
      .map((signal) => ({ ...signal, confidence: clampConfidence(signal.confidence) }))
      .filter((signal) => {
        const min = minConfidenceByType.get(signal.type) ?? 0;
        return signal.confidence >= min;
      });

    const finalizedTechStack = techStack.map((entry) => ({
      ...entry,
      confidence: clampConfidence(entry.confidence),
    }));

    // INVARIANT: the engine only ever returns a schema-valid report.
    const report = SignalReport.parse({
      target,
      generatedAt: new Date().toISOString(),
      signals: finalizedSignals,
      techStack: finalizedTechStack,
      errors,
    });

    await cache.set(cacheKey, report, cacheTtl);
    return report;
  }

  return { analyze };
}
