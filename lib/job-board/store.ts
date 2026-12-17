import { featuredUntil } from "./featured-terms";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { safeLink, submissionSchema, type BoardJob, type Submission } from "./model";
import { companySlug } from "./companies";
import { perVideoUsd, storedPayTerms } from "./pay";
import { normalizeTags, submissionTags, type Tag } from "./tags";
import { activateUpgrades } from "./upgrades";
import { ownsCompanyLogo } from "./company-logos";
import { parseVideoUrl } from "./space-video";
import { deleteJobMedia, parseExampleVideos, resolveExampleVideos, unusedThumbnails, type ExampleVideo } from "./example-videos";
import { askForChanges, closeOpenRound, markAnswered, type ClarificationQuestion } from "./clarifications";
import { baseDomain, checkApplicationLink, reviewFlags, stripReferral, toStoredSubmission, type LinkCheck, type ReviewFlag, type StructuredSubmission } from "./structured";

export interface SubmissionExtras { companyWebsite: string; companyLogo?: string | null; terms: unknown; flags: ReviewFlag[]; applicantCountries?: string[] | null; tags?: Tag[]; payPerVideoUsd?: number | null; exampleVideos?: ExampleVideo[] }

export async function submitDirectJob(db: D1Database, input: Submission, user: { id: string; email: string }, extras?: SubmissionExtras) {
  const data = submissionSchema.parse(input);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  // The server supplies the signed-in account ID for the daily cap.
  // Submissions never publish themselves.
  const saved = await db.prepare(`INSERT INTO board_jobs
    (id, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, eligibility,
      usage_rights, application_url, application_email, closing_at, submitter_user_id, submitter_email, created_at, updated_at,
      company_website, submission_terms, review_flags, applicant_countries, company_slug, pay_per_video_usd, company_logo, example_videos)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM board_jobs WHERE submitter_user_id=? AND created_at>=?) < 5`)
    .bind(id, data.company, data.title, data.description, data.compensationType, data.compensationText, data.cashAmount, data.deliverables,
      data.eligibility, data.usageRights, data.applicationUrl, data.applicationEmail || null, data.closingAt, user.id, user.email, now, now,
      extras?.companyWebsite ?? null, extras ? JSON.stringify(extras.terms) : null, JSON.stringify(extras?.flags ?? []),
      extras?.applicantCountries?.length ? JSON.stringify(extras.applicantCountries) : null,
      companySlug(data.company) ?? "", extras?.payPerVideoUsd ?? null, extras?.companyLogo ?? null, storedVideos(extras?.exampleVideos),
      user.id, new Date(Date.now() - 86400_000).toISOString()).run();
  if (!saved.meta.changes) throw new Error("Daily submission limit reached");
  if (extras?.tags?.length) await setJobTags(db, id, extras.tags);
  return id;
}

const storedVideos = (videos: ExampleVideo[] | undefined) => videos?.length ? JSON.stringify(videos) : null;

/** Earlier submissions from the same account or the same brand website, for the repeat-submitter flag. */
export async function priorSubmissionCount(db: D1Database, userId: string, companyWebsite: string) {
  const domain = baseDomain(new URL(companyWebsite).hostname);
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM board_jobs WHERE (submitter_user_id=?
    OR (company_website IS NOT NULL AND (lower(company_website) LIKE ? OR lower(company_website) LIKE ?)))`)
    .bind(userId, `%://${domain}%`, `%.${domain}%`).first<{ n: number }>();
  return row?.n ?? 0;
}

/** A brand's structured submission: clean the link, check it, flag what review should look at, and save it pending. */
/**
 * `media`: where example video thumbnails go. Without it (tests, scripts) the videos are saved without a title or thumbnail.
 */
export async function submitStructuredJob(db: D1Database, input: StructuredSubmission, user: { id: string; email: string }, check: (url: string) => Promise<LinkCheck> = checkApplicationLink, resubmitJobId?: string, media?: { bucket: R2Bucket; fetcher?: typeof fetch }) {
  // Quick-apply listings may have no application page at all; then there is no link to clean or check.
  const { url, removed } = input.applicationUrl ? stripReferral(input.applicationUrl) : { url: "", removed: [] as string[] };
  const link: LinkCheck = url ? await check(url) : "ok";
  if (link === "missing") throw new SubmissionError("Your application link returns \"not found\". Check it and try again.");
  const flags = reviewFlags(input, { removedParams: removed, link, priorSubmissions: Math.max(0, await priorSubmissionCount(db, user.id, input.companyWebsite) - (resubmitJobId ? 1 : 0)) });
  // A logo must be one this account uploaded; anything else is dropped rather than failing the whole submission.
  const companyLogo = input.companyLogo && await ownsCompanyLogo(db, user.id, input.companyLogo) ? input.companyLogo : null;
  const { contactEmail: _contact, applicationEmail: _apply, companyLogo: _logo, exampleVideos: videoInputs, ...terms } = input;
  const applicantCountries = input.eligibility.worldwide ? null : input.eligibility.countries;
  const tags = submissionTags({ platforms: input.deliverables.platforms, niches: input.niches, worldwide: input.eligibility.worldwide });
  const payPerVideoUsd = perVideoUsd(input.pay.type, input.pay.amount, { unit: input.pay.unit, currency: input.pay.currency, per: input.deliverables.per, videos: input.deliverables.videos });
  // A listing being fixed keeps the titles and thumbnails of links it already had.
  const previous = resubmitJobId ? parseExampleVideos((await db.prepare("SELECT example_videos FROM board_jobs WHERE id=? AND submitter_user_id=?")
    .bind(resubmitJobId, user.id).first<{ example_videos: string | null }>())?.example_videos) : [];
  const exampleVideos = media ? await resolveExampleVideos(media.bucket, videoInputs, previous, media.fetcher)
    : videoInputs.map(({ url, note }) => ({ ...(previous.find(old => old.url === url) ?? { url, platform: parseVideoUrl(url)!.platform, title: "", file: null }), note }));
  const extras = { companyWebsite: new URL(input.companyWebsite).href, companyLogo, terms, flags, applicantCountries, tags, payPerVideoUsd, exampleVideos };
  const added = unusedThumbnails(exampleVideos, previous);
  try {
    const id = resubmitJobId ? await resubmitJob(db, resubmitJobId, toStoredSubmission(input, url), user, extras) : await submitDirectJob(db, toStoredSubmission(input, url), user, extras);
    if (media) await deleteJobMedia(media.bucket, unusedThumbnails(previous, exampleVideos)).catch(error => console.error("Removing old example video thumbnails failed", error));
    return id;
  } catch (error) {
    // Nothing was saved: drop the thumbnails stored for this attempt.
    if (media) await deleteJobMedia(media.bucket, added).catch(() => {});
    throw error;
  }
}

/**
 * The brand's answer to a "needs changes" request: saves the form onto that listing (not a new one), puts it back in the
 * review queue with fresh review flags and ends the open question round as answered. Only the submitting account can do it.
 */
export async function resubmitJob(db: D1Database, jobId: string, input: Submission, user: { id: string; email: string }, extras: SubmissionExtras) {
  const data = submissionSchema.parse(input), now = new Date().toISOString();
  const job = await db.prepare("SELECT updated_at FROM board_jobs WHERE id=? AND submitter_user_id=? AND status='needs_changes'").bind(jobId, user.id).first<{ updated_at: string }>();
  if (!job) throw new SubmissionError("This listing isn't waiting for changes from your account.");
  const result = await db.prepare(`UPDATE board_jobs SET status='pending_review', verified_at=NULL, company=?, title=?, description=?, compensation_type=?, compensation_text=?,
    cash_amount=?, deliverables=?, eligibility=?, usage_rights=?, application_url=?, application_email=?, closing_at=?, submitter_email=?, company_website=?,
    submission_terms=?, review_flags=?, applicant_countries=?, company_slug=?, pay_per_video_usd=?, company_logo=?, example_videos=?, updated_at=?
    WHERE id=? AND submitter_user_id=? AND status='needs_changes' AND updated_at=?`)
    .bind(data.company, data.title, data.description, data.compensationType, data.compensationText, data.cashAmount, data.deliverables, data.eligibility, data.usageRights,
      data.applicationUrl, data.applicationEmail || null, data.closingAt, user.email, extras.companyWebsite, JSON.stringify(extras.terms), JSON.stringify(extras.flags),
      extras.applicantCountries?.length ? JSON.stringify(extras.applicantCountries) : null, companySlug(data.company) ?? "", extras.payPerVideoUsd ?? null, extras.companyLogo ?? null,
      storedVideos(extras.exampleVideos), now, jobId, user.id, job.updated_at).run();
  if (!result.meta.changes) throw new SubmissionError("This listing changed. Reload it and try again.");
  await markAnswered(db, jobId, now).run();
  if (extras.tags) await setJobTags(db, jobId, extras.tags);
  return jobId;
}

/** Replaces a listing's tags. */
export async function setJobTags(db: D1Database, jobId: string, tags: readonly string[]) {
  const clean = normalizeTags(tags);
  await db.batch([
    db.prepare("DELETE FROM board_job_tags WHERE job_id=?").bind(jobId),
    ...clean.map(tag => db.prepare("INSERT OR IGNORE INTO board_job_tags (job_id, tag) VALUES (?, ?)").bind(jobId, tag)),
  ]);
}

/** A listing's tags, in display order. */
export async function jobTags(db: D1Database, jobId: string) {
  const rows = await db.prepare("SELECT tag FROM board_job_tags WHERE job_id=?").bind(jobId).all<{ tag: string }>();
  return normalizeTags(rows.results.map(row => row.tag));
}

/** A submission problem the brand can fix; its message is safe to show them. */
export class SubmissionError extends Error {}

export interface ReviewInput {
  id: string; expectedUpdatedAt: string; action: "publish" | "reject" | "close" | "clarify";
  /** For "clarify": 1 to 4 questions for the brand. Nothing else in the review is applied to the listing. */
  questions?: ClarificationQuestion[];
  /** Who is reviewing, `admin:<user id>` or `agent`; recorded with a clarification. */
  actor?: string;
  company: string; title: string; description: string; compensationType: string; compensationText: string; cashAmount: number | null;
  deliverables: string; eligibility: string; usageRights: string; applicationUrl: string; closingAt: string | null;
  applicationEmail?: string;
  campaignKey: string; notes: string; verified: boolean;
  /** For "reject": the reason the brand is emailed and sees on its dashboard (lib/job-board/rejection-email.ts). */
  rejectionReason?: string;
  /** Omitted: keep the stored countries. Empty: clear them. */
  applicantCountries?: string[];
  /** Omitted: keep the stored tags. Empty: clear them. */
  tags?: string[];
  /** For listings without structured pay terms. Omitted: keep the stored figure. Null: clear it. */
  payPerVideoUsd?: number | null;
  /** Takes the logo off the listing. The caller then withdraws the file everywhere (withdrawCompanyLogo). */
  removeLogo?: boolean;
  /** Takes the example videos off the listing. The caller then deletes their thumbnails (removedVideoFiles). */
  removeExampleVideos?: boolean;
}
export async function reviewJob(db: D1Database, input: ReviewInput) {
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(input.id).first<BoardJob>();
  if (!job) throw new Error("Listing not found");
  if (job.updated_at !== input.expectedUpdatedAt) throw new Error("Listing changed; reload before reviewing");
  if (input.action === "clarify") {
    if (!input.actor) throw new Error("Clarification needs the reviewer recorded");
    await askForChanges(db, { jobId: job.id, expectedUpdatedAt: input.expectedUpdatedAt, questions: input.questions, notes: input.notes, createdBy: input.actor });
    return { removedLogo: null, removedVideoFiles: [] };
  }
  const now = new Date().toISOString();
  const applicationEmail = input.applicationEmail === undefined ? job.application_email || null : input.applicationEmail || null;
  const countries = input.applicantCountries === undefined ? job.applicant_countries ?? null
    : input.applicantCountries.length ? JSON.stringify([...new Set(input.applicantCountries)]) : null;
  if (input.action === "publish") {
    if (!input.verified || !input.company.trim() || !input.title.trim() || !input.compensationText.trim() || !(safeLink(input.applicationUrl) || applicationEmail) || input.campaignKey.trim().length < 3) throw new Error("Confirm the application destination, employer, terms, and campaign identifier");
    if (input.closingAt && input.closingAt <= now) throw new Error("Closing date must be in the future");
    if (["cash", "mixed"].includes(input.compensationType) && !(Number(input.cashAmount) > 0)) throw new Error("Cash compensation requires an explicit guaranteed amount");
    if (input.compensationType === "unspecified" || !input.deliverables.trim() || !input.eligibility.trim() || !input.usageRights.trim() || !input.closingAt) throw new Error("Listings require compensation, deliverables, eligibility, usage rights, and a closing date");
    const duplicate = await db.prepare("SELECT id FROM board_jobs WHERE campaign_key=? AND id<>?").bind(input.campaignKey.trim().toLowerCase(), job.id).first();
    if (duplicate) throw new Error("Campaign already exists; reject this duplicate or update its existing listing");
  }
  const status = input.action === "publish" ? "published" : input.action === "reject" ? "rejected" : "closed";
  // Pay can be corrected in review. With structured terms the comparable per-video figure follows it. Older listings
  // have no terms to work it out from, so the reviewer sets it, and a review that doesn't send one keeps it.
  const terms = storedPayTerms(job.submission_terms);
  const guaranteed = ["cash", "mixed"].includes(input.compensationType);
  const payPerVideo = terms ? perVideoUsd(input.compensationType, input.cashAmount, terms)
    : !guaranteed ? null
    : input.payPerVideoUsd === undefined ? job.pay_per_video_usd ?? null
    : input.payPerVideoUsd === null ? null : Math.round(input.payPerVideoUsd * 100) / 100;
  const update = db.prepare(`UPDATE board_jobs SET status=?, company=?, title=?, description=?, compensation_type=?, compensation_text=?, cash_amount=?,
    deliverables=?, eligibility=?, usage_rights=?, application_url=?, application_email=?, applicant_countries=?, closing_at=?, campaign_key=?, review_notes=?, verified_at=?,
    company_slug=?, pay_per_video_usd=?, company_logo=?, example_videos=CASE WHEN ? THEN NULL ELSE example_videos END,
    published_at=CASE WHEN ?='published' THEN COALESCE(published_at, ?) ELSE published_at END,
    featured_until=CASE WHEN ?='published' AND featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL THEN COALESCE(featured_until, ?)
      WHEN ?='rejected' THEN NULL ELSE featured_until END, updated_at=? WHERE id=? AND updated_at=?`)
    .bind(status, input.company, input.title, input.description, input.compensationType, input.compensationText, input.cashAmount, input.deliverables,
      input.eligibility, input.usageRights, input.applicationUrl, applicationEmail, countries, input.closingAt,
      input.action === "publish" ? input.campaignKey.trim().toLowerCase() : job.campaign_key, input.notes,
      input.action === "publish" ? now : null, companySlug(input.company) ?? "", payPerVideo, input.removeLogo ? null : job.company_logo ?? null, input.removeExampleVideos ? 1 : 0, status, now, status, featuredUntil(now), status, now, job.id, input.expectedUpdatedAt);
  // A rejection is emailed to the brand once (lib/job-board/rejection-email.ts). Rejecting an already rejected listing
  // again only updates the reason; any other review leaves the last rejection's record alone.
  const rejection = status === "rejected" ? db.prepare(`UPDATE board_jobs SET rejection_reason=?,
      rejected_at=CASE WHEN ?='rejected' THEN COALESCE(rejected_at, ?) ELSE ? END,
      rejection_email_sent_at=CASE WHEN ?='rejected' THEN rejection_email_sent_at ELSE NULL END WHERE id=? AND updated_at=?`)
    .bind(input.rejectionReason?.trim() || null, job.status, now, now, job.status, job.id, now) : null;
  const [result] = await db.batch(rejection ? [update, rejection] : [update]);
  if (!result.meta.changes) throw new Error("Listing changed; reload before reviewing");
  if (input.tags !== undefined) await setJobTags(db, job.id, input.tags);
  if (job.status === "needs_changes") await closeOpenRound(db, job.id, status as "published" | "rejected" | "closed");
  // Paid highlight and auto-bump windows start at publication, like the featured window.
  if (status === "published") await activateUpgrades(db, job.id, now);
  return {
    removedLogo: input.removeLogo ? job.company_logo ?? null : null,
    removedVideoFiles: input.removeExampleVideos ? unusedThumbnails(parseExampleVideos(job.example_videos), []) : [],
  };
}
