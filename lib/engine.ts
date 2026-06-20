import { createEngine, createRegistry, type Engine } from "@signal-engine/core";
import {
  ashby,
  firmographicStub,
  greenhouse,
  jobsInterpreter,
  lever,
  techInterpreter,
  techstack,
} from "@signal-engine/connectors";
import { createCache } from "./cache";
import { createLlmClient } from "./llm";

// The ONE place sources/interpreters are registered. Adding a data source = add a
// Source here; the engine and routes do not change.
export function buildEngine(env: Readonly<Record<string, string | undefined>> = process.env): Engine {
  const registry = createRegistry({
    sources: [greenhouse, lever, ashby, techstack, firmographicStub],
    interpreters: [jobsInterpreter, techInterpreter],
  });

  return createEngine({
    registry,
    llm: createLlmClient(env),
    cache: createCache(env),
    env,
  });
}
