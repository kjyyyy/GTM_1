import { z } from "zod";
import type { RawRecord, Source, SourceContext, Target } from "@signal-engine/core";
import { deriveSlug, fetchJson, jobRecord, JobPosting, stripHtml } from "./job";

// Public Lever postings API. Docs: https://github.com/lever/postings-api
const LeverPosting = z.object({
  id: z.string(),
  text: z.string(),
  hostedUrl: z.string(),
  applyUrl: z.string().optional(),
  descriptionPlain: z.string().optional(),
  description: z.string().optional(),
  categories: z
    .object({
      team: z.string().optional(),
      department: z.string().optional(),
      location: z.string().optional(),
      commitment: z.string().optional(),
    })
    .partial()
    .optional(),
});

const LeverResponse = z.array(LeverPosting);

export function leverUrl(slug: string): string {
  return `https://api.lever.co/v0/postings/${slug}?mode=json`;
}

export const lever: Source = {
  name: "lever",
  kind: "ats",
  async collect(target: Target, ctx: SourceContext): Promise<RawRecord[]> {
    const slug = ctx.env.LEVER_ACCOUNT ?? deriveSlug(target);
    if (!slug) return [];

    const json = await fetchJson(leverUrl(slug), ctx);
    if (json === null) return [];

    const parsed = LeverResponse.safeParse(json);
    if (!parsed.success) return [];

    const fetchedAt = new Date().toISOString();
    const records: RawRecord[] = [];
    for (const post of parsed.data) {
      const description =
        post.descriptionPlain ?? (post.description ? stripHtml(post.description) : "");
      const posting = JobPosting.safeParse({
        title: post.text,
        location: post.categories?.location,
        department: post.categories?.department ?? post.categories?.team,
        description,
        url: post.hostedUrl,
      });
      if (posting.success) records.push(jobRecord("lever", posting.data, fetchedAt));
    }
    return records;
  },
};
