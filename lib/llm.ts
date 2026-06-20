import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import { generateObject, type LanguageModel } from "ai";
import type { LlmClient } from "@signal-engine/core";
import { UnconfiguredLlmClient } from "@signal-engine/core";

// Provider-agnostic LLM client over the Vercel AI SDK's generateObject. The
// provider/model are chosen via env (BYO key). If no key is configured we return
// an unconfigured client so the jobs interpreter degrades to [] instead of failing.
function resolveModel(
  env: Readonly<Record<string, string | undefined>>,
): LanguageModel | null {
  const provider = (env.LLM_PROVIDER ?? "openai").toLowerCase();
  const model = env.LLM_MODEL;

  if (provider === "anthropic" && env.ANTHROPIC_API_KEY) {
    return anthropic(model ?? "claude-3-5-haiku-latest");
  }
  if (provider === "openai" && env.OPENAI_API_KEY) {
    return openai(model ?? "gpt-4o-mini");
  }
  return null;
}

export function createLlmClient(
  env: Readonly<Record<string, string | undefined>>,
): LlmClient {
  const model = resolveModel(env);
  if (!model) return new UnconfiguredLlmClient();

  return {
    async extract<T>(args: {
      schema: import("zod").ZodType<T>;
      system: string;
      prompt: string;
    }): Promise<T> {
      const { object } = await generateObject({
        model,
        schema: args.schema,
        system: args.system,
        prompt: args.prompt,
      });
      return object;
    },
  };
}
