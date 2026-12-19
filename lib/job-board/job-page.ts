import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { PUBLIC_FIELDS, VISIBLE, visibleBindings } from "./search";

/** A published job as its public page shows it, with the extras its JobPosting markup needs. */
export interface PublicJob extends BoardJob {
  company_website: string | null;
  applicant_countries: string | null;
  /** From a structured submission's pay terms; NULL for listings published before the structured form. */
  pay_unit: string | null;
  pay_currency: string | null;
  /** The structured form's video count and period ("month", "campaign", ...); NULL on older listings. */
  videos?: number | null;
  video_period?: string | null;
}

/** One open, published job, or null once it is closed, expired, or was never published (the page then 404s). */
const JOB_ID = /^[a-zA-Z0-9-]{1,100}$/;

export async function publicJob(db: D1Database, id: string, now = new Date().toISOString()) {
  if (!JOB_ID.test(id)) return null;
  return db.prepare(`SELECT ${PUBLIC_FIELDS}, company_website, applicant_countries, example_videos,
      json_extract(submission_terms, '$.pay.unit') AS pay_unit, json_extract(submission_terms, '$.pay.currency') AS pay_currency,
      json_extract(submission_terms, '$.deliverables.videos') AS videos, json_extract(submission_terms, '$.deliverables.per') AS video_period
    FROM board_jobs WHERE id=? AND ${VISIBLE}`).bind(id, ...visibleBindings(now)).first<PublicJob>();
}

/** Every open job page, for the job sitemap. Ids publicJob would refuse are left out: their pages would 404. */
export async function sitemapJobs(db: D1Database, now = new Date().toISOString()) {
  const rows = await db.prepare(`SELECT id, updated_at FROM board_jobs WHERE ${VISIBLE} ORDER BY published_at DESC LIMIT 5000`)
    .bind(...visibleBindings(now)).all<{ id: string; updated_at: string }>();
  return rows.results.filter(row => JOB_ID.test(row.id));
}
