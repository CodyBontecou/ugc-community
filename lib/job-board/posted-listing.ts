import type { D1Database } from "@/cloudflare-env";
import { featuredPrice } from "./listing-offer";
import { payFigure } from "./showcase-display";

/** What the "in the review queue" screen shows when a brand comes back from the checkout opened by the job form. */
export type PostedListing = { id: string; title: string; company: string; deliverables: string; pay: string; submittedAt: string; paid: boolean; cents: number; full: boolean };

/** One of the poster's own new listings, by the id in the checkout's return link. Null when it isn't theirs or can't be featured any more. */
export async function postedListing(db: D1Database, jobId: string, userId: string, now = new Date().toISOString()): Promise<PostedListing | null> {
  const job = await db.prepare(`SELECT id, title, company, deliverables, pay_per_video_usd, compensation_type, created_at, featured_paid_at FROM board_jobs
    WHERE id=? AND submitter_user_id=? AND edit_of IS NULL AND status='pending_review' AND featured_refunded_at IS NULL AND (closing_at IS NULL OR closing_at>?)`)
    .bind(jobId, userId, now).first<{ id: string; title: string; company: string; deliverables: string | null; pay_per_video_usd: number | null; compensation_type: string; created_at: string; featured_paid_at: string | null }>();
  if (!job) return null;
  const pay = payFigure(job);
  return { id: job.id, title: job.title, company: job.company, deliverables: (job.deliverables || "").split("\n")[0].trim().replace(/\.$/, ""), pay: `${pay.value} ${pay.unit}`.trim(),
    submittedAt: job.created_at, paid: Boolean(job.featured_paid_at), ...await featuredPrice(db, now) };
}
