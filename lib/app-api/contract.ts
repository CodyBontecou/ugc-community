/**
 * What the app's read API returns (lib/app-api/handler.ts writes it, apps/mobile reads it). Types only, and no imports
 * from server code, so the Expo app can use this file as it is.
 */
import type { ApplicantStatus } from "../job-board/applicant-inbox-terms";
import type { Rates, RateVisibility } from "../job-board/rates-shared";

export interface AppJob {
  id: string; company: string; company_slug: string | null; company_logo: string | null;
  title: string; description: string; deliverables: string; eligibility: string; usage_rights: string;
  compensation_type: string; compensation_text: string; pay_per_video_usd: number | null;
  videos: number | null; video_period: string | null; tags: string | null;
  application_url: string; email_apply_enabled: number;
  closing_at: string | null; published_at: string | null; verified_at: string | null;
  featured_until: string | null; highlight_until: string | null;
}
export interface AppFeed {
  jobs: AppJob[]; total: number; page: number; nextPage: number | null;
  counts: { total: number; pay: Record<string, number>; tags: Record<string, number> };
  /** Signed out with a search on: only the first few results are here. */
  locked: boolean;
}
export type AppApplyState =
  | { kind: "form" | "no-profile" | "unverified" | "limit" | "sending" | "retry" | "uncertain" }
  | { kind: "external"; url: string } | { kind: "closed"; closedAt: string | null } | { kind: "sent"; sentAt: string };
export interface AppJobPage {
  job: AppJob & { company_website: string | null; applicant_countries: string | null; example_videos: string | null; closed: boolean };
  stats: { views: number; applies: number; payRank: number | null; openJobs: number };
  more: AppJob[]; saved: boolean;
  /** Null when signed out. */
  apply: { state: AppApplyState | null; savedMessage: string | null } | null;
}
export interface AppProfile {
  name: string; headline: string; bio: string; location: string; niches: string; availability: string;
  instagram: string; tiktok: string; youtube: string; portfolio: string;
}
export interface AppBrandKit { photo: string | null; header: string | null; accent: string | null }
export interface AppCreator { slug: string; profile: AppProfile; brand: AppBrandKit | null; verified: number; videos: number; formats: string[]; thumbnails: string[]; publicRate: number | null }
export interface AppCreators { total: number; page: number; nextPage: number | null; creators: AppCreator[] }
export interface AppPortfolioItem { id: string; url: string; platformLabel: string; thumbnail: string | null; title: string }
export interface AppCreatorPage {
  slug: string; profile: AppProfile & { rates: Rates | null }; brand: AppBrandKit | null;
  community: { portfolio: AppPortfolioItem[]; collabs: { id: string; company: string; jobTitle: string; testimonial: string | null; byline: string | null }[] };
}
export type AppRole = "creator" | "brand";
export interface AppMe {
  user: { id: string; name: string; email: string; image: string | null; emailVerified: boolean };
  /** Null until they pick a side. */
  role: AppRole | null;
  profile: { profile: AppProfile & { rates?: Rates; ratesVisibility?: RateVisibility }; shareId: string; searchable: boolean; publicSlug: string | null; invitesOff: boolean } | null;
  brand: AppBrandKit;
}
export interface AppApplication { id: string; job_id: string; job_title: string; company: string; status: string; failure_retryable: number; created_at: string; seen_at?: string | null }
export interface AppDashboard {
  role: AppRole | null;
  postings: { total: number; published: number; pending: number; jobs: { id: string; title: string; company: string; status: string; closing_at: string | null; created_at: string; featured_until: string | null }[] };
  applications: AppApplication[];
}
export interface AppMetrics { impressions: number; briefs: number; clicks: number; sentToSite: number; applications: number; saves: number }
export interface AppPosting extends AppMetrics {
  id: string; title: string; company: string; status: string; closingAt: string | null; createdAt: string;
  featuredPaidAt?: string | null; featuredUntil?: string | null; featuredRefundedAt?: string | null;
  changesQuestions?: string | null; rejectionReason?: string | null; editStatus?: string | null; editRejectionReason?: string | null;
  applicantsTotal?: number; applicantsNew?: number;
}
export interface AppPostings {
  days: number; jobId: string | null; totalJobs: number; page: number; pageSize: number;
  current: AppMetrics; previous: AppMetrics; jobs: AppPosting[]; sources: { label: string; sessions: number }[];
}
export interface AppApplicant {
  id: string; name: string; headline: string; location: string; message: string; replyHref: string; createdAt: string;
  status: ApplicantStatus; verified: number; rates: { label: string; value: string }[]; links: { label: string; url: string; handle: string }[]; brand: AppBrandKit | null;
}
export interface AppApplicants { job: { id: string; title: string; company: string; status: string }; applicants: AppApplicant[]; counts: Record<ApplicantStatus | "all", number> }
export interface AppSaved { jobs: (AppJob & { saved_at: string; open: boolean })[] }

/** The job form's starting point (GET post-job, ?from=<listing> or ?edit=<listing>). Fields are the form's own pairs (lib/job-board/post-form.ts). */
export interface AppPostJob {
  /** new: a new job, from the saved draft if any. relist: a new job from an old listing. changes: answers our questions. edit: changes a listing that is live, or `pending` review. */
  mode: "new" | "relist" | "changes" | "edit";
  /** The listing that saving changes, for "changes" and "edit". */
  jobId: string | null;
  pending: boolean;
  fields: [string, string][];
  questions: { field: string; message: string }[];
  questionsExpireAt: string | null;
}
