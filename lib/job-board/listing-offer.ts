import type { D1Database } from "@/cloudflare-env";
import { featuredQuote, inboxOffer, renewalQuote, spotsLeft } from "./featured";
import { canFeature, canRenew, listingPhase, type ListingFacts } from "./listing-state";
import type { ListingOffer, OfferRow } from "./listing-offer-terms";
import { payFigure } from "./showcase-display";

const ROW = "id, title, company, company_logo, deliverables, pay_per_video_usd, compensation_type";
type Row = { id: string; title: string; company: string; company_logo: string | null; deliverables: string; pay_per_video_usd: number | null; compensation_type: string };
type OfferJob = Row & { status: string; closing_at: string | null; featured_paid_at: string | null; featured_until: string | null; featured_refunded_at: string | null;
  featured_amount_cents: number | null; featured_spots: number | null; application_email: string | null; submitter_email: string | null };
const row = (job: Row): OfferRow => {
  const pay = payFigure(job);
  return { id: job.id, title: job.title, company: job.company, logo: job.company_logo, deliverables: job.deliverables, pay: pay.value, unit: pay.unit };
};

/** Today's Featured price, and whether a place is free. */
export async function featuredPrice(db: D1Database, now = new Date().toISOString()) {
  const { each, activeFeatured } = await featuredQuote(db, 1, now);
  return { cents: each[0], full: !spotsLeft(activeFeatured) };
}

/** What the poster can buy for one of their live listings: Featured, or more days of it. Null when there is nothing to offer. */
export async function listingOffer(db: D1Database, jobId: string, userId: string, now = new Date().toISOString()): Promise<ListingOffer | null> {
  const job = await db.prepare(`SELECT ${ROW}, status, closing_at, featured_paid_at, featured_until, featured_refunded_at, featured_amount_cents, featured_spots, application_email, submitter_email
    FROM board_jobs WHERE id=? AND submitter_user_id=? AND edit_of IS NULL`).bind(jobId, userId).first<OfferJob>();
  if (!job) return null;
  const facts: ListingFacts = { status: job.status, closingAt: job.closing_at, featuredPaidAt: job.featured_paid_at, featuredUntil: job.featured_until, featuredRefundedAt: job.featured_refunded_at };
  if (!["live", "closing"].includes(listingPhase(facts, now))) return null;
  const base = { jobId: job.id, title: job.title, inboxEmail: inboxOffer(job), featuredUntil: job.featured_until };
  if (canRenew(facts, now)) {
    const quote = await renewalQuote(db, job, now);
    return { ...base, kind: "renew", cents: quote.cents, keepsPrice: quote.keepsPrice, full: !quote.spotFree, running: quote.holding, rows: [] };
  }
  if (!canFeature(facts, now)) return null;
  const [price, others] = await Promise.all([featuredPrice(db, now),
    db.prepare(`SELECT ${ROW} FROM board_jobs WHERE status='published' AND id<>? AND (closing_at IS NULL OR closing_at>?) AND (featured_until IS NULL OR featured_until<=?)
      ORDER BY published_at DESC, id LIMIT 2`).bind(job.id, now, now).all<Row>()]);
  return { ...base, kind: "feature", ...price, keepsPrice: false, running: false, rows: [job, ...others.results].map(row) };
}
