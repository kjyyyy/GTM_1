import { z } from "zod";
import type { RawRecord, Source, SourceContext, Target } from "@signal-engine/core";
import { deriveSlug, fetchJson, jobRecord, JobPosting, stripHtml } from "./job";

// Public Ashby posting API. Docs: https://developers.ashbyhq.com/docs/public-job-posting-api
const AshbyJob = z.object({
  title: z.string(),
  location: z.string().optional(),
  department: z.string().optional(),
  team: z.string().optional(),
  descriptionPlain: z.string().optional(),
  descriptionHtml: z.string().optional(),
  jobUrl: z.string().optional(),
  applyUrl: z.string().optional(),
});

const AshbyResponse = z.object({ jobs: z.array(AshbyJob) });

export function ashbyUrl(slug: string): string {
  return `https://api.ashbyhq.com/posting-api/job-board/${slug}`;
}

export const ashby: Source = {
  name: "ashby",
  kind: "ats",
  async collect(target: Target, ctx: SourceContext): Promise<RawRecord[]> {
    const slug = ctx.env.ASHBY_JOB_BOARD ?? deriveSlug(target);
    if (!slug) return [];

    const json = await fetchJson(ashbyUrl(slug), ctx);
    if (json === null) return [];

    const parsed = AshbyResponse.safeParse(json);
    if (!parsed.success) return [];

    const fetchedAt = new Date().toISOString();
    const records: RawRecord[] = [];
    for (const job of parsed.data.jobs) {
      const description =
        job.descriptionPlain ?? (job.descriptionHtml ? stripHtml(job.descriptionHtml) : "");
      const posting = JobPosting.safeParse({
        title: job.title,
        location: job.location,
        department: job.department ?? job.team,
        description,
        url: job.jobUrl ?? job.applyUrl,
      });
      if (posting.success) records.push(jobRecord("ashby", posting.data, fetchedAt));
    }
    return records;
  },
};
