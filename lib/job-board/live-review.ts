import * as z from "zod";
import type { BoardJob } from "./model";
import type { ReviewInput } from "./store";
import { questionsSchema } from "./clarifications";
import { MAX_REJECTION_REASON } from "./rejection-email";

// Reviews from the owner's terminal (`pnpm live`, the Rex "ugc live" tab): approve, reject or ask for changes on a
// listing as it was submitted, without the admin page's form. POST /api/admin/live-review takes a bearer token
// (the LIVE_REVIEW_TOKEN Worker secret) instead of a browser session, builds the full review from the stored row, and
// then runs the same reviewJob and follow-ups as the admin page (finishReview).

export const liveReviewSchema = z.object({
  id: z.string().min(1).max(100),
  /** The updated_at the reviewer saw; a listing that changed since is refused (reload and look again). */
  expectedUpdatedAt: z.iso.datetime(),
  action: z.enum(["publish", "reject", "clarify"]),
  /** For "clarify": 1 to 4 questions for the brand. */
  questions: questionsSchema.optional(),
  /** For "reject": the reason the brand is emailed. */
  rejectionReason: z.string().max(MAX_REJECTION_REASON).optional(),
});
export type LiveReview = z.infer<typeof liveReviewSchema>;

/** True when the request carries `Authorization: Bearer <secret>`. No secret configured: nobody gets in. */
export async function liveReviewAuthorized(request: Request, secret: string | undefined) {
  if (!secret || secret.length < 32) return false;
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) return false;
  // Compare digests so the time taken says nothing about how much of the token matched.
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(match[1]), digest(secret)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const slug = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** The campaign identifier a one-tap approval uses when the listing has none: brand-title-yyyy-mm. */
export function suggestedCampaignKey(job: Pick<BoardJob, "company" | "title" | "created_at">) {
  const parts = [slug(job.company).slice(0, 40), slug(job.title).slice(0, 80), String(job.created_at).slice(0, 7)].filter(Boolean);
  return parts.join("-").replace(/-+/g, "-").slice(0, 200);
}

/**
 * The review the admin page would send for this listing left as submitted. Approving from the terminal is one tap: the
 * owner's tap stands for the page's "I checked the employer, pay and destination" box (decided 2026-12-16).
 */
export function liveReviewInput(job: BoardJob, review: LiveReview, actor: string): ReviewInput {
  const cash = Number(job.cash_amount);
  return {
    id: job.id,
    expectedUpdatedAt: review.expectedUpdatedAt,
    action: review.action,
    actor,
    company: job.company ?? "",
    title: job.title ?? "",
    description: job.description ?? "",
    compensationType: job.compensation_type,
    compensationText: job.compensation_text ?? "",
    cashAmount: cash > 0 ? cash : null,
    deliverables: job.deliverables ?? "",
    eligibility: job.eligibility ?? "",
    usageRights: job.usage_rights ?? "",
    applicationUrl: job.application_url ?? "",
    applicationEmail: job.application_email ?? "",
    closingAt: job.closing_at ?? null,
    campaignKey: job.campaign_key || suggestedCampaignKey(job),
    notes: job.review_notes ?? "",
    verified: review.action === "publish",
    ...(review.action === "clarify" ? { questions: review.questions } : {}),
    ...(review.action === "reject" && review.rejectionReason?.trim() ? { rejectionReason: review.rejectionReason.trim() } : {}),
  };
}
