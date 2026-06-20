import { z } from "zod";
import type { RawRecord, Source, SourceContext, Target } from "@signal-engine/core";
import { deriveSlug, fetchJson, jobRecord, JobPosting, stripHtml } from "./job";

// Public Greenhouse job board API. Docs: https://developers.greenhouse.io/job-board.html
const GreenhouseJob = z.object({
  id: z.number(),
  title: z.string(),
  absolute_url: z.string(),
  updated_at: z.string().optional(),
  content: z.string().optional(),
  location: z.object({ name: z.string().optional() }).partial().optional(),
  departments: z.array(z.object({ name: z.string().optional() })).optional(),
});

const GreenhouseResponse = z.object({ jobs: z.array(GreenhouseJob) });

export function greenhouseUrl(slug: string): string {
  return `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`;
}

export const greenhouse: Source = {
  name: "greenhouse",
  kind: "ats",
  async collect(target: Target, ctx: SourceContext): Promise<RawRecord[]> {
    const slug = ctx.env.GREENHOUSE_BOARD_TOKEN ?? deriveSlug(target);
    if (!slug) return [];

    const json = await fetchJson(greenhouseUrl(slug), ctx);
    if (json === null) return [];

    const parsed = GreenhouseResponse.safeParse(json);
    if (!parsed.success) return [];

    const fetchedAt = new Date().toISOString();
    const records: RawRecord[] = [];
    for (const job of parsed.data.jobs) {
      const posting = JobPosting.safeParse({
        title: job.title,
        location: job.location?.name,
        department: job.departments?.[0]?.name,
        description: job.content ? stripHtml(job.content) : "",
        url: job.absolute_url,
      });
      if (posting.success) records.push(jobRecord("greenhouse", posting.data, fetchedAt));
    }
    return records;
  },
};
