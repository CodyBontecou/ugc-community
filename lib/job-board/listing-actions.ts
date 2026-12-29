// What a poster can do with a listing after submitting it. Every action is scoped to the owner's account.
import type { D1Database } from "@/cloudflare-env";
import { extendedClosing, listingPhase, type ListingFacts } from "./listing-state";
import { COMMON_COUNTRIES } from "./structured-terms";
import type { StructuredSubmission } from "./structured";
import { parseExampleVideos } from "./example-videos-shared";
import { closeOpenEdit, OPEN_EDIT, openEdit } from "./listing-edits";
import { NICHES, parseTags } from "./tags";

export class ListingActionError extends Error {}

type OwnedRow = { id: string; status: string; closing_at: string | null; featured_paid_at: string | null; featured_until: string | null; featured_refunded_at: string | null };
const facts = (row: OwnedRow): ListingFacts => ({ status: row.status, closingAt: row.closing_at, featuredPaidAt: row.featured_paid_at, featuredUntil: row.featured_until, featuredRefundedAt: row.featured_refunded_at });

async function owned(db: D1Database, jobId: string, userId: string) {
  const row = await db.prepare("SELECT id,status,closing_at,featured_paid_at,featured_until,featured_refunded_at FROM board_jobs WHERE id=? AND submitter_user_id=? AND edit_of IS NULL")
    .bind(jobId, userId).first<OwnedRow>();
  if (!row) throw new ListingActionError("Listing not found");
  return row;
}

/** Takes a live listing out of the feed now. Its closing date becomes now, so every feed and apply check treats it as closed. */
export async function closeListingEarly(db: D1Database, jobId: string, userId: string, now = new Date().toISOString()) {
  const row = await owned(db, jobId, userId);
  if (!["live", "closing"].includes(listingPhase(facts(row), now))) throw new ListingActionError("Only a live listing can be closed early");
  // The status/closing guard makes a double click or a race with review a no-op instead of a second change.
  const result = await db.prepare("UPDATE board_jobs SET closing_at=?, updated_at=? WHERE id=? AND submitter_user_id=? AND status='published' AND closing_at>?")
    .bind(now, now, jobId, userId, now).run();
  if (!result.meta.changes) throw new ListingActionError("This listing changed. Reload and try again.");
  await closeOpenEdit(db, jobId, now);
  return { closingAt: now };
}

/**
 * Takes a listing out of the review queue before it is decided. It becomes a closed listing, which its owner can post
 * again. A Featured payment on a listing that never went live is refunded (refundRejectedFeatured; the caller runs it).
 */
export async function withdrawListing(db: D1Database, jobId: string, userId: string, now = new Date().toISOString()) {
  await owned(db, jobId, userId);
  // The status guard decides a race with review: whichever is saved first wins, and a review of the withdrawn one is refused.
  const result = await db.prepare(`UPDATE board_jobs SET status='closed', review_notes=trim(review_notes || char(10) || ?), updated_at=?
    WHERE id=? AND submitter_user_id=? AND edit_of IS NULL AND status='pending_review'`)
    .bind(`[Withdrawn by the brand ${now}]`, now, jobId, userId).run();
  if (!result.meta.changes) throw new ListingActionError("This listing isn’t waiting for review any more. Reload to see where it stands.");
  return { withdrawn: true };
}

/** Pushes a live listing's closing date out by two weeks, up to 90 days from today. */
export async function extendListing(db: D1Database, jobId: string, userId: string, now = new Date().toISOString()) {
  const row = await owned(db, jobId, userId);
  const next = extendedClosing(facts(row), now);
  if (!next) throw new ListingActionError(["live", "closing"].includes(listingPhase(facts(row), now)) ? "It already closes as late as a listing can" : "Only a live listing can be extended");
  const result = await db.prepare("UPDATE board_jobs SET closing_at=?, updated_at=? WHERE id=? AND submitter_user_id=? AND status='published' AND closing_at=?")
    .bind(next, now, jobId, userId, row.closing_at).run();
  if (!result.meta.changes) throw new ListingActionError("This listing changed. Reload and try again.");
  // An edit waiting for review was written against the old date; approving it must not undo the extension.
  await db.prepare(`UPDATE board_jobs SET closing_at=?, updated_at=? WHERE edit_of=? AND ${OPEN_EDIT} AND closing_at<?`).bind(next, now, jobId, next).run();
  return { closingAt: next };
}

/**
 * The /post-job form's fields for posting a listing again (or fixing a rejected one), as [name, value] pairs.
 * It becomes a new submission that goes through review; the closing date is left blank because the old one has passed.
 */
export async function relistDraft(db: D1Database, jobId: string, userId: string): Promise<[string, string][] | null> {
  const row = await db.prepare(`SELECT status,closing_at,company,title,description,application_url,application_email,submitter_email,company_website,submission_terms,company_logo,example_videos
    FROM board_jobs WHERE id=? AND submitter_user_id=?`).bind(jobId, userId)
    .first<{ status: string; closing_at: string | null; company: string; title: string; description: string; application_url: string; application_email: string | null; submitter_email: string | null; company_website: string | null; submission_terms: string | null; company_logo: string | null; example_videos: string | null }>();
  if (!row) return null;
  const out: [string, string][] = [];
  const put = (name: string, value: unknown) => { if (value !== null && value !== undefined && value !== "") out.push([name, String(value)]); };
  put("contactEmail", row.submitter_email); put("company", row.company); put("companyWebsite", row.company_website); put("companyLogo", row.company_logo);
  put("title", row.title); put("description", row.description);
  parseExampleVideos(row.example_videos).forEach((video, index) => { put(`exampleVideo${index + 1}`, video.url); put(`exampleVideoNote${index + 1}`, video.note); });
  // A listing being fixed keeps its closing date while it is still ahead; reposting a closed one leaves it blank.
  if (row.status === "needs_changes" && row.closing_at && row.closing_at > new Date().toISOString()) put("closingDate", row.closing_at.slice(0, 10));
  let terms: Omit<StructuredSubmission, "contactEmail" | "applicationEmail"> | null = null;
  try { terms = row.submission_terms ? JSON.parse(row.submission_terms) : null; } catch { terms = null; }
  if (terms?.pay) {
    const { pay, deliverables: d, eligibility: e, usage: u } = terms;
    put("compensationType", pay.type); put("payAmount", pay.amount); put("payUpTo", pay.upTo); put("payUnit", pay.unit); put("currency", pay.currency);
    put("commissionPercent", pay.commissionPercent); put("payVariable", pay.variable); put("payNotes", pay.notes);
    if (d) {
      put("videos", d.videos); put("videosPer", d.per); put("minSeconds", d.minSeconds); put("maxSeconds", d.maxSeconds);
      for (const platform of d.platforms || []) put("platforms", platform);
      put("postedFrom", d.postedFrom); put("revisions", d.revisions); put("deliveryDays", d.deliveryDays); put("deliverablesNotes", d.notes);
    }
    if (e) {
      if (e.worldwide) put("worldwide", "on");
      const common = new Set<string>(COMMON_COUNTRIES);
      for (const code of e.countries || []) if (common.has(code)) put("countries", code);
      put("otherCountries", (e.countries || []).filter(code => !common.has(code)).join(", "));
      put("minAge", e.minAge); put("languages", (e.languages || []).join(", ")); put("eligibilityNotes", e.notes);
    }
    if (u) {
      if (u.organic) put("usageOrganic", "on");
      if (u.paid) put("usagePaid", "on");
      if (u.whitelisting) put("usageWhitelisting", "on");
      if (u.rawFootage) put("usageRaw", "on");
      put("usageDuration", u.duration); put("exclusivityDays", u.exclusivityDays); put("usageNotes", u.notes);
    }
  }
  put("applicationUrl", row.application_url); put("applicationEmail", row.application_email);
  return out;
}

export interface EditDraft { fields: [string, string][]; /** The edit already waiting, which saving updates. */ openEditId: string | null; /** Not reviewed yet: saving changes the listing itself, which stays in the queue. */ pending: boolean }

/** The post-job form filled in for editing a listing that is live or waiting for review: from the edit already waiting if there is one, else the listing. */
export async function editDraft(db: D1Database, jobId: string, userId: string, now = new Date().toISOString()): Promise<EditDraft | null> {
  const job = await db.prepare("SELECT status, closing_at FROM board_jobs WHERE id=? AND submitter_user_id=? AND edit_of IS NULL")
    .bind(jobId, userId).first<{ status: string; closing_at: string | null }>();
  if (!job || !["review", "live", "closing"].includes(listingPhase({ status: job.status, closingAt: job.closing_at }, now))) return null;
  const pending = job.status === "pending_review";
  const open = pending ? null : await openEdit(db, jobId), source = open?.id ?? jobId;
  const fields = await relistDraft(db, source, userId);
  if (!fields) return null;
  const row = await db.prepare("SELECT closing_at, (SELECT group_concat(tag) FROM board_job_tags t WHERE t.job_id=board_jobs.id) AS tags FROM board_jobs WHERE id=?")
    .bind(source).first<{ closing_at: string | null; tags: string | null }>();
  // relistDraft leaves the closing date out unless a listing is being fixed; an edit keeps the one it has.
  if (row?.closing_at && !fields.some(([name]) => name === "closingDate")) fields.push(["closingDate", row.closing_at.slice(0, 10)]);
  for (const tag of parseTags(row?.tags)) if ((NICHES as readonly string[]).includes(tag)) fields.push(["niches", tag]);
  return { fields, openEditId: open?.id ?? null, pending };
}
