import { featuredUntil } from "./featured-terms";
import { suggestedCampaignKey } from "./live-review";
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
import { editChanges } from "./edit-changes.mjs";
import { closeOpenEdit, MAX_EDITS_PER_DAY, OPEN_EDIT, openEdit } from "./listing-edits";
import { unconfirmedEmails } from "./listing-emails";
import { listingPhase } from "./listing-state";
import { baseDomain, checkApplicationLink, reviewFlags, stripReferral, toStoredSubmission, type LinkCheck, type ReviewFlag, type StructuredSubmission } from "./structured";

export interface SubmissionExtras { companyWebsite: string; companyLogo?: string | null; terms: unknown; flags: ReviewFlag[]; applicantCountries?: string[] | null; tags?: Tag[]; payPerVideoUsd?: number | null; exampleVideos?: ExampleVideo[] }

/** `editOf`: saves the submission as an edit of that live listing instead of a new one, with its own daily cap. */
export async function submitDirectJob(db: D1Database, input: Submission, user: { id: string; email: string }, extras?: SubmissionExtras, editOf?: string) {
  const data = submissionSchema.parse(input);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  // The server supplies the signed-in account ID for the daily cap.
  // Submissions never publish themselves.
  const saved = await db.prepare(`INSERT INTO board_jobs
    (id, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, eligibility,
      usage_rights, application_url, application_email, closing_at, submitter_user_id, submitter_email, created_at, updated_at,
      company_website, submission_terms, review_flags, applicant_countries, company_slug, pay_per_video_usd, company_logo, example_videos, edit_of)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM board_jobs WHERE submitter_user_id=? AND created_at>=? AND edit_of IS ${editOf ? "NOT NULL" : "NULL"}) < ${editOf ? MAX_EDITS_PER_DAY : 5}`)
    .bind(id, data.company, data.title, data.description, data.compensationType, data.compensationText, data.cashAmount, data.deliverables,
      data.eligibility, data.usageRights, data.applicationUrl, data.applicationEmail || null, data.closingAt, user.id, user.email, now, now,
      extras?.companyWebsite ?? null, extras ? JSON.stringify(extras.terms) : null, JSON.stringify(extras?.flags ?? []),
      extras?.applicantCountries?.length ? JSON.stringify(extras.applicantCountries) : null,
      companySlug(data.company) ?? "", extras?.payPerVideoUsd ?? null, extras?.companyLogo ?? null, storedVideos(extras?.exampleVideos), editOf ?? null,
      user.id, new Date(Date.now() - 86400_000).toISOString()).run();
  if (!saved.meta.changes) throw new Error(editOf ? "Daily edit limit reached" : "Daily submission limit reached");
  if (extras?.tags?.length) await setJobTags(db, id, extras.tags);
  return id;
}

const storedVideos = (videos: ExampleVideo[] | undefined) => videos?.length ? JSON.stringify(videos) : null;

/** Earlier submissions from the same account or the same brand website, for the repeat-submitter flag. */
export async function priorSubmissionCount(db: D1Database, userId: string, companyWebsite: string) {
  const domain = baseDomain(new URL(companyWebsite).hostname);
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM board_jobs WHERE edit_of IS NULL AND (submitter_user_id=?
    OR (company_website IS NOT NULL AND (lower(company_website) LIKE ? OR lower(company_website) LIKE ?)))`)
    .bind(userId, `%://${domain}%`, `%.${domain}%`).first<{ n: number }>();
  return row?.n ?? 0;
}

/** A brand's structured submission: clean the link, check it, flag what review should look at, and save it pending. */
/**
 * `media`: where example video thumbnails go. Without it (tests, scripts) the videos are saved without a title or thumbnail.
 */
export async function submitStructuredJob(db: D1Database, input: StructuredSubmission, user: { id: string; email: string }, check: (url: string) => Promise<LinkCheck> = checkApplicationLink, resubmitJobId?: string, media?: { bucket: R2Bucket; fetcher?: typeof fetch }, editJobId?: string) {
  // Editing a live listing: changes go to the edit already waiting, or start a new one. The live row isn't touched here.
  // A listing still waiting for its review has no public version to protect: changes are saved onto it, in its place in the queue.
  let live: BoardJob | null = null, waiting: BoardJob | null = null;
  if (editJobId) {
    const job = await editableListing(db, editJobId, user.id);
    if (job.status === "pending_review") { waiting = job; resubmitJobId = job.id; }
    else { live = job; resubmitJobId = (await openEdit(db, editJobId))?.id; }
  }
  // Quick-apply listings may have no application page at all; then there is no link to clean or check.
  const { url, removed } = input.applicationUrl ? stripReferral(input.applicationUrl) : { url: "", removed: [] as string[] };
  const link: LinkCheck = url ? await check(url) : "ok";
  if (link === "missing") throw new SubmissionError("Your application link returns \"not found\". Check it and try again.");
  const flags = reviewFlags(input, { removedParams: removed, link, priorSubmissions: Math.max(0, await priorSubmissionCount(db, user.id, input.companyWebsite) - (resubmitJobId || editJobId ? 1 : 0)) });
  // A logo must be one this account uploaded; anything else is dropped rather than failing the whole submission.
  const companyLogo = input.companyLogo && await ownsCompanyLogo(db, user.id, input.companyLogo) ? input.companyLogo : null;
  const { contactEmail: _contact, applicationEmail: _apply, companyLogo: _logo, exampleVideos: videoInputs, ...terms } = input;
  const applicantCountries = input.eligibility.worldwide ? null : input.eligibility.countries;
  const tags = submissionTags({ platforms: input.deliverables.platforms, niches: input.niches, worldwide: input.eligibility.worldwide });
  const payPerVideoUsd = perVideoUsd(input.pay.type, input.pay.amount, { unit: input.pay.unit, currency: input.pay.currency, per: input.deliverables.per, videos: input.deliverables.videos });
  // A listing being fixed keeps the titles and thumbnails of links it already had.
  const liveVideos = parseExampleVideos(live?.example_videos);
  const saved = resubmitJobId ? parseExampleVideos((await db.prepare("SELECT example_videos FROM board_jobs WHERE id=? AND submitter_user_id=?")
    .bind(resubmitJobId, user.id).first<{ example_videos: string | null }>())?.example_videos) : [];
  const previous = [...saved, ...liveVideos];
  const exampleVideos = media ? await resolveExampleVideos(media.bucket, videoInputs, previous, media.fetcher)
    : videoInputs.map(({ url, note }) => ({ ...(previous.find(old => old.url === url) ?? { url, platform: parseVideoUrl(url)!.platform, title: "", file: null }), note }));
  const extras = { companyWebsite: new URL(input.companyWebsite).href, companyLogo, terms, flags, applicantCountries, tags, payPerVideoUsd, exampleVideos };
  const stored = toStoredSubmission(input, url);
  const unedited = waiting ?? (resubmitJobId ? null : live);
  if (unedited && !editChanges(unedited, { company: stored.company, title: stored.title, description: stored.description, compensation_type: stored.compensationType,
    compensation_text: stored.compensationText, cash_amount: stored.cashAmount, deliverables: stored.deliverables, eligibility: stored.eligibility, usage_rights: stored.usageRights,
    application_url: stored.applicationUrl, application_email: stored.applicationEmail || null, closing_at: stored.closingAt, company_website: extras.companyWebsite,
    company_logo: companyLogo, example_videos: storedVideos(exampleVideos), tags: tags.join(",") }).length) throw new SubmissionError(`Nothing has changed yet. Edit something, then ${waiting ? "save it" : "send it for review"}.`);
  const added = unusedThumbnails(exampleVideos, previous);
  try {
    const id = resubmitJobId ? await resubmitJob(db, resubmitJobId, stored, user, extras, Boolean(waiting)) : await submitDirectJob(db, stored, user, extras, editJobId);
    // Thumbnails the live listing still shows stay until an edit without them is approved.
    if (media) await deleteJobMedia(media.bucket, unusedThumbnails(saved, [...exampleVideos, ...liveVideos])).catch(error => console.error("Removing old example video thumbnails failed", error));
    return id;
  } catch (error) {
    // Nothing was saved: drop the thumbnails stored for this attempt.
    if (media) await deleteJobMedia(media.bucket, added).catch(() => {});
    throw error;
  }
}

/** The live or waiting listing this account may edit, or a SubmissionError the brand can read. */
async function editableListing(db: D1Database, jobId: string, userId: string) {
  const job = await db.prepare(`SELECT *, (SELECT group_concat(tag) FROM board_job_tags t WHERE t.job_id=board_jobs.id) AS tags
    FROM board_jobs WHERE id=? AND submitter_user_id=? AND edit_of IS NULL`).bind(jobId, userId).first<BoardJob>();
  if (!job || !["review", "live", "closing"].includes(listingPhase({ status: job.status, closingAt: job.closing_at }))) throw new SubmissionError("Only a listing on your account that is live or waiting for review can be edited.");
  return job;
}

/**
 * The brand's answer to a "needs changes" request, or new changes to a listing or edit that is still waiting
 * for review: saves the form onto that listing (not a new one), puts it back in the review queue with fresh review flags and ends the open question round as answered. Only the submitting account can do it.
 */
export async function resubmitJob(db: D1Database, jobId: string, input: Submission, user: { id: string; email: string }, extras: SubmissionExtras, unreviewed = false) {
  const data = submissionSchema.parse(input), now = new Date().toISOString();
  // `unreviewed`: the brand is editing a listing that waits for its review, so nothing was asked of it.
  const waiting = unreviewed ? "status='pending_review'" : "(status='needs_changes' OR (status='pending_review' AND edit_of IS NOT NULL))";
  const job = await db.prepare(`SELECT updated_at FROM board_jobs WHERE id=? AND submitter_user_id=? AND ${waiting}`).bind(jobId, user.id).first<{ updated_at: string }>();
  if (!job) throw new SubmissionError(unreviewed ? "This listing changed. Reload it and try again." : "This listing isn't waiting for changes from your account.");
  const result = await db.prepare(`UPDATE board_jobs SET status='pending_review', verified_at=NULL, company=?, title=?, description=?, compensation_type=?, compensation_text=?,
    cash_amount=?, deliverables=?, eligibility=?, usage_rights=?, application_url=?, application_email=?, closing_at=?, submitter_email=?, company_website=?,
    submission_terms=?, review_flags=?, applicant_countries=?, company_slug=?, pay_per_video_usd=?, company_logo=?, example_videos=?, updated_at=?
    WHERE id=? AND submitter_user_id=? AND ${waiting} AND updated_at=?`)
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
// Pay can be corrected in review. With structured terms the comparable per-video figure follows it. Older listings
// have no terms to work it out from, so the reviewer sets it, and a review that doesn't send one keeps it.
function reviewedPayPerVideo(job: BoardJob, input: ReviewInput) {
  const terms = storedPayTerms(job.submission_terms);
  const guaranteed = ["cash", "mixed"].includes(input.compensationType);
  return terms ? perVideoUsd(input.compensationType, input.cashAmount, terms)
    : !guaranteed ? null
    : input.payPerVideoUsd === undefined ? job.pay_per_video_usd ?? null
    : input.payPerVideoUsd === null ? null : Math.round(input.payPerVideoUsd * 100) / 100;
}

/** The approval was saved, and applies itself once the brand confirms `emails`. Not a failure: nothing is left to review. */
export class ApprovalHeldError extends Error {
  constructor(public emails: string[]) { super(`Listing approved, but not live yet: the brand still has to confirm ${emails.join(" and ")}. It goes live by itself once they do.`); }
}

/**
 * Stops an approval while an address on the listing is unconfirmed (listing-emails.ts), and keeps the approval so it
 * applies itself on confirmation (held-approvals.ts). An application address the reviewer typed in is their call.
 */
async function holdUntilConfirmed(db: D1Database, job: BoardJob, input: ReviewInput, applicationEmail: string | null) {
  const lower = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();
  const waiting = async () => (await unconfirmedEmails(db, job.id)).emails.filter(email => email === lower(job.submitter_email) || email === lower(applicationEmail));
  if (!(await waiting()).length) return;
  await db.prepare("INSERT OR REPLACE INTO board_held_approvals (job_id, job_updated_at, review_json, created_at) VALUES (?, ?, ?, ?)")
    .bind(job.id, job.updated_at, JSON.stringify(input), new Date().toISOString()).run();
  // Confirmed while this was being saved: whoever deletes the row applies it.
  const emails = await waiting();
  if (!emails.length) {
    if ((await db.prepare("DELETE FROM board_held_approvals WHERE job_id=?").bind(job.id).run()).meta.changes) return;
    throw new Error("Listing changed; reload before reviewing");
  }
  throw new ApprovalHeldError(emails);
}

export async function reviewJob(db: D1Database, input: ReviewInput) {
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(input.id).first<BoardJob>();
  if (!job) throw new Error("Listing not found");
  if (job.updated_at !== input.expectedUpdatedAt) throw new Error("Listing changed; reload before reviewing");
  if (job.edit_of && !["pending_review", "needs_changes"].includes(job.status)) throw new Error("Listing edit was already decided");
  if (input.action === "clarify") {
    if (!input.actor) throw new Error("Clarification needs the reviewer recorded");
    await askForChanges(db, { jobId: job.id, expectedUpdatedAt: input.expectedUpdatedAt, questions: input.questions, notes: input.notes, createdBy: input.actor });
    return { removedLogo: null, removedVideoFiles: [] };
  }
  const now = new Date().toISOString();
  const applicationEmail = input.applicationEmail === undefined ? job.application_email || null : input.applicationEmail || null;
  const countries = input.applicantCountries === undefined ? job.applicant_countries ?? null
    : input.applicantCountries.length ? JSON.stringify([...new Set(input.applicantCountries)]) : null;
  // Left blank, the campaign identifier is generated; the duplicate check below still applies to it.
  const campaignKey = (input.campaignKey.trim() || job.campaign_key || suggestedCampaignKey({ company: input.company, title: input.title, created_at: job.created_at })).toLowerCase();
  if (input.action === "publish") {
    const missing = [
      !input.verified && "tick the box saying you checked the listing",
      !input.company.trim() && "company",
      !input.title.trim() && "title",
      !input.compensationText.trim() && "compensation details",
      !(safeLink(input.applicationUrl) || applicationEmail) && "a valid application link or email",
      campaignKey.length < 3 && "a unique campaign identifier (3+ characters)",
    ].filter(Boolean);
    if (missing.length) throw new Error(`Before approving, add or confirm: ${missing.join("; ")}`);
    if (input.closingAt && input.closingAt <= now) throw new Error("Closing date must be in the future");
    if (["cash", "mixed"].includes(input.compensationType) && !(Number(input.cashAmount) > 0)) throw new Error("Cash compensation requires an explicit guaranteed amount");
    if (input.compensationType === "unspecified" || !input.deliverables.trim() || !input.eligibility.trim() || !input.usageRights.trim() || !input.closingAt) throw new Error("Listings require compensation, deliverables, eligibility, usage rights, and a closing date");
    if (job.edit_of) { await holdUntilConfirmed(db, job, input, applicationEmail); return applyEdit(db, job, input, applicationEmail, countries, now); }
    const duplicate = await db.prepare("SELECT id FROM board_jobs WHERE campaign_key=? AND id<>?").bind(campaignKey, job.id).first();
    if (duplicate) throw new Error("Campaign already exists; reject this duplicate or update its existing listing");
    // The daily agent re-approves live listings; those stay up.
    if (job.status !== "published") await holdUntilConfirmed(db, job, { ...input, campaignKey }, applicationEmail);
  }
  const status = input.action === "publish" ? "published" : input.action === "reject" ? "rejected" : "closed";
  const payPerVideo = reviewedPayPerVideo(job, input);
  const update = db.prepare(`UPDATE board_jobs SET status=?, company=?, title=?, description=?, compensation_type=?, compensation_text=?, cash_amount=?,
    deliverables=?, eligibility=?, usage_rights=?, application_url=?, application_email=?, applicant_countries=?, closing_at=?, campaign_key=?, review_notes=?, verified_at=?,
    company_slug=?, pay_per_video_usd=?, company_logo=?, example_videos=CASE WHEN ? THEN NULL ELSE example_videos END,
    published_at=CASE WHEN ?='published' THEN COALESCE(published_at, ?) ELSE published_at END,
    featured_until=CASE WHEN ?='published' AND featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL THEN COALESCE(featured_until, ?)
      WHEN ?='rejected' THEN NULL ELSE featured_until END, updated_at=? WHERE id=? AND updated_at=?`)
    .bind(status, input.company, input.title, input.description, input.compensationType, input.compensationText, input.cashAmount, input.deliverables,
      input.eligibility, input.usageRights, input.applicationUrl, applicationEmail, countries, input.closingAt,
      input.action === "publish" ? campaignKey : job.campaign_key, input.notes,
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
  else if (!job.edit_of) await closeOpenEdit(db, job.id, now);
  return {
    removedLogo: input.removeLogo ? job.company_logo ?? null : null,
    // A turned-down edit drops the thumbnails only it used; its live listing keeps showing the rest.
    removedVideoFiles: job.edit_of ? unusedThumbnails(parseExampleVideos(job.example_videos), parseExampleVideos((await db.prepare("SELECT example_videos FROM board_jobs WHERE id=?")
      .bind(job.edit_of).first<{ example_videos: string | null }>())?.example_videos))
      : input.removeExampleVideos ? unusedThumbnails(parseExampleVideos(job.example_videos), []) : [],
  };
}

/**
 * Approves an edit: copies it, with the reviewer's corrections, onto the live listing and closes the edit row. The live
 * listing keeps its id, campaign, publication date, applications, stats and paid time. Both rows change or neither does.
 */
async function applyEdit(db: D1Database, edit: BoardJob, input: ReviewInput, applicationEmail: string | null, countries: string | null, now: string) {
  const live = await db.prepare("SELECT updated_at, status, example_videos, company_logo FROM board_jobs WHERE id=?").bind(edit.edit_of)
    .first<{ updated_at: string; status: string; example_videos: string | null; company_logo: string | null }>();
  if (live?.status !== "published") throw new Error("Listing is no longer live, so this edit can't be applied; reject or close it");
  const logo = input.removeLogo ? null : edit.company_logo ?? null, videos = input.removeExampleVideos ? null : edit.example_videos ?? null;
  // The live row's updated_at must move even within one millisecond: the second statement recognises the first by it.
  const stamp = now > live.updated_at ? now : new Date(Date.parse(live.updated_at) + 1).toISOString();
  const [applied, closed] = await db.batch([
    db.prepare(`UPDATE board_jobs SET company=?, title=?, description=?, compensation_type=?, compensation_text=?, cash_amount=?, deliverables=?, eligibility=?,
        usage_rights=?, application_url=?, application_email=?, applicant_countries=?, closing_at=?, company_slug=?, pay_per_video_usd=?, company_logo=?, example_videos=?,
        (submitter_email, company_website, submission_terms, review_flags)=(SELECT submitter_email, company_website, submission_terms, review_flags FROM board_jobs e WHERE e.id=?),
        verified_at=?, updated_at=?
      WHERE id=? AND status='published' AND updated_at=? AND EXISTS (SELECT 1 FROM board_jobs e WHERE e.id=? AND e.updated_at=? AND e.${OPEN_EDIT})`)
      .bind(input.company, input.title, input.description, input.compensationType, input.compensationText, input.cashAmount, input.deliverables, input.eligibility,
        input.usageRights, input.applicationUrl, applicationEmail, countries, input.closingAt, companySlug(input.company) ?? "", reviewedPayPerVideo(edit, input), logo, videos,
        edit.id, now, stamp, edit.edit_of, live.updated_at, edit.id, input.expectedUpdatedAt),
    db.prepare(`UPDATE board_jobs SET status='closed', edit_applied_at=?, review_notes=?, updated_at=? WHERE id=? AND updated_at=? AND ${OPEN_EDIT}
      AND EXISTS (SELECT 1 FROM board_jobs l WHERE l.id=? AND l.updated_at=?)`)
      .bind(now, input.notes, now, edit.id, input.expectedUpdatedAt, edit.edit_of, stamp),
  ]);
  if (!applied.meta.changes || !closed.meta.changes) throw new Error("Listing changed; reload before reviewing");
  await setJobTags(db, edit.edit_of!, input.tags ?? await jobTags(db, edit.id));
  if (edit.status === "needs_changes") await closeOpenRound(db, edit.id, "published");
  return {
    removedLogo: input.removeLogo ? edit.company_logo ?? null : null,
    removedVideoFiles: unusedThumbnails([...parseExampleVideos(live.example_videos), ...parseExampleVideos(edit.example_videos)], parseExampleVideos(videos)),
  };
}
