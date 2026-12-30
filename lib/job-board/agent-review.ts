import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { safeLink } from "./model";
import { reviewSchema } from "./review-schema";
import { agentClarifications, clarificationsFor } from "./clarifications";
import { changesByEdit } from "./listing-edits";
import { reviewJob } from "./store";

export const agentDecisionSchema = z.object({
  review: reviewSchema.extend({ action: z.enum(["publish", "reject", "close", "defer", "clarify"]) }),
  checkedAt: z.iso.datetime(),
  evidence: z.array(z.object({
    url: z.string().max(2000).refine(value => Boolean(safeLink(value))),
    finding: z.string().trim().min(10).max(500),
  })).max(6),
});

/** Travels with each edit in the queue, so the review agent knows what it is looking at (its rules live in another repo). */
export const EDIT_NOTE = "The brand's changes to its own listing `of`, which is already published and stays live as it was until this is decided. It is not a duplicate of that listing: judge it as an update. `changes` lists every field that differs. publish applies the changes to the live listing (keep campaign_key); reject keeps the live listing as it is and emails the brand rejectionReason; close drops the changes silently. Look hardest at a new application destination, a different brand, and pay that got worse or vaguer.";

// No submitter identifiers or emails are needed by the review agent. Each listing carries its earlier clarification
// rounds (questions and round only), so the agent doesn't ask the same thing twice.
export async function agentReviewQueue(db: D1Database) {
  const jobs = await db.prepare(`SELECT id, edit_of, status, COALESCE(campaign_key, (SELECT l.campaign_key FROM board_jobs l WHERE l.id=board_jobs.edit_of)) AS campaign_key,
    company, title, description, compensation_type, compensation_text, cash_amount,
    deliverables, eligibility, usage_rights, application_url, application_email, closing_at,
    verified_at, updated_at, review_notes, company_website, review_flags, submission_terms, example_videos,
    (featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL) AS featured_paid
    FROM board_jobs WHERE ((status='pending_review'
      -- Approved already, waiting for the brand to confirm its address (listing-emails.ts).
      AND NOT EXISTS (SELECT 1 FROM board_held_approvals h WHERE h.job_id=board_jobs.id AND h.job_updated_at=board_jobs.updated_at)) OR (status='published' AND (closing_at IS NULL OR closing_at>?)))
    ORDER BY verified_at ASC, created_at ASC LIMIT 100`).bind(new Date().toISOString()).all<{ id: string; edit_of: string | null; featured_paid: number } & Record<string, unknown>>();
  const campaigns = await db.prepare(`SELECT id, campaign_key, company, title, application_url, status
    FROM board_jobs WHERE campaign_key IS NOT NULL`).all();
  const rounds = await clarificationsFor(db, jobs.results.map(job => String(job.id)));
  const edits = await changesByEdit(db, jobs.results);
  const withRounds = jobs.results.map(({ edit_of, ...job }) => ({ ...job, clarifications: agentClarifications(rounds.get(String(job.id))),
    ...(edit_of ? { edit: { of: edit_of, about: EDIT_NOTE, changes: edits.get(job.id)?.changes ?? [] } } : {}) }));
  return { jobs: withRounds, campaigns: campaigns.results, limit: 100 };
}

const sameSite = (a: string, b: string) => { try { return new URL(a).hostname.replace(/^www\./, "") === new URL(b).hostname.replace(/^www\./, ""); } catch { return false; } };

export async function applyAgentDecision(db: D1Database, raw: unknown) {
  const decision = agentDecisionSchema.parse(raw), input = decision.review;
  const checked = new Date(decision.checkedAt).getTime();
  if (checked > Date.now() + 60_000 || checked < Date.now() - 86400_000) throw new Error("Agent evidence must be checked within the last 24 hours");
  const job = await db.prepare(`SELECT (featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL) AS featured_paid, company_website FROM board_jobs WHERE id=?`)
    .bind(input.id).first<{ featured_paid: number; company_website: string | null }>();
  if (!job) throw new Error("Listing not found");
  // Rejecting a paid Featured listing refunds the brand (and closing one ends what they paid for), so a person decides:
  // the agent's recommendation is held for manual review in the admin queue, however confident it is.
  if (job.featured_paid && (input.action === "reject" || input.action === "close")) {
    throw new Error(`Paid Featured listing: ${input.action} needs manual review in the admin queue, not the agent`);
  }
  if (input.action === "publish") {
    if (!decision.evidence.length) throw new Error("Agent publication requires evidence");
    // A quick-apply listing with no application page is checked on the brand's website instead.
    const destination = safeLink(input.applicationUrl);
    if (destination ? !decision.evidence.some(item => safeLink(item.url) === destination) : !input.applicationEmail) {
      throw new Error("Agent publication requires fresh application destination evidence");
    }
    if (!destination && job.company_website && !decision.evidence.some(item => sameSite(item.url, job.company_website!))) {
      throw new Error("Agent publication of a quick-apply listing requires evidence from the brand website");
    }
  }
  const notes = `[Daily agent review ${decision.checkedAt}] ${input.notes}\n${decision.evidence.map(item => `${item.url}: ${item.finding}`).join("\n")}`;
  if (notes.length > 3000) throw new Error("Agent review notes exceed 3000 characters");
  if (input.action === "defer") {
    const result = await db.prepare(`UPDATE board_jobs SET status='pending_review', verified_at=NULL,
      review_notes=?, updated_at=? WHERE id=? AND updated_at=?`)
      .bind(notes, new Date().toISOString(), input.id, input.expectedUpdatedAt).run();
    if (!result.meta.changes) throw new Error("Listing changed; reload before reviewing");
  } else {
    await reviewJob(db, { ...input, action: input.action, notes, actor: "agent" });
  }
}
