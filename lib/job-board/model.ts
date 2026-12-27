import * as z from "zod";
import { PAY_TYPES, safeLink } from "./display";

export { PAY_TYPES, PAY_LABELS, safeLink } from "./display";
const text = (max: number) => z.string().trim().min(1).max(max);
export const submissionSchema = z.object({
  contactEmail: z.email().max(254),
  applicationEmail: z.union([z.email().max(254), z.literal("")]).optional(),
  company: text(160), title: text(200), description: text(12_000),
  compensationType: z.enum(PAY_TYPES), compensationText: text(2000),
  cashAmount: z.number().positive().max(10_000_000).nullable(),
  deliverables: text(3000), eligibility: text(3000), usageRights: text(3000),
  applicationUrl: z.union([text(2000).refine(value => Boolean(safeLink(value)), "Use an HTTP or HTTPS application URL"), z.literal("")]).default(""),
  closingAt: z.iso.datetime(),
}).superRefine((row, ctx) => {
  if (!row.applicationUrl && !row.applicationEmail) ctx.addIssue({ code: "custom", path: ["applicationEmail"], message: "Add an application email or link" });
  if (row.compensationType === "unspecified") ctx.addIssue({ code: "custom", path: ["compensationType"], message: "State the compensation type" });
  if (new Date(row.closingAt).getTime() <= Date.now()) ctx.addIssue({ code: "custom", path: ["closingAt"], message: "Closing date must be in the future" });
  if (["cash", "mixed"].includes(row.compensationType) && row.cashAmount === null) ctx.addIssue({ code: "custom", path: ["cashAmount"], message: "Enter the guaranteed cash amount" });
});
export type Submission = z.infer<typeof submissionSchema>;
export interface BoardJob {
  application_email?: string | null; email_apply_enabled?: number;
  id: string; status: string; campaign_key: string | null;
  /** Set on a brand's changes to a live listing: the listing they are for (lib/job-board/listing-edits.ts). */
  edit_of?: string | null; edit_applied_at?: string | null;
  company: string; title: string; description: string; compensation_type: string; compensation_text: string; cash_amount: number | null;
  deliverables: string; eligibility: string; usage_rights: string; application_url: string; closing_at: string | null;
  verified_at: string | null;
  submitter_email?: string;
  review_notes: string; created_at: string; updated_at: string; published_at: string | null;
  /** The last rejection (lib/job-board/rejection-email.ts): when, the brand-facing reason, and when it was emailed. */
  rejected_at?: string | null; rejection_reason?: string | null; rejection_email_sent_at?: string | null;
  featured_until?: string | null;
  company_website?: string | null; review_flags?: string; submission_terms?: string | null;
  /** JSON array of ISO country codes creators may apply from; NULL when worldwide or not set. */
  applicant_countries?: string | null;
  /** Paid add-ons (lib/job-board/upgrades.ts). */
  highlight_until?: string | null; bump_until?: string | null; bumped_at?: string | null;
  /** Guaranteed pay per video in approximate USD (lib/job-board/pay.ts). */
  pay_per_video_usd?: number | null;
  company_slug?: string | null;
  /** Logo file name (lib/job-board/company-logos.ts). */
  company_logo?: string | null;
  /** Example videos the brand linked, a JSON array (lib/job-board/example-videos.ts); NULL when none. */
  example_videos?: string | null;
  /** Comma-separated tags (lib/job-board/tags.ts), as the feed queries return them. */
  tags?: string | null;
  /** Recent distinct sessions that viewed the brief / clicked apply (STATS_FIELDS in lib/job-board/search.ts), for admin lists. */
  view_count?: number; apply_count?: number;
}

/** The applicant countries stored on a job, as upper-case ISO codes. */
export { applicantCountries } from "./countries";
