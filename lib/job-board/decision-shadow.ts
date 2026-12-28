import type { D1Database } from "@/cloudflare-env";
import { decide, type Decision, type Question } from "@/lib/decisions/jev";

/**
 * Shadow scoring with a decision model (Jev). New listings are scored once when they are submitted, and a creator
 * space is scored when it gets its first open report. Scores are stored in `decision_scores` and nothing acts on them
 * yet: no publish, reject or hide depends on them, and neither the review agent nor admins see them, so their
 * decisions stay an unbiased label to compare the scores against (`pnpm db:jobs:decision-report`).
 *
 * Privacy: the state sent to the model never includes a submitter's or reporter's account id or email, only what the
 * listing or space itself shows (plus the review flags, which describe domains).
 */

const MAX_ATTEMPTS = 3;

export const LISTING_QUESTIONS: Record<string, Question> = {
  scam: { type: "noul", instructions: "This listing is a scam: it tries to get money, personal data, account access or unpaid work from creators under false pretences." },
  creator_pays: { type: "noul", instructions: "This listing asks creators to pay something: a fee, a deposit, a starter kit, training, or buying a product at their own cost without reimbursement." },
  off_platform: { type: "noul", instructions: "This listing tells applicants to apply or make contact through a messaging app such as Telegram, WhatsApp, Signal or a personal DM." },
  not_a_job: { type: "noul", instructions: "This listing is not a real paid or product-for-content UGC job, but an ad for a course, an agency sign-up, a referral scheme, an MLM or something unrelated." },
  recommendation: {
    type: "choice",
    instructions: "What should a careful job-board moderator do with this listing?",
    criteria: {
      publish: "Publish: a plausible, clearly described UGC job from a real brand, with terms a creator can understand.",
      review: "Look closer: it may be legitimate, but something is unclear, inconsistent or unusual.",
      reject: "Reject: spam, a scam, not a UGC job, or a listing that asks creators to pay.",
    },
  },
};

export const SPACE_QUESTIONS: Record<string, Question> = {
  violation: {
    type: "choice",
    instructions: "A creator's public profile page was reported. Read the page content (not the report) and say which describes the page best.",
    criteria: {
      fine: "Fine: an ordinary creator portfolio or profile.",
      spam: "Spam: mostly advertising, link farming or content unrelated to the creator's work.",
      scam: "Scam: asks visitors for money, payment details, gift cards, crypto or login details, or promises income.",
      impersonation: "Impersonation: claims to be a different, well-known person or brand.",
      offensive: "Offensive: hateful, harassing, sexual or violent content.",
    },
  },
  severity: {
    type: "score",
    instructions: "How much does this page need a moderator to act?",
    criteria: ["No action: nothing wrong.", "Minor: a small issue, fine to leave up.", "Needs action: should be reviewed and probably edited or hidden.", "Harmful: should be hidden now."],
  },
};

interface JobRow {
  id: string; company: string; title: string; description: string; compensation_type: string; compensation_text: string; cash_amount: number | null;
  deliverables: string; eligibility: string; usage_rights: string; application_url: string; application_email: string | null; closing_at: string | null;
  company_website: string | null; review_flags: string | null;
}

const host = (url: string | null) => { try { return url ? new URL(url).hostname : null; } catch { return null; } };

/** What the listing shows a creator, plus the review flags. No submitter identity or contact email. */
export function listingState(job: JobRow) {
  let flags: string[] = [];
  try { flags = (JSON.parse(job.review_flags ?? "[]") as { message: string }[]).map(flag => flag.message); } catch { /* none */ }
  return {
    brand: job.company, brand_website: job.company_website, title: job.title, description: job.description.slice(0, 6000),
    compensation: { type: job.compensation_type, terms: job.compensation_text, cash_amount_usd: job.cash_amount },
    deliverables: job.deliverables, eligibility: job.eligibility, usage_rights: job.usage_rights,
    application_link: job.application_url, application_link_domain: host(job.application_url),
    application_email_domain: job.application_email?.split("@").pop() ?? null,
    closing_at: job.closing_at, automated_review_flags: flags,
  };
}

/** Visible text and link targets of a space; markup and CSS are dropped. */
export function spaceState(html: string, reportReasons: string[]) {
  const links = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map(match => match[1]).filter(href => /^(https?:|mailto:)/i.test(href)).slice(0, 30);
  const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 6000);
  return { page_text: text, links, report_reasons: reportReasons };
}

export type Decider = (state: unknown, questions: Record<string, Question>) => Promise<Decision>;
export const jevDecider = (apiKey: string, fetcher?: typeof fetch): Decider => (state, questions) => decide(apiKey, state, questions, { fetcher });

async function record(db: D1Database, type: "job" | "space", id: string, run: () => Promise<Decision>, replace: boolean) {
  let decision: Decision | null = null, error: string | null = null;
  try { decision = await run(); } catch (caught) { error = (caught instanceof Error ? caught.message : String(caught)).slice(0, 500); }
  // A listing keeps its first successful score; a failed one is retried by the sweep. A space is rescored on each
  // new first report, so it replaces whatever was there.
  await db.prepare(`INSERT INTO decision_scores (subject_type, subject_id, model, answers_json, error, attempts, cost, latency_ms, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
    ON CONFLICT (subject_type, subject_id) DO UPDATE SET model=excluded.model, answers_json=excluded.answers_json, error=excluded.error,
      attempts=CASE WHEN ? THEN 1 ELSE decision_scores.attempts + 1 END, cost=excluded.cost, latency_ms=excluded.latency_ms, created_at=excluded.created_at
    WHERE ? OR decision_scores.error IS NOT NULL`)
    .bind(type, id, decision?.model ?? null, decision ? JSON.stringify(decision.answers) : null, error, decision?.cost ?? null, decision?.latencyMs ?? null, Date.now(),
      replace ? 1 : 0, replace ? 1 : 0).run();
  if (error) console.warn(`Decision shadow score failed for ${type} ${id}: ${error}`);
  return { ok: !error };
}

/** What a listing shows a creator (listingState), or null when it doesn't exist. */
export async function listingStateById(db: D1Database, jobId: string) {
  const job = await db.prepare(`SELECT id, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, eligibility,
    usage_rights, application_url, application_email, closing_at, company_website, review_flags FROM board_jobs WHERE id=?`).bind(jobId).first<JobRow>();
  return job ? listingState(job) : null;
}

export async function scoreListing(db: D1Database, jobId: string, decider: Decider) {
  const state = await listingStateById(db, jobId);
  if (!state) return { ok: false };
  return record(db, "job", jobId, () => decider(state, LISTING_QUESTIONS), false);
}

export async function scoreReportedSpace(db: D1Database, userId: string, decider: Decider) {
  const space = await db.prepare("SELECT html FROM creator_spaces WHERE user_id=?").bind(userId).first<{ html: string }>();
  if (!space) return { ok: false };
  const reasons = (await db.prepare("SELECT reason FROM creator_space_reports WHERE user_id=? AND resolved_at IS NULL").bind(userId).all<{ reason: string }>()).results.map(row => row.reason);
  return record(db, "space", userId, () => decider(spaceState(space.html, reasons), SPACE_QUESTIONS), true);
}

/** Cron: score pending listings from the last week that have no score yet, or whose scoring failed (up to 3 tries). */
export async function sweepListingScores(db: D1Database, decider: Decider, limit = 10) {
  const since = new Date(Date.now() - 7 * 86400_000).toISOString();
  const jobs = (await db.prepare(`SELECT j.id FROM board_jobs j LEFT JOIN decision_scores d ON d.subject_type='job' AND d.subject_id=j.id
    WHERE j.status='pending_review' AND j.edit_of IS NULL AND j.created_at>=? AND (d.subject_id IS NULL OR (d.error IS NOT NULL AND d.attempts<?))
    ORDER BY j.created_at LIMIT ?`).bind(since, MAX_ATTEMPTS, limit).all<{ id: string }>()).results;
  let scored = 0;
  for (const job of jobs) if ((await scoreListing(db, job.id, decider)).ok) scored++;
  return { candidates: jobs.length, scored };
}
