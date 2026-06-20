import type { z } from "zod";

// Thin wrapper over the Vercel AI SDK's generateObject so providers are swappable
// via env (OPENAI_API_KEY / ANTHROPIC_API_KEY / etc.). In tests, inject a fake.
export interface LlmClient {
  extract<T>(args: { schema: z.ZodType<T>; system: string; prompt: string }): Promise<T>;
}

/**
 * Raised by an LlmClient that has no configured provider/key. Interpreters
 * catch this and degrade to `[]` (logged as a non-fatal ConnectorError) rather
 * than failing the whole run.
 */
export class LlmUnavailableError extends Error {
  constructor(message = "LLM client is not configured") {
    super(message);
    this.name = "LlmUnavailableError";
  }
}

/** An LlmClient that always reports unavailable. Safe default when no key is set. */
export class UnconfiguredLlmClient implements LlmClient {
  extract<T>(_args: {
    schema: z.ZodType<T>;
    system: string;
    prompt: string;
  }): Promise<T> {
    return Promise.reject(new LlmUnavailableError());
  }
}
