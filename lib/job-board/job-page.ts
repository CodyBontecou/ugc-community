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
  /** Past its closing date: the page stays up, marked closed, with no way to apply. */
  closed?: boolean;
}

const JOB_ID = /^[a-zA-Z0-9-]{1,100}$/;

/**
 * One published job: open, or past its closing date (closed: true). Expired listings keep their page because AI answers
 * and shared links still point at them: a 404 lost those visitors (2026-12-25: ChatGPT fetched three expired jobs ~55 times
 * in 3 days). Null for anything never published or taken off the board (status closed, rejected, back in review): those 404.
 */
export async function publicJob(db: D1Database, id: string, now = new Date().toISOString()): Promise<PublicJob | null> {
  if (!JOB_ID.test(id)) return null;
  const row = await db.prepare(`SELECT ${PUBLIC_FIELDS}, company_website, applicant_countries, example_videos,
      json_extract(submission_terms, '$.pay.unit') AS pay_unit, json_extract(submission_terms, '$.pay.currency') AS pay_currency,
      json_extract(submission_terms, '$.deliverables.videos') AS videos, json_extract(submission_terms, '$.deliverables.per') AS video_period,
      NOT (${VISIBLE}) AS closed
    FROM board_jobs WHERE id=? AND status='published' AND published_at IS NOT NULL`).bind(...visibleBindings(now), id).first<Omit<PublicJob, "closed"> & { closed: number }>();
  return row && { ...row, closed: Boolean(row.closed) };
}

/** Every open job page, for the job sitemap. Ids publicJob would refuse are left out: their pages would 404. */
export async function sitemapJobs(db: D1Database, now = new Date().toISOString()) {
  const rows = await db.prepare(`SELECT id, updated_at FROM board_jobs WHERE ${VISIBLE} ORDER BY published_at DESC LIMIT 5000`)
    .bind(...visibleBindings(now)).all<{ id: string; updated_at: string }>();
  return rows.results.filter(row => JOB_ID.test(row.id));
}
