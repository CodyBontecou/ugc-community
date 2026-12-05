import { featuredUntil } from "./featured-terms";
import type { D1Database } from "@/cloudflare-env";
import { safeLink, submissionSchema, type BoardJob, type Submission } from "./model";
import { baseDomain, checkApplicationLink, reviewFlags, stripReferral, toStoredSubmission, type LinkCheck, type ReviewFlag, type StructuredSubmission } from "./structured";

export interface SubmissionExtras { companyWebsite: string; terms: unknown; flags: ReviewFlag[]; applicantCountries?: string[] | null }

export async function submitDirectJob(db: D1Database, input: Submission, user: { id: string; email: string }, extras?: SubmissionExtras) {
  const data = submissionSchema.parse(input);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  // The server supplies the signed-in account ID for the daily cap.
  // Submissions never publish themselves.
  const saved = await db.prepare(`INSERT INTO board_jobs
    (id, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, eligibility,
      usage_rights, application_url, application_email, closing_at, submitter_user_id, submitter_email, created_at, updated_at,
      company_website, submission_terms, review_flags, applicant_countries)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM board_jobs WHERE submitter_user_id=? AND created_at>=?) < 5`)
    .bind(id, data.company, data.title, data.description, data.compensationType, data.compensationText, data.cashAmount, data.deliverables,
      data.eligibility, data.usageRights, data.applicationUrl, data.applicationEmail || null, data.closingAt, user.id, user.email, now, now,
      extras?.companyWebsite ?? null, extras ? JSON.stringify(extras.terms) : null, JSON.stringify(extras?.flags ?? []),
      extras?.applicantCountries?.length ? JSON.stringify(extras.applicantCountries) : null,
      user.id, new Date(Date.now() - 86400_000).toISOString()).run();
  if (!saved.meta.changes) throw new Error("Daily submission limit reached");
  return id;
}

/** Earlier submissions from the same account or the same brand website, for the repeat-submitter flag. */
export async function priorSubmissionCount(db: D1Database, userId: string, companyWebsite: string) {
  const domain = baseDomain(new URL(companyWebsite).hostname);
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM board_jobs WHERE (submitter_user_id=?
    OR (company_website IS NOT NULL AND (lower(company_website) LIKE ? OR lower(company_website) LIKE ?)))`)
    .bind(userId, `%://${domain}%`, `%.${domain}%`).first<{ n: number }>();
  return row?.n ?? 0;
}

/** A brand's structured submission: clean the link, check it, flag what review should look at, and save it pending. */
export async function submitStructuredJob(db: D1Database, input: StructuredSubmission, user: { id: string; email: string }, check: (url: string) => Promise<LinkCheck> = checkApplicationLink) {
  const { url, removed } = stripReferral(input.applicationUrl);
  const link = await check(url);
  if (link === "missing") throw new SubmissionError("Your application link returns \"not found\". Check it and try again.");
  const flags = reviewFlags(input, { removedParams: removed, link, priorSubmissions: await priorSubmissionCount(db, user.id, input.companyWebsite) });
  const { contactEmail: _contact, applicationEmail: _apply, ...terms } = input;
  const applicantCountries = input.eligibility.worldwide ? null : input.eligibility.countries;
  return submitDirectJob(db, toStoredSubmission(input, url), user, { companyWebsite: new URL(input.companyWebsite).href, terms, flags, applicantCountries });
}

/** A submission problem the brand can fix; its message is safe to show them. */
export class SubmissionError extends Error {}

export interface ReviewInput {
  id: string; expectedUpdatedAt: string; action: "publish" | "reject" | "close";
  company: string; title: string; description: string; compensationType: string; compensationText: string; cashAmount: number | null;
  deliverables: string; eligibility: string; usageRights: string; applicationUrl: string; closingAt: string | null;
  applicationEmail?: string;
  campaignKey: string; notes: string; verified: boolean;
  /** Omitted: keep the stored countries. Empty: clear them. */
  applicantCountries?: string[];
}
export async function reviewJob(db: D1Database, input: ReviewInput) {
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(input.id).first<BoardJob>();
  if (!job) throw new Error("Listing not found");
  if (job.updated_at !== input.expectedUpdatedAt) throw new Error("Listing changed; reload before reviewing");
  const now = new Date().toISOString();
  const applicationEmail = input.applicationEmail === undefined ? job.application_email || null : input.applicationEmail || null;
  const countries = input.applicantCountries === undefined ? job.applicant_countries ?? null
    : input.applicantCountries.length ? JSON.stringify([...new Set(input.applicantCountries)]) : null;
  if (input.action === "publish") {
    if (!input.verified || !input.company.trim() || !input.title.trim() || !input.compensationText.trim() || !safeLink(input.applicationUrl) || input.campaignKey.trim().length < 3) throw new Error("Confirm the application destination, employer, terms, and campaign identifier");
    if (input.closingAt && input.closingAt <= now) throw new Error("Closing date must be in the future");
    if (["cash", "mixed"].includes(input.compensationType) && !(Number(input.cashAmount) > 0)) throw new Error("Cash compensation requires an explicit guaranteed amount");
    if (input.compensationType === "unspecified" || !input.deliverables.trim() || !input.eligibility.trim() || !input.usageRights.trim() || !input.closingAt) throw new Error("Listings require compensation, deliverables, eligibility, usage rights, and a closing date");
    const duplicate = await db.prepare("SELECT id FROM board_jobs WHERE campaign_key=? AND id<>?").bind(input.campaignKey.trim().toLowerCase(), job.id).first();
    if (duplicate) throw new Error("Campaign already exists; reject this duplicate or update its existing listing");
  }
  const status = input.action === "publish" ? "published" : input.action === "reject" ? "rejected" : "closed";
  const update = db.prepare(`UPDATE board_jobs SET status=?, company=?, title=?, description=?, compensation_type=?, compensation_text=?, cash_amount=?,
    deliverables=?, eligibility=?, usage_rights=?, application_url=?, application_email=?, applicant_countries=?, closing_at=?, campaign_key=?, review_notes=?, verified_at=?,
    published_at=CASE WHEN ?='published' THEN COALESCE(published_at, ?) ELSE published_at END,
    featured_until=CASE WHEN ?='published' AND featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL THEN COALESCE(featured_until, ?)
      WHEN ?='rejected' THEN NULL ELSE featured_until END, updated_at=? WHERE id=? AND updated_at=?`)
    .bind(status, input.company, input.title, input.description, input.compensationType, input.compensationText, input.cashAmount, input.deliverables,
      input.eligibility, input.usageRights, input.applicationUrl, applicationEmail, countries, input.closingAt,
      input.action === "publish" ? input.campaignKey.trim().toLowerCase() : job.campaign_key, input.notes,
      input.action === "publish" ? now : null, status, now, status, featuredUntil(now), status, now, job.id, input.expectedUpdatedAt);
  const result = await update.run();
  if (!result.meta.changes) throw new Error("Listing changed; reload before reviewing");
}
