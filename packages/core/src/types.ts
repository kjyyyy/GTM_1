import { z } from "zod";

export const SignalCategory = z.enum(["hiring", "tech", "growth", "risk"]);
export type SignalCategory = z.infer<typeof SignalCategory>;

// Tunable taxonomy keys — extend in config, not in code.
export const SignalType = z.enum([
  "gtm_team_buildout", // hiring SDRs/AEs/RevOps
  "crm_migration", // JD mentions moving CRMs
  "tool_churn", // removing/replacing a known tool
  "engineering_expansion", // hiring surge in eng
  "uses_competitor_tool", // tech-stack contains a competitor
  "uses_target_tool", // tech-stack contains an integration target
  "modern_stack", // signal-relevant stack composition
]);
export type SignalType = z.infer<typeof SignalType>;

export const Evidence = z.object({
  connector: z.string(), // e.g. "greenhouse"
  url: z.string().url(), // where the fact came from
  snippet: z.string().max(500), // the raw text/fact that justifies the signal
  fetchedAt: z.string().datetime(),
});
export type Evidence = z.infer<typeof Evidence>;

export const Signal = z.object({
  type: SignalType,
  category: SignalCategory,
  confidence: z.number().min(0).max(1),
  summary: z.string().max(280), // one human-readable line
  evidence: Evidence, // transparency: never empty
});
export type Signal = z.infer<typeof Signal>;

export const TechStackEntry = z.object({
  name: z.string(),
  category: z.string(), // from fingerprint ruleset
  confidence: z.number().min(0).max(1),
  detectedVia: z.enum(["header", "html", "cookie", "script"]),
});
export type TechStackEntry = z.infer<typeof TechStackEntry>;

export const ConnectorError = z.object({
  connector: z.string(),
  message: z.string(),
  fatal: z.boolean(), // false = partial failure, report still returned
});
export type ConnectorError = z.infer<typeof ConnectorError>;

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
  errors: z.array(ConnectorError), // partial-failure transparency, never throws
});
export type SignalReport = z.infer<typeof SignalReport>;
