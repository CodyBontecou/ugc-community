import type { Application } from "./applications";

/** The subject line brands see; the review step shows it before sending. */
export function applicationSubject(jobTitle: string, creatorName: string) {
  return `UGC application: ${jobTitle} — ${creatorName}`.replace(/[\r\n]/g, " ").slice(0, 250);
}

/** The daily cap enforced in submitApplication; the apply page shows it before the form. */
export const DAILY_APPLICATION_LIMIT = 10;

export type ApplyState =
  | { kind: "form" }
  | { kind: "no-profile" }
  | { kind: "unverified" }
  | { kind: "limit" }
  | { kind: "external"; url: string }
  | { kind: "closed"; closedAt: string | null }
  | { kind: "sent"; sentAt: string }
  | { kind: "sending" }
  | { kind: "retry" }
  | { kind: "uncertain" };

// Pages that load the listing with PUBLIC_FIELDS get `email_apply_enabled` instead of the address (the job page's
// Apply pop-up); others get `application_email`. Either one means the listing takes quick apply.
type JobRow = { status: string; closing_at: string | null; application_email?: string | null; email_apply_enabled?: number | null; application_url: string } | null;
const takesEmail = (job: JobRow) => Boolean(job?.application_email || job?.email_apply_enabled);

/**
 * Which panel the quick-apply page shows in place of (or as) the application form.
 * `job` is the listing whatever its status, `open` whether it is visible right now.
 * Returns null when there is nothing to show (no listing and no earlier application).
 */
export function applyState(input: {
  job: JobRow; open: boolean; existing: Pick<Application, "status" | "created_at" | "lease_until" | "failure_retryable"> | null;
  emailVerified: boolean; hasProfile: boolean; sentToday: number; now: string;
}): ApplyState | null {
  const { job, open, existing, now } = input;
  if (existing) {
    if (existing.status === "sent") return { kind: "sent", sentAt: existing.created_at };
    if (existing.status === "sending") return existing.lease_until && existing.lease_until > now ? { kind: "sending" } : { kind: "uncertain" };
    if (existing.status === "failed" && !existing.failure_retryable) return { kind: "uncertain" };
    // A saved but unsent application can only be sent while the listing is open.
    if (!open || !takesEmail(job)) return { kind: "closed", closedAt: job?.closing_at ?? null };
    if (!input.emailVerified) return { kind: "unverified" };
    return existing.status === "failed" ? { kind: "retry" } : { kind: "form" };
  }
  if (!job) return null;
  if (!open) return job.status === "published" && job.closing_at && job.closing_at <= now ? { kind: "closed", closedAt: job.closing_at } : null;
  if (!takesEmail(job)) return job.application_url ? { kind: "external", url: job.application_url } : { kind: "closed", closedAt: null };
  if (!input.emailVerified) return { kind: "unverified" };
  if (!input.hasProfile) return { kind: "no-profile" };
  if (input.sentToday >= DAILY_APPLICATION_LIMIT) return { kind: "limit" };
  return { kind: "form" };
}
