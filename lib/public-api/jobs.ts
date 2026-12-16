import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { listBoardJobs, PUBLIC_FIELDS, VISIBLE, visibleBindings } from "@/lib/job-board/search";
import { PAY_TYPES, safeLink, type BoardJob } from "@/lib/job-board/model";
import { PAY_MAX } from "@/lib/job-board/pay";
import { parseTags, TAGS } from "@/lib/job-board/tags";

export const searchSchema = z.object({
  q: z.string().max(100).default("").describe("Search company, title, or description; up to 100 characters."),
  // Kept so v1 clients that send it still work. Every listing is posted by a brand now, so "external" matches nothing.
  source: z.enum(["", "external", "direct"]).default("").describe("Deprecated, kept for compatibility: every listing is posted directly by a brand, so external returns no jobs and direct is the same as empty."),
  pay: z.enum(["", ...PAY_TYPES]).default("").describe("Compensation category; empty includes all categories."),
  page: z.number().int().min(1).max(10000).default(1).describe("One-based page number, with 20 results per page."),
  tag: z.enum(["", ...TAGS]).default("").describe("A platform (tiktok, instagram, youtube), niche (beauty, fitness, tech, ...) or worldwide; empty includes all."),
  minPay: z.number().int().min(1).max(PAY_MAX).optional().describe("Minimum guaranteed pay per video in approximate US dollars, 1 to 10000. Listings without guaranteed per-video pay are excluded when set."),
}).strict();
export const jobSchema = z.object({
  id: z.string(), url: z.string().url(), source: z.enum(["external", "direct"]).describe("Deprecated, kept for compatibility: always direct."), company: z.string(), title: z.string(), description: z.string(),
  compensation: z.object({ type: z.enum(PAY_TYPES), text: z.string(), cashAmount: z.number().nullable() }),
  deliverables: z.string(), eligibility: z.string(), usageRights: z.string(),
  applicationUrl: z.string().nullable(), sourceUrl: z.string().nullable().describe("Deprecated, kept for compatibility: always null."),
  closingAt: z.string().nullable(), sourcePublishedAt: z.string().nullable().describe("Deprecated, kept for compatibility: always null."), verifiedAt: z.string().nullable(), publishedAt: z.string().nullable(),
  tags: z.array(z.enum(TAGS)).describe("Platforms, niches and worldwide reach; each has a page at https://ugc.community/ugc-jobs/{tag}."),
});
export const jobsResultSchema = z.object({ jobs: z.array(jobSchema), total: z.number().int(), page: z.number().int(), pageSize: z.literal(20), next: z.string().nullable() });
export type SearchInput = z.infer<typeof searchSchema>;

// Explicit projection keeps submitter emails, review notes, and future private
// columns out of the REST, MCP, and CLI contracts, even if the row grows.
export function publicJob(row: BoardJob): z.infer<typeof jobSchema> {
  return jobSchema.parse({
    id: row.id, url: `https://ugc.community/jobs/${encodeURIComponent(row.id)}`, source: "direct", company: row.company, title: row.title, description: row.description,
    compensation: { type: row.compensation_type, text: row.compensation_text, cashAmount: row.cash_amount },
    deliverables: row.deliverables, eligibility: row.eligibility, usageRights: row.usage_rights,
    applicationUrl: safeLink(row.application_url), sourceUrl: null,
    closingAt: row.closing_at, sourcePublishedAt: null, verifiedAt: row.verified_at, publishedAt: row.published_at,
    tags: parseTags(row.tags),
  });
}

export async function searchPublicJobs(db: D1Database, input: SearchInput) {
  const result = input.source === "external" ? { jobs: [], total: 0, page: 1, pageSize: 20 } : await listBoardJobs(db, { ...input, minPay: input.minPay ?? null });
  const next = new URL("https://ugc.community/api/v1/jobs");
  for (const key of ["q", "source", "pay", "tag"] as const) if (input[key]) next.searchParams.set(key, input[key]);
  if (input.minPay) next.searchParams.set("minPay", String(input.minPay));
  next.searchParams.set("page", String(result.page + 1));
  return { jobs: result.jobs.map(publicJob), total: result.total, page: result.page, pageSize: 20 as const, next: result.page * result.pageSize < result.total ? next.href : null };
}

export async function getPublicJob(db: D1Database, id: string) {
  const now = new Date().toISOString();
  const row = await db.prepare(`SELECT ${PUBLIC_FIELDS} FROM board_jobs WHERE id=? AND ${VISIBLE}`).bind(id, ...visibleBindings(now)).first<BoardJob>();
  return row ? publicJob(row) : null;
}
