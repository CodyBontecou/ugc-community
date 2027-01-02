import type { D1Database } from "@/cloudflare-env";
import { verifiedCounts } from "./collabs";
import { readProfile } from "./profile-read";
import { linkHandle } from "./link-handle";
import { publicBrands } from "./profile-brand";
import type { PublicBrand } from "./profile-brand-shared";
import { RATE_FIELDS, formatRate, visibleRates } from "./rates-shared";
import { applicationSubject } from "./apply-state";
import { isApplicantStatus, type ApplicantStatus } from "./applicant-inbox-terms";
export { APPLICANT_STATUSES, APPLICANT_STATUS_LABELS, isApplicantStatus, type ApplicantStatus } from "./applicant-inbox-terms";

/**
 * Applicant inbox (docs/job-board.md, "Applicant inbox"): the account that posted a listing sees the quick-apply
 * applications it got and labels each one. Brands still get every application by email; this is the same list on
 * ugc.community. Each row is the immutable snapshot sent with the application (profile_json, message).
 */

export type InboxViewer = { id: string; admin: boolean };
export type InboxJob = { id: string; title: string; company: string; status: string; submitterUserId: string | null };
export type Applicant = {
  id: string; name: string; headline: string; location: string; message: string; replyEmail: string; replyHref: string;
  createdAt: string; status: ApplicantStatus; statusAt: string | null; verified: number; rates: { label: string; value: string }[];
  links: { label: string; url: string; handle: string }[]; brand: PublicBrand | null;
};
export type ApplicantCounts = Record<ApplicantStatus | "all", number>;

/** The listing, when the viewer posted it (or is an admin). Null otherwise: the page 404s rather than saying it exists. */
export async function inboxJob(db: D1Database, jobId: string, viewer: InboxViewer): Promise<InboxJob | null> {
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(jobId) || !viewer.id) return null;
  const job = await db.prepare("SELECT id, title, company, status, submitter_user_id AS submitterUserId FROM board_jobs WHERE id=?").bind(jobId).first<InboxJob>();
  if (!job) return null;
  return job.submitterUserId === viewer.id || viewer.admin ? job : null;
}

/** Owner of a listing, for whom first views count. An admin looking at someone else's listing is not the brand. */
export const isPoster = (job: InboxJob, viewer: InboxViewer) => job.submitterUserId === viewer.id;

const mailto = (email: string, subject: string) => `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}`;

/** Sent applications for a listing, newest first, with counts per status. Failed or unsent ones never reached the brand, so they aren't listed. */
export async function listApplicants(db: D1Database, jobId: string): Promise<{ applicants: Applicant[]; counts: ApplicantCounts }> {
  const rows = (await db.prepare(`SELECT id, user_id, reply_email, job_title, profile_json, message, created_at, brand_status, brand_status_at
    FROM board_applications WHERE job_id=? AND status='sent' ORDER BY created_at DESC, id`).bind(jobId)
    .all<{ id: string; user_id: string; reply_email: string; job_title: string; profile_json: string; message: string; created_at: string; brand_status: ApplicantStatus; brand_status_at: string | null }>()).results;
  const users = [...new Set(rows.map(row => row.user_id))];
  const [verified, brands] = await Promise.all([verifiedCounts(db, users), publicBrands(db, users)]);
  const counts: ApplicantCounts = { all: rows.length, new: 0, shortlisted: 0, not_a_fit: 0, hired: 0 };
  const applicants = rows.map(row => {
    const profile = readProfile(row.profile_json);
    const name = profile?.name || "A creator";
    const status = isApplicantStatus(row.brand_status) ? row.brand_status : "new";
    counts[status]++;
    const rates = profile ? visibleRates(profile, "application") : null;
    return {
      id: row.id, name, headline: profile?.headline ?? "", location: profile?.location ?? "", message: row.message,
      replyEmail: row.reply_email, // Blank once the creator deleted their account (lib/account/delete-account.ts): nobody to reply to.
      replyHref: row.reply_email ? mailto(row.reply_email, `Re: ${applicationSubject(row.job_title, name)}`) : "",
      createdAt: row.created_at, status, statusAt: row.brand_status_at, verified: verified.get(row.user_id) ?? 0,
      rates: rates ? RATE_FIELDS.filter(field => rates[field.key]).map(field => ({ label: field.label, value: formatRate(rates[field.key]!, field.addOn) })) : [],
      links: profile ? ([["Instagram", profile.instagram], ["TikTok", profile.tiktok], ["YouTube", profile.youtube], ["Portfolio", profile.portfolio]] as const)
        .filter(([, url]) => url).map(([label, url]) => ({ label, url: url!, handle: linkHandle(url!, label) })) : [],
      // Their photo or accent, as on their public profile (hidden photos stay hidden).
      brand: brands.get(row.user_id) ?? null,
    };
  });
  return { applicants, counts };
}

/**
 * Marks the listing's sent applications as seen by the poster. Returns how many were new to them (0 on later visits).
 * `seen_at` is what the creator is shown, so only call this from a page that tells the brand so (APPLICANT_SEEN_NOTICE).
 */
export async function markApplicantsViewed(db: D1Database, jobId: string, now = new Date()) {
  const at = now.toISOString();
  const [result] = await db.batch([
    db.prepare("UPDATE board_applications SET brand_viewed_at=? WHERE job_id=? AND status='sent' AND brand_viewed_at IS NULL").bind(at, jobId),
    db.prepare("UPDATE board_applications SET seen_at=? WHERE job_id=? AND status='sent' AND seen_at IS NULL").bind(at, jobId),
  ]);
  return result.meta.changes ?? 0;
}

export class ApplicantInboxError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/**
 * Sets the poster's label on one application. Only the listing's poster can (admins read, they don't sort a brand's
 * applicants). "Hired" also answers the listing report's "did you hire anyone?" (board_listing_reports.outcome), so
 * the day-14 email doesn't ask again. The creator never sees the label, only that the application was opened.
 */
export async function setApplicantStatus(db: D1Database, userId: string, applicationId: string, status: unknown, now = new Date()) {
  if (!isApplicantStatus(status)) throw new ApplicantInboxError("Unknown status");
  if (!userId || !/^[a-zA-Z0-9-]{1,100}$/.test(applicationId)) throw new ApplicantInboxError("Application not found", 404);
  const row = await db.prepare(`SELECT a.job_id AS jobId FROM board_applications a JOIN board_jobs j ON j.id=a.job_id
    WHERE a.id=? AND a.status='sent' AND j.submitter_user_id=?`).bind(applicationId, userId).first<{ jobId: string }>();
  if (!row) throw new ApplicantInboxError("Application not found", 404);
  await labelApplication(db, { id: applicationId, jobId: row.jobId }, status, "inbox", now);
  return { jobId: row.jobId, status };
}

/** Writes a label. Callers check permission first: the poster's session here, or the email link's token (applicant-status-links.ts). */
export async function labelApplication(db: D1Database, application: { id: string; jobId: string }, status: ApplicantStatus, via: "inbox" | "email", now: Date) {
  const at = now.toISOString();
  const statements = [db.prepare("UPDATE board_applications SET brand_status=?, brand_status_at=?, brand_status_via=?, brand_viewed_at=COALESCE(brand_viewed_at, ?), seen_at=COALESCE(seen_at, ?) WHERE id=?").bind(status, at, via, at, at, application.id)];
  if (status === "hired") statements.push(db.prepare(`INSERT INTO board_listing_reports (job_id, outcome, outcome_at) VALUES (?, 'hired', ?)
    ON CONFLICT (job_id) DO UPDATE SET outcome='hired', outcome_at=excluded.outcome_at WHERE board_listing_reports.outcome IS NOT 'hired'`).bind(application.jobId, at));
  await db.batch(statements);
}

/**
 * Engagement (the inbox's measure): of listings that got at least one sent application in [start, end), how many
 * had their poster open the inbox within 3 days of the first one, and how many applications got a status set.
 */
export async function inboxEngagement(db: D1Database, start: string, end: string) {
  const row = await db.prepare(`WITH firsts AS (
      SELECT job_id, MIN(created_at) AS first_at, MIN(brand_viewed_at) AS viewed_at, COUNT(*) AS apps, COALESCE(SUM(brand_status_at IS NOT NULL),0) AS labelled
      FROM board_applications WHERE status='sent' GROUP BY job_id HAVING MIN(created_at)>=? AND MIN(created_at)<?
    ) SELECT COUNT(*) AS listings, COALESCE(SUM(viewed_at IS NOT NULL AND julianday(viewed_at)-julianday(first_at)<=3),0) AS openedIn3Days,
      COALESCE(SUM(apps),0) AS applications, COALESCE(SUM(labelled),0) AS labelled FROM firsts`).bind(start, end)
    .first<{ listings: number; openedIn3Days: number; applications: number; labelled: number }>();
  return { listings: Number(row?.listings || 0), openedIn3Days: Number(row?.openedIn3Days || 0), applications: Number(row?.applications || 0), labelled: Number(row?.labelled || 0) };
}
