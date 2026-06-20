// Simple BYO API-key check. Keys come from env only (never hardcoded).
// SIGNAL_ENGINE_API_KEYS is a comma-separated list of accepted tenant keys.

export function parseApiKeys(env: Readonly<Record<string, string | undefined>>): Set<string> {
  const raw = env.SIGNAL_ENGINE_API_KEYS ?? "";
  return new Set(
    raw
      .split(",")
      .map((key) => key.trim())
      .filter((key) => key.length > 0),
  );
}

export function createAuthorizer(
  env: Readonly<Record<string, string | undefined>>,
): (req: Request) => boolean {
  const keys = parseApiKeys(env);
  return (req: Request): boolean => {
    const provided = req.headers.get("x-api-key");
    return provided !== null && keys.has(provided);
  };
}
