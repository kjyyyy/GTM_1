export const runtime = "nodejs";

// Root route so `/` returns service info (200) instead of a 404.
export function GET(): Response {
  return Response.json({
    service: "signal-engine",
    status: "ok",
    endpoints: {
      health: "GET /api/health",
      analyze: "POST /api/analyze (header: x-api-key)",
    },
  });
}
