// This is what makes the engine tunable & transparent vs a black box.
// Operators edit THIS to change what counts as a signal — not the code.
export interface TaxonomyEntry {
  type: string; // matches SignalType
  category: "hiring" | "tech" | "growth" | "risk";
  description: string; // fed verbatim into the LLM prompt
  examples: string[]; // few-shot anchors
  minConfidence: number; // drop weaker inferences
}

export type TaxonomyConfig = TaxonomyEntry[];

export const DEFAULT_TAXONOMY: TaxonomyConfig = [
  {
    type: "gtm_team_buildout",
    category: "hiring",
    description:
      "Company is hiring SDR, AE, RevOps, or GTM-engineering roles, indicating sales-motion investment.",
    examples: ["Hiring 3 SDRs", "Open role: Head of RevOps"],
    minConfidence: 0.6,
  },
  {
    type: "crm_migration",
    category: "tech",
    description:
      "A job description mentions migrating to/from a CRM (Salesforce, HubSpot, etc.).",
    examples: ["Lead our migration from Salesforce to HubSpot"],
    minConfidence: 0.7,
  },
  {
    type: "engineering_expansion",
    category: "hiring",
    description:
      "Company has a surge of open engineering roles, indicating product/platform investment.",
    examples: ["Hiring 10 backend engineers", "Open role: Staff Platform Engineer"],
    minConfidence: 0.6,
  },
  {
    type: "tool_churn",
    category: "risk",
    description:
      "A job description signals removing, replacing, or deprecating a known tool.",
    examples: ["Migrate us off Marketo", "Sunset our legacy billing system"],
    minConfidence: 0.7,
  },
  // ... operators extend here. Keep code generic over this list.
];
