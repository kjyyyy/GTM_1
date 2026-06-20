# Signal Engine

> Open-source, modular, self-hostable **B2B signal & lead-intelligence engine**.
> Given a company domain, it collects public data from pluggable sources and returns a
> normalized, **evidence-backed** set of B2B buying signals as JSON, in real time.

Signal Engine is a **developer primitive, not a platform**: composable, self-hostable,
BYO-keys, and transparent — every signal carries the evidence and source URL it was
derived from. It is Vercel-native and HTTP-only (no headless browsers anywhere).

The full build specification lives in [BUILD.md](BUILD.md). This README is the
operator-facing guide.

---

## What it does

```mermaid
flowchart LR
  caller["Caller"] -->|"POST /api/analyze + x-api-key"| route["API route"]
  route --> engine["engine.analyze(target)"]
  engine -->|parallel| sources["Sources: greenhouse / lever / ashby / techstack"]
  sources --> records["RawRecord[]"]
  records --> interp["Interpreters: jobs (LLM) / tech (deterministic)"]
  interp --> report["SignalReport (Zod-validated JSON)"]
  report --> route
```

- **Sources** (`Source`) collect raw public data (ATS job boards, homepage HTML/headers).
- **Interpreters** (`Interpreter`) turn raw records into typed `Signal[]` / `TechStackEntry[]`.
  - Job postings: one LLM `generateObject` pass over a **configurable taxonomy**.
  - Tech-stack: deterministic fingerprint match (pure HTTP, no LLM, no browser).
- The **engine** runs sources in parallel, tolerates partial failures, and always
  returns a report that validates against the `SignalReport` schema.

### Canonical journey (this is what "done" means)

1. Caller sends `POST /api/analyze { "domain": "acme.com" }` with an `x-api-key` header.
2. The route validates the key and body, then calls `engine.analyze(target)`.
3. The engine resolves enabled `Source`s and runs them **in parallel** to collect `RawRecord`s.
4. Interpreters convert records into signals (tech-stack deterministic; jobs via one LLM pass).
5. The engine assembles a `SignalReport` (`signals` + `techStack` + per-source `errors`),
   applies the optional cache, and returns JSON. Total latency: a few seconds.
6. *(Later milestone)* an outbound Cron/Workflow calls the **same** engine over a list of
   domains and POSTs each report to a generic webhook. No UI.

---

## Layout

The repo root **is** the deployable Next.js (App Router) app, so Vercel deploys it
with zero config (no Root Directory setting needed). Core logic lives in workspace
packages that the app transpiles.

```
app/                   # Next.js App Router: /, /api/analyze, /api/health
lib/                   # API-key auth, rate limit, LLM client, engine wiring, Upstash cache
packages/core/         # engine, plugin interfaces, types, taxonomy, cache (zero transport deps)
packages/connectors/   # Greenhouse / Lever / Ashby + pure-HTTP tech-stack + firmographic stub
```

| Package | Purpose |
| --- | --- |
| `@signal-engine/core` | `Source`/`Interpreter` contracts, `createEngine`, `createRegistry`, Zod schemas, `Cache`/`NoopCache`. Transport-agnostic, no Next.js imports. |
| `@signal-engine/connectors` | `greenhouse`, `lever`, `ashby`, `techstack`, `firmographicStub`, plus the `jobsInterpreter` (LLM) and `techInterpreter` (deterministic). |
| root app (`app/` + `lib/`) | `/api/analyze` + `/api/health` routes, API-key auth, in-memory rate limit, provider-agnostic LLM client, optional Upstash cache. |

---

## Quick start

Requirements: Node >= 20 and pnpm 10.

```bash
pnpm install
cp .env.example .env   # then fill in your keys

pnpm typecheck         # tsc across all packages
pnpm test              # vitest (all packages)
pnpm lint              # eslint
pnpm guard             # CI invariant guards (no headless browser, no hardcoded secrets)
```

Run the API locally:

```bash
pnpm dev
# then:
curl -s http://localhost:3000/api/health
curl -s -X POST http://localhost:3000/api/analyze \
  -H "content-type: application/json" \
  -H "x-api-key: dev-key-change-me" \
  -d '{"domain":"vercel.com"}' | jq
```

---

## Environment variables (BYO keys)

All secrets come from env only — never hardcode, log, or commit them. See [.env.example](.env.example).

| Variable | Required | Purpose |
| --- | --- | --- |
| `SIGNAL_ENGINE_API_KEYS` | yes (for the API) | Comma-separated list of accepted tenant API keys for `x-api-key`. |
| `LLM_PROVIDER` | no (default `openai`) | `openai` or `anthropic`. Selects the jobs-interpreter provider. |
| `LLM_MODEL` | no | Override the default model id. |
| `OPENAI_API_KEY` | if provider=openai | Key for the OpenAI provider. |
| `ANTHROPIC_API_KEY` | if provider=anthropic | Key for the Anthropic provider. |
| `FIRMOGRAPHIC_API_KEY` | no | BYO key for a firmographic provider. The v1 connector is a stub and returns `[]`. |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | no | Enable the Upstash cache. Defaults to a no-op cache if unset. |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MS` | no | In-memory rate-limit tuning (default 60 / 60000ms). |

> If no LLM key is configured, the jobs interpreter degrades gracefully to `[]` —
> the run still returns a valid report (tech-stack and other signals are unaffected).

---

## REST API contract

```
POST /api/analyze
Headers: x-api-key: <tenant key>            (required)
Body:    { "domain": "acme.com", "companyName"?: "Acme" }

200 -> SignalReport (validates against the Zod schema)
400 -> { error: "invalid_request", issues: ZodIssue[] }
401 -> { error: "unauthorized" }
429 -> { error: "rate_limited", retryAfter: number }
500 -> { error: "internal" }   # only true bugs; partial source failures are 200 with errors[]
```

Example `SignalReport`:

```json
{
  "target": { "domain": "acme.com", "companyName": "Acme" },
  "generatedAt": "2026-01-01T00:00:00.000Z",
  "signals": [
    {
      "type": "gtm_team_buildout",
      "category": "hiring",
      "confidence": 0.9,
      "summary": "Acme is hiring multiple SDRs to scale its GTM motion.",
      "evidence": {
        "connector": "greenhouse",
        "url": "https://boards.greenhouse.io/acme/jobs/1001",
        "snippet": "We are hiring 3 SDRs to scale our GTM motion.",
        "fetchedAt": "2026-01-01T00:00:00.000Z"
      }
    }
  ],
  "techStack": [
    { "name": "HubSpot", "category": "marketing", "confidence": 0.9, "detectedVia": "script" }
  ],
  "errors": []
}
```

`errors[]` carries per-source partial failures (`fatal: false`); the report is still returned.

---

## Tuning what counts as a signal (the taxonomy)

The taxonomy is the transparency surface — operators edit **config, not code**, to change
what counts as a signal. Each entry is fed into the LLM prompt and gates output by
`minConfidence`. See `DEFAULT_TAXONOMY` in `packages/core/src/taxonomy.ts`:

```ts
{
  type: "gtm_team_buildout",
  category: "hiring",
  description: "Company is hiring SDR, AE, RevOps, or GTM-engineering roles...",
  examples: ["Hiring 3 SDRs", "Open role: Head of RevOps"],
  minConfidence: 0.6,
}
```

Pass a custom `taxonomy` to `createEngine({ ... })` to override the defaults. Signals below
their type's `minConfidence` are dropped; all confidences are clamped to `[0, 1]`.

---

## Adding a new data source

A new data source = a new `Source`. **Nothing in the engine changes.** Steps:

1. Implement the `Source` interface in `packages/connectors/src/<area>/<name>.ts`:

```ts
import type { RawRecord, Source, SourceContext, Target } from "@signal-engine/core";

export const myConnector: Source = {
  name: "my-connector",      // unique
  kind: "ats",               // "ats" | "techstack" | "firmographic"
  async collect(target: Target, ctx: SourceContext): Promise<RawRecord[]> {
    // Use ctx.fetch (never global fetch) and ctx.signal for timeouts.
    // "Not found" / empty / 404 -> return [], never throw.
    const res = await ctx.fetch(`https://api.example.com/${target.domain}`, {
      signal: ctx.signal,
    });
    if (!res.ok) return [];
    // ...map provider JSON into RawRecord[] (parse with Zod first)...
    return [];
  },
};
```

2. Export it from `packages/connectors/src/index.ts`.
3. Register it in `lib/engine.ts` (`createRegistry({ sources: [...] })`).
4. Add a fixture + a parse-success test + an empty/404 test (a Source isn't "done" without them).

If your source produces a new `kind`, add a matching `Interpreter` for that kind. Interpreters
attach evidence (`url` + `snippet`) from the originating record — evidence is never fabricated.

---

## Testing & invariants

- **Vitest** with fixtures; no live network and no real LLM in tests (a fake `LlmClient` is injected).
- The core invariant: every `SignalReport` the engine produces passes `SignalReport.parse(...)`.
- Unhappy paths are covered: 404/empty source, malformed payload, one source failing
  (→ partial report), and confidence below the taxonomy minimum (→ dropped).
- `pnpm guard` enforces global invariants used in CI:
  - no `playwright`/`puppeteer`/`chromium` imports in runtime code,
  - no hardcoded secrets.

CI (`.github/workflows/ci.yml`) runs `guard → typecheck → lint → test` on every push/PR.

---

## v1 scope boundary

This repo is intentionally small and sharp. **Built in v1:** core engine, ATS connectors
(Greenhouse/Lever/Ashby), pure-HTTP tech-stack detector, one firmographic stub, and the REST API.

**Explicitly NOT in v1** (see `.cursor/rules/60-scope-guard.mdc`):

- Any UI, widget, or dashboard.
- Transcription / audio / video / personalization features.
- Real firmographic scraping or reselling a paid data provider.
- n8n node, Clay integration, or MCP server (adapter boundary is stubbed only).
- Auth/billing beyond an API-key check; CRM-specific integrations.

---

## Live demo & embeddable widget

The deployed app ships a public demo so anyone can try the engine without an API key:

- **Demo page** at `/` — enter a domain, see live signals + tech stack + evidence.
- **Public proxy** `POST /api/demo` — keyless. The server holds the API key and the
  LLM/Upstash credentials; requests are rate-limited per IP and cached. CORS-enabled
  so the widget can call it from allowed origins.
- **Embeddable widget** at `/widget.js` — drop it on any site:

```html
<script src="https://YOUR-DEPLOYMENT/widget.js" data-domain="acme.com"></script>
```

Optional attributes: `data-domain` (prefill) and `data-target="#css-selector"` (mount
point). The widget renders in an isolated Shadow DOM and calls `/api/demo` on the
origin it was served from.

Demo-specific env vars (see [.env.example](.env.example)): `DEMO_RATE_LIMIT_MAX`,
`DEMO_RATE_LIMIT_WINDOW_MS`, and `DEMO_ALLOWED_ORIGINS` (comma-separated; `*` = any).
For cost/abuse control on a public demo, set the `UPSTASH_REDIS_REST_*` vars so repeated
lookups are served from cache.

> Note: the JSON API (`/api/analyze`, key-protected) and the public demo (`/api/demo`,
> keyless) share the same engine. The demo UI is a layer on top of the v1 API surface.

## Deploying to Vercel

The repo root is the Next.js app, so import the GitHub repo into Vercel and deploy
with defaults — **leave Root Directory as the repository root** (do not set it to a
subfolder). Vercel auto-detects Next.js (pnpm workspace install is automatic via
`pnpm-workspace.yaml`) and builds `/`, `/api/health`, and `/api/analyze` as functions.

Set the runtime env vars in Vercel (Settings -> Environment Variables): at minimum
`SIGNAL_ENGINE_API_KEYS` and an LLM key (`OPENAI_API_KEY` or `ANTHROPIC_API_KEY` with
`LLM_PROVIDER`); optionally `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`.

## License

Apache-2.0. See [LICENSE](LICENSE).
