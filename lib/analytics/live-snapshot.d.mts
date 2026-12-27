// Types for live-snapshot.mjs (plain JS so `node scripts/live/main.mjs` runs without a build step).

export interface LiveMetrics {
  visitors: number;
  views: number;
  applyClicks: number;
  sent: number;
  subscribes: number;
  jobsSubmitted: number;
  profiles: number;
  signups: number;
  newJobs: number;
}

export interface LiveJob {
  id: string;
  status: string;
  company: string;
  title: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  submitter_email: string | null;
  /** The live listing these are changes to, and what they change (review rows only). */
  edit_of?: string | null; changes?: { field: string; label: string; from: string; to: string }[] | null;
  review_flags: string[];
  review_notes: string | null;
  featured_until: string | null;
  application_url: string | null;
  application_email: string | null;
  pay_per_video_usd: number | null;
  compensation_text: string | null;
  closing_at: string | null;
  company_website: string | null;
}

/** A listing waiting for review, with the text the reviewer reads. */
export interface LiveReviewJob extends LiveJob {
  details: {
    description: string | null;
    deliverables: string | null;
    eligibility: string | null;
    usage_rights: string | null;
    compensation_type: string | null;
    cash_amount: number | null;
    campaign_key: string | null;
    /** A paid Featured listing: the brand can't be asked for changes, and rejecting it refunds them. */
    featured_paid: boolean;
  } | null;
}

export interface LivePosting extends LiveJob {
  featured: boolean;
  /** Today's tracked impressions, brief opens and apply clicks (visitors who allow analytics). */
  today: { impressions: number; opens: number; clicks: number };
  /** Server-side clicks through /go over the last 7 days and today (everyone). */
  clicks7d: number;
  goToday: number;
}

export interface LiveClick {
  id: string;
  kind: "click";
  at: string;
  jobId: string | null;
  job: string;
  destination: string;
  source: string;
  device: string;
  session: string;
}

export interface LiveSent {
  id: string;
  kind: "sent";
  at: string;
  jobId: string;
  job: string;
  status: string;
  replyEmail: string | null;
}

export interface LiveTrailStep {
  at: string | null;
  text: string;
  strong?: boolean;
  dim?: boolean;
  warn?: boolean;
}

export interface LiveVisitor {
  id: string;
  source: string;
  device: string;
  start: string;
  end: string;
  events: number;
  pages: string[];
  /** Visible seconds, from page_engagement events. */
  engaged: number;
  did: string[];
  trail: LiveTrailStep[];
}

export interface LiveSignup {
  id: string;
  email: string;
  at: string;
}

export interface Snapshot {
  at: string;
  today: LiveMetrics;
  /** Yesterday up to the same clock time. */
  yday: LiveMetrics;
  sources: { key: string; n: number }[];
  devices: { key: string; n: number }[];
  pages: { key: string; n: number }[];
  /** Today's sessions by the hour they started, 0–23. */
  hourly: number[];
  review: LiveReviewJob[];
  clicks: LiveClick[];
  sent: LiveSent[];
  postings: LivePosting[];
  visitors: LiveVisitor[];
  signups: LiveSignup[];
  sessions: Record<string, LiveVisitor>;
}

export interface Change {
  key: string;
  at: string;
  text: string;
  seen: boolean;
}

export function hourOf(iso: string, timeZone?: string): number;
export function dayBounds(now: Date, timeZone?: string): { today: Date; yday: Date; week: Date };
export function queries(now: Date, timeZone?: string): string[];
export function buildSnapshot(rows: Record<string, unknown>[][], now: Date, timeZone?: string): Snapshot;
export function describeSession(session: unknown, jobName: (id: string) => string): LiveVisitor;
export function trackChanges(prev: Snapshot | null, next: Snapshot, changes: Change[]): Change[];
export function markSeen(changes: Change[]): Change[];
export function dropSeen(changes: Change[]): Change[];
export function changedKeys(changes: Change[]): Set<string>;
export function reachLabel(kind: string): string;
export function runText(run: { sent: unknown[]; followups: unknown[]; skipped: unknown[] }): string;
