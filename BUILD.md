# Signal Engine — Cursor Build Harness (Option 3)

> Open-source, modular, self-hostable **signal & lead-intelligence engine**.
> Given a company domain, return interpreted B2B buying signals (hiring, tech-stack,
> growth, risk) in real time. Vercel-native, BYO-keys, transparent by design.

This document is the **single source of truth** for the build. It contains four things:

1. **The master prompt** — paste into Cursor (Cmd-K / chat) to kick off the repo.
2. **The spec with code contracts** — the interfaces/schemas the agent must conform to.
3. **The Cursor rules harness** — drop into `.cursor/rules/` to stop the agent drifting.
4. **The test plan + milestones** — incremental, with a hard scope guard.

---

## 0. How to use this file

1. Create an empty repo. Add this file as `BUILD.md`.
2. Create the seven rule files under `.cursor/rules/` (Section 3, copy verbatim).
3. Open Cursor, paste **Section 1 (Master Prompt)** into the agent.
4. Build **one milestone at a time** (Section 5). Do not let the agent jump ahead.
5. After every milestone, run `pnpm test` and `pnpm typecheck` before continuing.

---

## 1. Master Prompt (paste this into Cursor)

```
You are building an open-source TypeScript monorepo called `signal-engine`.

MISSION (one sentence, never change it):
Given a company domain, collect public data from pluggable sources and return a
normalized, evidence-backed set of B2B buying signals as JSON, in real time.

This is a developer primitive, NOT a platform. It is composable, self-hostable,
BYO-keys, and transparent — every signal carries the evidence and source URL it
was derived from. Read `BUILD.md` in full before writing any code, and obey every
rule in `.cursor/rules/`. If a request conflicts with `BUILD.md`, stop and ask.

NON-NEGOTIABLE CONSTRAINTS:
- Language: TypeScript, strict mode, no `any`, no `// @ts-ignore`.
- Validation: Zod at every boundary (input, connector output, final report).
- HTTP only. NEVER use Playwright, Puppeteer, or headless Chromium anywhere in
  runtime code. Tech-stack detection is pure HTTP (fetch HTML + headers, match
  against fingerprint JSON).
- Vercel-native. API handlers are synchronous and return in seconds. No long-
  running work inside a request handler. Anything batch goes through Cron/Workflows.
- BYO secrets via env vars only. Never hardcode or commit a key. Never log secrets.
- Every external call goes THROUGH the engine/registry. API routes never call a
  data source directly.
- The final output ALWAYS validates against the `SignalReport` Zod schema.

SCOPE FOR v1 (build ONLY this — see rule 60-scope-guard):
- Core engine: Source interface, registry, interpretation layer, report assembly.
- Connectors: Greenhouse, Lever, Ashby (job postings), and a pure-HTTP tech-stack
  detector. One optional firmographic connector STUB (interface only, BYO key).
- One distribution surface: a REST API on Next.js (App Router) for Vercel.
- Full test suite (Vitest) with fixtures and mocked LLM/HTTP.

OUT OF SCOPE for v1 (do NOT build, even if asked mid-stream — flag instead):
- Any UI / widget frontend / dashboard.
- The multimedia/transcription/personalization engine (that is a separate product).
- Real firmographic scraping or reselling a paid data API.
- n8n node, Clay integration, MCP server (these are LATER milestones — stub the
  adapter boundary only).
- Auth/billing beyond a simple API-key check. CRM-specific integrations.

Work milestone by milestone as defined in BUILD.md Section 5. After each milestone,
ensure `pnpm typecheck` and `pnpm test` pass before moving on. Do not scaffold
future milestones early.

Start with Milestone 0 (repo scaffold). Confirm the file tree against BUILD.md
Section 4 before writing implementation code.
```

---

## 2. Spec & Code Contracts

These are **binding**. The agent must implement these exact shapes; tests assert them.

### 2.1 Canonical user journey (this is what "done" means — do not add steps)

```
1. Caller sends  POST /api/analyze  { domain: "acme.com" }  with header  x-api-key.
2. API route validates the key and the body, then calls engine.analyze(target).
3. Engine looks up the enabled Sources, runs them IN PARALLEL to collect RawRecords.
4. Interpreters convert RawRecords -> Signal[]:
     - tech-stack: deterministic fingerprint match (no LLM).
     - job-postings: one LLM `generateObject` pass over the configurable taxonomy.
5. Engine assembles a SignalReport (signals + techStack + per-source errors),
   applies the optional cache, and returns JSON. Total latency: a few seconds.
6. OUTBOUND VARIANT (later milestone): a Cron/Workflow calls engine.analyze over a
   list of domains and POSTs each report to a generic webhook. SAME engine, no UI.
```

If a feature is not on this journey, it is out of scope for v1.

### 2.2 Core types (`packages/core/src/types.ts`)

```ts
import { z } from "zod";

export const SignalCategory = z.enum(["hiring", "tech", "growth", "risk"]);
export type SignalCategory = z.infer<typeof SignalCategory>;

// Tunable taxonomy keys — extend in config, not in code.
export const SignalType = z.enum([
  "gtm_team_buildout",     // hiring SDRs/AEs/RevOps
  "crm_migration",         // JD mentions moving CRMs
  "tool_churn",            // removing/replacing a known tool
  "engineering_expansion", // hiring surge in eng
  "uses_competitor_tool",  // tech-stack contains a competitor
  "uses_target_tool",      // tech-stack contains an integration target
  "modern_stack",          // signal-relevant stack composition
]);
export type SignalType = z.infer<typeof SignalType>;

export const Evidence = z.object({
  connector: z.string(),           // e.g. "greenhouse"
  url: z.string().url(),           // where the fact came from
  snippet: z.string().max(500),    // the raw text/fact that justifies the signal
  fetchedAt: z.string().datetime(),
});

export const Signal = z.object({
  type: SignalType,
  category: SignalCategory,
  confidence: z.number().min(0).max(1),
  summary: z.string().max(280),    // one human-readable line
  evidence: Evidence,              // transparency: never empty
});
export type Signal = z.infer<typeof Signal>;

export const TechStackEntry = z.object({
  name: z.string(),
  category: z.string(),            // from fingerprint ruleset
  confidence: z.number().min(0).max(1),
  detectedVia: z.enum(["header", "html", "cookie", "script"]),
});

export const ConnectorError = z.object({
  connector: z.string(),
  message: z.string(),
  fatal: z.boolean(),              // false = partial failure, report still returned
});

export const Target = z.object({
  domain: z.string().regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/i),
  companyName: z.string().optional(),
});
export type Target = z.infer<typeof Target>;

export const SignalReport = z.object({
  target: Target,
  generatedAt: z.string().datetime(),
  signals: z.array(Signal),
  techStack: z.array(TechStackEntry),
  errors: z.array(ConnectorError),  // partial-failure transparency, never throws
});
export type SignalReport = z.infer<typeof SignalReport>;
```

### 2.3 The plugin interface (`packages/core/src/source.ts`)

This interface IS the modularity. A new data source = a new `Source`. Nothing else changes.

```ts
import type { Target } from "./types";

export interface RawRecord {
  connector: string;
  url: string;
  fetchedAt: string;
  data: unknown;              // connector-specific; interpreters narrow it
}

export interface SourceContext {
  fetch: typeof fetch;        // injected for testability (mock in tests)
  signal?: AbortSignal;       // for timeouts
  env: Readonly<Record<string, string | undefined>>;
}

export type SourceKind = "ats" | "techstack" | "firmographic";

export interface Source {
  readonly name: string;            // unique, e.g. "greenhouse"
  readonly kind: SourceKind;
  /** Collect raw records for a target. MUST NOT throw for "not found" — return []. */
  collect(target: Target, ctx: SourceContext): Promise<RawRecord[]>;
}

export interface Interpreter {
  readonly name: string;
  readonly kind: SourceKind;
  /** Map raw records -> typed signals (or tech entries via the report assembler). */
  interpret(records: RawRecord[], ctx: InterpretContext): Promise<InterpretResult>;
}

export interface InterpretResult {
  signals?: import("./types").Signal[];
  techStack?: import("./types").TechStackEntry[];
}

export interface InterpretContext {
  llm: LlmClient;             // provider-agnostic, BYO key (see 2.5)
  taxonomy: TaxonomyConfig;   // see 2.4 — the "you define the rule" surface
}
```

### 2.4 Taxonomy config (`packages/core/src/taxonomy.ts`) — the transparency surface

```ts
// This is what makes the engine tunable & transparent vs a black box.
// Operators edit THIS to change what counts as a signal — not the code.
export interface TaxonomyEntry {
  type: string;          // matches SignalType
  category: "hiring" | "tech" | "growth" | "risk";
  description: string;   // fed verbatim into the LLM prompt
  examples: string[];    // few-shot anchors
  minConfidence: number; // drop weaker inferences
}

export type TaxonomyConfig = TaxonomyEntry[];

export const DEFAULT_TAXONOMY: TaxonomyConfig = [
  {
    type: "gtm_team_buildout",
    category: "hiring",
    description: "Company is hiring SDR, AE, RevOps, or GTM-engineering roles, indicating sales-motion investment.",
    examples: ["Hiring 3 SDRs", "Open role: Head of RevOps"],
    minConfidence: 0.6,
  },
  {
    type: "crm_migration",
    category: "tech",
    description: "A job description mentions migrating to/from a CRM (Salesforce, HubSpot, etc.).",
    examples: ["Lead our migration from Salesforce to HubSpot"],
    minConfidence: 0.7,
  },
  // ... operators extend here. Keep code generic over this list.
];
```

### 2.5 Provider-agnostic LLM (`packages/core/src/llm.ts`)

```ts
import { z } from "zod";

// Thin wrapper over the Vercel AI SDK's generateObject so providers are swappable
// via env (OPENAI_API_KEY / ANTHROPIC_API_KEY / etc.). In tests, inject a fake.
export interface LlmClient {
  extract<T>(args: {
    schema: z.ZodType<T>;
    system: string;
    prompt: string;
  }): Promise<T>;
}
```

### 2.6 Engine (`packages/core/src/engine.ts`)

```ts
import { SignalReport, Target } from "./types";
// Engine.analyze:
//  - resolve enabled Sources from the registry
//  - Promise.allSettled over source.collect() (parallel, per-source timeout)
//  - rejected/failed sources -> ConnectorError{ fatal:false }, NEVER throw the run
//  - group records by kind, run the matching Interpreter
//  - clamp confidences, drop below taxonomy.minConfidence
//  - assemble + Zod-parse the SignalReport before returning (invariant)
//  - optional Cache (interface; default no-op)
export interface Cache {
  get(key: string): Promise<SignalReport | null>;
  set(key: string, value: SignalReport, ttlSeconds: number): Promise<void>;
}
```

### 2.7 REST contract (`apps/api/app/api/analyze/route.ts`)

```
POST /api/analyze
Headers: x-api-key: <tenant key>            (required)
Body:    { "domain": "acme.com", "companyName"?: "Acme" }

200 -> SignalReport (validates against schema 2.2)
400 -> { error: "invalid_request", issues: ZodIssue[] }
401 -> { error: "unauthorized" }
429 -> { error: "rate_limited", retryAfter: number }
500 -> { error: "internal" }                (only for true bugs; partial source
                                              failures are 200 with errors[])
```

---

## 3. Cursor Rules Harness (`.cursor/rules/`)

Create each file verbatim. `alwaysApply: true` rules load on every request and are
your primary anti-drift mechanism.

### `.cursor/rules/00-project-context.mdc`

```mdc
---
description: Project mission and global guardrails. Always loaded.
alwaysApply: true
---
# Mission
Given a company domain, collect public data from pluggable Sources and return a
normalized, evidence-backed SignalReport as JSON, in real time. A developer
primitive, not a platform: composable, self-hostable, BYO-keys, transparent.

# Always true
- TypeScript strict. No `any`, no `@ts-ignore`, no non-null `!` to dodge types.
- Zod validates every boundary; the final output MUST parse as `SignalReport`.
- Every Signal MUST include non-empty `evidence` with a real source URL.
- BYO secrets via env only. Never hardcode, log, or commit a secret.
- If a request conflicts with BUILD.md, STOP and ask — do not improvise scope.
```

### `.cursor/rules/10-architecture.mdc`

```mdc
---
description: Module boundaries and the plugin pattern.
alwaysApply: true
---
- Data flow is one direction: Source.collect -> RawRecord[] -> Interpreter ->
  Signal[]/TechStackEntry[] -> Engine assembles SignalReport.
- API routes NEVER call a data source or external API directly. They call the
  engine only.
- New data source = new `Source` implementation registered in the registry.
  Do not special-case sources inside the engine.
- The engine must be transport-agnostic and have zero Next.js imports.
- Partial failure is normal: a failing source becomes ConnectorError{fatal:false};
  the run still returns a report. Only true bugs throw.
```

### `.cursor/rules/20-typescript.mdc`

```mdc
---
description: TypeScript conventions.
globs: ["**/*.ts", "**/*.tsx"]
---
- Export types via `import type`. Prefer `interface` for object contracts.
- All public functions have explicit return types.
- Parse, don't assume: validate unknown data with Zod before use.
- No default exports in packages/core (named exports only).
- Errors are typed; never `catch (e)` and swallow — log to ConnectorError or rethrow.
```

### `.cursor/rules/30-connectors.mdc`

```mdc
---
description: Rules for data-source connectors.
globs: ["packages/connectors/**"]
---
- Each connector implements `Source` and lives in its own folder with a fixture.
- Use ONLY public, documented endpoints (Greenhouse job board JSON, Lever postings
  API, Ashby public API). No auth-walled scraping. No LinkedIn.
- "Not found" / empty / 404 returns `[]`, never throws.
- Network timeouts via the injected AbortSignal; default 5s per source.
- Tech-stack detection is PURE HTTP: fetch HTML + response headers, match against
  the fingerprint JSON. NEVER import Playwright/Puppeteer/Chromium.
- Use `ctx.fetch`, never global fetch directly (so tests can mock it).
```

### `.cursor/rules/40-testing.mdc`

```mdc
---
description: Test requirements. No merge without tests.
globs: ["**/*.ts"]
---
- Vitest. Every connector, interpreter, and the engine has unit tests.
- HTTP is mocked with fixtures (no live network in tests). LLM calls are mocked
  with a fake LlmClient — never hit a real model in tests.
- Required invariant test: any SignalReport the engine produces MUST pass
  `SignalReport.parse(...)`.
- Cover the unhappy paths: 404/empty source, malformed payload, one source failing
  (-> partial report), confidence below taxonomy minimum (-> dropped).
- A new Source is not "done" until it has: a fixture, a parse-success test, and an
  empty/404 test.
```

### `.cursor/rules/50-vercel.mdc`

```mdc
---
description: Vercel / runtime constraints.
globs: ["apps/api/**"]
---
- API handlers are synchronous request/response and must return within seconds.
- No long-running loops or batch work inside a handler. Batch = Cron/Workflows
  (a LATER milestone), calling the SAME engine.
- Stream nothing unless required; this is a JSON API.
- No headless browser, no native binaries that need Chromium.
- Read config from env; assume edge/node serverless with ephemeral filesystem.
```

### `.cursor/rules/60-scope-guard.mdc`

```mdc
---
description: Hard scope guard. Read before adding anything new.
alwaysApply: true
---
BUILD ONLY (v1): core engine, ATS connectors (Greenhouse/Lever/Ashby), pure-HTTP
tech-stack detector, one firmographic STUB, and the REST API. Full tests.

DO NOT BUILD in v1 (stop and flag if a task implies these):
- Any UI, widget, or dashboard.
- Transcription / audio / video / personalization features.
- Real firmographic scraping or reselling a paid data provider.
- n8n node, Clay integration, MCP server (stub the adapter boundary only).
- Auth/billing beyond an API-key check; CRM-specific integrations.

If asked to add scope, respond: "This is outside v1 scope per 60-scope-guard.
Confirm you want to expand scope and which milestone it belongs to."
```

---

## 4. Repo structure (confirm before writing code)

```
signal-engine/
  package.json                 # pnpm workspace root
  pnpm-workspace.yaml
  tsconfig.base.json
  vitest.config.ts
  .cursor/rules/               # the 7 files from Section 3
  BUILD.md                     # this document
  packages/
    core/
      src/
        types.ts               # 2.2
        source.ts              # 2.3
        taxonomy.ts            # 2.4
        llm.ts                 # 2.5
        registry.ts            # holds enabled Sources/Interpreters
        engine.ts              # 2.6
        cache.ts               # Cache interface + NoopCache
        index.ts               # public API surface
      test/
        engine.test.ts
        schema-invariant.test.ts
    connectors/
      src/
        ats/
          greenhouse.ts
          lever.ts
          ashby.ts
          jobs-interpreter.ts  # LLM-backed, uses taxonomy
        techstack/
          fingerprint.ts       # pure-HTTP matcher
          fingerprints.json    # MIT ruleset subset
          tech-interpreter.ts  # deterministic
        firmographic/
          stub.ts              # interface only, BYO key
      test/
        fixtures/              # captured JSON/HTML responses
        greenhouse.test.ts
        lever.test.ts
        ashby.test.ts
        fingerprint.test.ts
        jobs-interpreter.test.ts
  apps/
    api/                       # Next.js App Router, deploy target = Vercel
      app/api/analyze/route.ts # 2.7
      app/api/health/route.ts
      lib/auth.ts              # x-api-key check
      lib/ratelimit.ts         # pluggable; default in-memory, Upstash optional
      test/
        analyze.route.test.ts
      vercel.json              # maxDuration, fluid compute notes
```

---

## 5. Milestones (build strictly in order)

**M0 — Scaffold.** pnpm workspace, tsconfig, vitest, ESLint/Prettier, the 7 rule
files, empty package skeletons matching Section 4. CI runs `typecheck` + `test`.
*Done when:* `pnpm test` runs (zero tests ok) and `pnpm typecheck` passes.

**M1 — Core contracts.** Implement `types.ts`, `source.ts`, `taxonomy.ts`, `llm.ts`,
`cache.ts`, `registry.ts`, and `engine.ts` (with a fake source). Write
`schema-invariant.test.ts` and `engine.test.ts` (parallelism + partial failure).
*Done when:* engine returns a schema-valid report from a fake source; partial
failure produces `errors[]` without throwing.

**M2 — ATS connectors.** Greenhouse, then Lever, then Ashby. Each with a fixture +
parse test + empty/404 test. Then `jobs-interpreter.ts` using a MOCKED `LlmClient`.
*Done when:* fixtures map to expected Signals; below-min-confidence dropped.

**M3 — Tech-stack detector.** `fingerprint.ts` (HTTP only) + a small
`fingerprints.json` subset + `tech-interpreter.ts` (deterministic). Tests on a saved
HTML/header fixture.
*Done when:* known signatures detected; unknown site returns `[]`; no Chromium.

**M4 — REST API.** `/api/analyze` (auth → validate → engine → report), `/api/health`,
api-key check, in-memory rate limit, `vercel.json`. Route test covers 200/400/401/429.
*Done when:* end-to-end request returns a schema-valid report; bad inputs handled.

**M5 — Firmographic stub + cache adapter.** Firmographic `Source` interface-only stub
(documented BYO key, returns `[]` if unconfigured). Optional Upstash `Cache` impl
behind the interface; default stays NoopCache.
*Done when:* engine runs identically with stub present; cache hit/miss tested.

**M6 (optional, flag first) — Outbound + adapters.** Vercel Cron/Workflow that calls
`engine.analyze` over a domain list and POSTs each report to a generic webhook. Stub
the n8n/Clay/MCP adapter boundary ONLY. No new core logic.

---

## 6. Test plan (explicit cases)

**Connectors (per ATS):**
- parses a valid fixture into `RawRecord[]` with correct `url`/`fetchedAt`.
- 404 / empty board → `[]` (no throw).
- malformed JSON → `[]` + does not crash the run.
- respects timeout via AbortSignal.

**Tech-stack:**
- header/script signatures matched to correct `name`/`category`/`detectedVia`.
- site with no known signatures → `[]`.
- never imports a browser engine (lint/grep assertion in CI).

**Jobs interpreter (LLM mocked):**
- given fixture records + a fake LlmClient returning a known object, produces the
  expected Signals.
- confidence clamped to [0,1]; entries below `minConfidence` removed.
- every produced Signal has non-empty `evidence.url`.
- LLM unavailable → returns `[]` gracefully (no throw), logged as ConnectorError.

**Engine:**
- two sources, one rejects → report returned with one `errors[]` entry, `fatal:false`.
- sources run in parallel (assert via timing/mock call order).
- final object passes `SignalReport.parse` (the invariant).
- cache hit returns cached report without re-running sources.

**API route:**
- valid key + body → 200 + schema-valid report.
- missing/invalid key → 401.
- malformed body → 400 with Zod issues.
- over rate limit → 429 with `retryAfter`.

**Global invariants (CI):**
- grep guard: no `playwright|puppeteer|chromium` in `packages/**` or `apps/**`.
- grep guard: no hardcoded `sk-`/`key=` secrets.
- every exported engine path ends in a `SignalReport.parse`.

---

## 7. Definition of Done (v1)

- `pnpm typecheck`, `pnpm lint`, `pnpm test` all green; coverage on core + connectors.
- `POST /api/analyze` deployed to Vercel returns a schema-valid `SignalReport` for a
  real domain in a few seconds.
- A new data source can be added by implementing `Source` + registering it, with no
  engine changes — proven by the existing connectors all sharing one code path.
- README documents: the journey (2.1), env vars, how to add a connector, and the
  explicit v1 scope boundary.
- No item from `60-scope-guard`'s "do not build" list is present.
