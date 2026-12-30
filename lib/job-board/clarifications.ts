import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { emailBrandMark } from "@/lib/email/brand";
import { emailPlainText } from "@/lib/email/delivery";

// "Needs changes": a reviewer asks a brand specific questions about a listing that can't be published as written.
// The listing moves pending_review -> needs_changes (not public), the brand is emailed, fixes the listing in the
// post-job form, and it goes back to pending_review. Every round is a row in board_job_clarifications (migration 0026).

export const MAX_ROUNDS = 2;
export const MAX_QUESTIONS = 4;
/** One email per listing in this window. */
export const MIN_HOURS_BETWEEN = 72;
/** A listing nobody fixes within this many days is closed. */
export const EXPIRY_DAYS = 14;
const HOUR = 3600_000, DAY = 86400_000;

/** Submission-form field names a question can point at (the `name` attributes in components/job-board/submission-form.tsx), or "general". */
export const QUESTION_FIELDS = ["general", "contactEmail", "company", "companyWebsite", "title", "description", "compensationType", "payAmount", "payUpTo", "payUnit", "currency",
  "commissionPercent", "payVariable", "payNotes", "videos", "videosPer", "minSeconds", "maxSeconds", "platforms", "postedFrom", "revisions", "deliveryDays", "deliverablesNotes",
  "worldwide", "countries", "otherCountries", "minAge", "languages", "eligibilityNotes", "usageDuration", "usageNotes", "exclusivityDays", "niches",
  "applicationUrl", "applicationEmail", "closingDate"] as const;
export const questionSchema = z.object({
  field: z.enum(QUESTION_FIELDS),
  message: z.string().trim().min(3).max(500),
});
export const questionsSchema = z.array(questionSchema).min(1).max(MAX_QUESTIONS);
export type ClarificationQuestion = z.infer<typeof questionSchema>;

/** A refusal the reviewer can read and act on. */
export class ClarifyError extends Error {}

export interface Clarification {
  id: string; job_id: string; round: number; questions: ClarificationQuestion[];
  created_at: string; sent_at: string | null; answered_at: string | null; expires_at: string; outcome: string | null; created_by: string;
}
type Row = Omit<Clarification, "questions"> & { questions: string };
const parse = (row: Row): Clarification => {
  let questions: ClarificationQuestion[] = [];
  try { const parsed = questionsSchema.safeParse(JSON.parse(row.questions)); if (parsed.success) questions = parsed.data; } catch { /* unreadable row */ }
  return { ...row, questions };
};

const COLUMNS = "id, job_id, round, questions, created_at, sent_at, answered_at, expires_at, outcome, created_by";

/** The rounds asked about each listing, oldest first. */
export async function clarificationsFor(db: D1Database, jobIds: string[]) {
  const out = new Map<string, Clarification[]>();
  for (let i = 0; i < jobIds.length; i += 50) {
    const ids = jobIds.slice(i, i + 50);
    const rows = await db.prepare(`SELECT ${COLUMNS} FROM board_job_clarifications WHERE job_id IN (${ids.map(() => "?").join(",")}) ORDER BY job_id, round`)
      .bind(...ids).all<Row>();
    for (const row of rows.results) out.set(row.job_id, [...(out.get(row.job_id) ?? []), parse(row)]);
  }
  return out;
}

/** What the review agent may see of earlier rounds: the questions and round, no emails, account ids or who asked. */
export const agentClarifications = (rounds: Clarification[] = []) =>
  rounds.map(({ round, questions, created_at, answered_at, outcome }) => ({ round, questions, askedAt: created_at, answered: Boolean(answered_at), outcome }));

/** Asks the brand about a listing waiting in review. Called by reviewJob; the status change and the record are one batch. */
export async function askForChanges(db: D1Database, input: { jobId: string; expectedUpdatedAt: string; questions: unknown; notes: string; createdBy: string }, now = new Date().toISOString()) {
  const parsed = questionsSchema.safeParse(input.questions);
  if (!parsed.success) throw new ClarifyError(`Ask 1 to ${MAX_QUESTIONS} questions, each at least 3 characters`);
  const job = await db.prepare("SELECT status, updated_at, (featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL) AS featured_paid FROM board_jobs WHERE id=?")
    .bind(input.jobId).first<{ status: string; updated_at: string; featured_paid: number }>();
  if (!job) throw new ClarifyError("Listing not found");
  if (job.updated_at !== input.expectedUpdatedAt) throw new ClarifyError("Listing changed; reload before reviewing");
  if (job.status !== "pending_review") throw new ClarifyError("Changes can only be requested from a listing awaiting review");
  if (job.featured_paid) throw new ClarifyError("Paid Featured listing: the owner decides, so changes can't be requested here");
  const earlier = await db.prepare("SELECT COUNT(*) AS n, MAX(created_at) AS last FROM board_job_clarifications WHERE job_id=?").bind(input.jobId).first<{ n: number; last: string | null }>();
  if ((earlier?.n ?? 0) >= MAX_ROUNDS) throw new ClarifyError(`Already asked ${MAX_ROUNDS} times: publish, reject or close this listing`);
  if (earlier?.last && new Date(earlier.last).getTime() > new Date(now).getTime() - MIN_HOURS_BETWEEN * HOUR) throw new ClarifyError(`Asked less than ${MIN_HOURS_BETWEEN} hours ago: wait before asking again`);
  const expires = new Date(new Date(now).getTime() + EXPIRY_DAYS * DAY).toISOString();
  // Both statements check the listing as it was read, so a race with another review changes nothing.
  const [saved, moved] = await db.batch([
    db.prepare(`INSERT INTO board_job_clarifications (id, job_id, round, questions, created_at, expires_at, created_by)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM board_jobs WHERE id=? AND status='pending_review' AND updated_at=?)`)
      .bind(crypto.randomUUID(), input.jobId, (earlier?.n ?? 0) + 1, JSON.stringify(parsed.data), now, expires, input.createdBy, input.jobId, input.expectedUpdatedAt),
    db.prepare("UPDATE board_jobs SET status='needs_changes', verified_at=NULL, review_notes=?, updated_at=? WHERE id=? AND status='pending_review' AND updated_at=?")
      .bind(input.notes, now, input.jobId, input.expectedUpdatedAt),
  ]);
  if (!saved.meta.changes || !moved.meta.changes) throw new ClarifyError("Listing changed; reload before reviewing");
}

/** The open questions on a listing that belongs to this account, for the form that answers them. Null when there are none. */
export async function openClarification(db: D1Database, jobId: string, userId: string) {
  const row = await db.prepare(`SELECT c.id, c.job_id, c.round, c.questions, c.created_at, c.sent_at, c.answered_at, c.expires_at, c.outcome, c.created_by FROM board_job_clarifications c JOIN board_jobs j ON j.id=c.job_id
    WHERE c.job_id=? AND j.submitter_user_id=? AND j.status='needs_changes' AND c.answered_at IS NULL AND c.outcome IS NULL ORDER BY c.round DESC LIMIT 1`).bind(jobId, userId).first<Row>();
  return row ? parse(row) : null;
}

/** A review that settles a listing while a question is open ends that round with the decision. */
export async function closeOpenRound(db: D1Database, jobId: string, outcome: "published" | "rejected" | "closed") {
  await db.prepare("UPDATE board_job_clarifications SET outcome=? WHERE job_id=? AND answered_at IS NULL AND outcome IS NULL").bind(outcome, jobId).run();
}

/** Closes listings whose questions went unanswered for EXPIRY_DAYS. Runs from the 10-minute cron. Returns how many lapsed. */
export async function expireNeedsChanges(db: D1Database, now = new Date().toISOString()) {
  const due = await db.prepare(`SELECT c.id, c.job_id FROM board_job_clarifications c JOIN board_jobs j ON j.id=c.job_id
    WHERE j.status='needs_changes' AND c.answered_at IS NULL AND c.outcome IS NULL AND c.expires_at<=? LIMIT 50`).bind(now).all<{ id: string; job_id: string }>();
  let closed = 0;
  for (const { id, job_id } of due.results) {
    const [moved] = await db.batch([
      db.prepare(`UPDATE board_jobs SET status='closed', review_notes=trim(review_notes || char(10) || ?), updated_at=? WHERE id=? AND status='needs_changes'`)
        .bind(`Closed: no response to the questions within ${EXPIRY_DAYS} days (${now.slice(0, 10)}).`, now, job_id),
      db.prepare("UPDATE board_job_clarifications SET outcome='expired' WHERE id=? AND answered_at IS NULL AND outcome IS NULL").bind(id),
    ]);
    closed += moved.meta.changes ? 1 : 0;
  }
  return closed;
}

/** The brand fixed the listing: ends the open round as answered. Called when a resubmission is saved. */
export const markAnswered = (db: D1Database, jobId: string, now: string) =>
  db.prepare("UPDATE board_job_clarifications SET answered_at=?, outcome='answered' WHERE job_id=? AND answered_at IS NULL AND outcome IS NULL").bind(now, jobId);

const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
const labelOf = (field: string) => field === "general" ? "About your listing" : field.replace(/([A-Z])/g, " $1").replace(/^./, letter => letter.toUpperCase());
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export interface ClarificationEmailInput { title: string; company: string; questions: ClarificationQuestion[]; round: number; expiresAt: string; updateUrl: string; replyTo: string; /** The questions are about changes to a listing that is already live. */ edit?: boolean }

/** The transactional email asking a brand to update its listing: plain, no marketing and no list footer, with the reason they got it. */
export function clarificationEmail(input: ClarificationEmailInput) {
  const listing = `${input.title} at ${input.company}`;
  const subject = (input.edit ? `A question about your changes to "${input.title}"` : `Changes needed before we can publish "${input.title}"`).slice(0, 200);
  const intro = input.edit ? `Your changes to <strong>${escape(listing)}</strong> are waiting in review on ugc.community, and we can't apply them as written. Your listing stays up as it was until then.`
    : `Your listing <strong>${escape(listing)}</strong> is waiting in review on ugc.community. We can't publish it as written.`;
  const items = input.questions.map(question => `<li style="margin:0 0 14px 0"><strong>${escape(labelOf(question.field))}</strong><br>${escape(question.message)}</li>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524;line-height:1.55">${emailBrandMark()}`
    + `<h1 style="font-size:20px">${input.edit ? "We have a question about your changes" : "We need a few changes before publishing your listing"}</h1>`
    + `<p>${intro} Could you answer the ${input.questions.length === 1 ? "question" : "questions"} below by updating the listing?</p>`
    + `<ol style="padding-left:20px">${items}</ol>`
    + `<p><a href="${escape(input.updateUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:24px;text-decoration:none">Update your listing</a></p>`
    + `<p>The form opens with your listing filled in and the fields we asked about marked. Saving it sends ${input.edit ? "your changes" : "the listing"} back to review.</p>`
    + `<p>Please do this by <strong>${escape(day(input.expiresAt))}</strong>. ${input.edit ? "After that your changes are dropped, and you can always edit the listing again." : "After that the listing is closed, and you can always post it again."}</p>`
    + `<p style="font-size:13px;color:#625850">You received this because you submitted this listing on ugc.community (question round ${input.round} of ${MAX_ROUNDS}). Replies go to ${escape(input.replyTo)}.</p></div>`;
  return { subject, html, text: emailPlainText(html) };
}

export interface ClarificationMessage { to: string; from: { email: string; name: string }; replyTo: string; subject: string; html: string; text: string; headers: Record<string, string> }
export interface SendOptions { replyTo?: string; appUrl?: string }
/** Where replies go: CLARIFICATION_REPLY_TO, a ugc.community address the owner routes in Cloudflare Email Routing. */
export const DEFAULT_REPLY_TO = "jobs@ugc.community";

/**
 * Emails the brand for rounds not sent yet (the review actions only record them, so admin and agent decisions send the same way).
 * A round is claimed by setting sent_at first, so overlapping runs don't send twice; a failed send releases it for the next run,
 * for two days.
 */
export async function sendPendingClarifications(db: D1Database, send: (message: ClarificationMessage) => Promise<unknown>, options: SendOptions = {}, now = new Date().toISOString()) {
  const appUrl = (options.appUrl || "https://ugc.community").replace(/\/$/, "");
  const replyTo = options.replyTo || DEFAULT_REPLY_TO;
  const due = await db.prepare(`SELECT c.id, c.job_id, c.round, c.questions, c.expires_at, j.title, j.company, j.submitter_email, j.edit_of
    FROM board_job_clarifications c JOIN board_jobs j ON j.id=c.job_id
    WHERE c.sent_at IS NULL AND c.outcome IS NULL AND j.status='needs_changes' AND j.submitter_email IS NOT NULL AND c.expires_at>? AND c.created_at>? LIMIT 10`)
    .bind(now, new Date(new Date(now).getTime() - 2 * DAY).toISOString()).all<{ id: string; job_id: string; round: number; questions: string; expires_at: string; title: string; company: string; submitter_email: string; edit_of: string | null }>();
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare("UPDATE board_job_clarifications SET sent_at=? WHERE id=? AND sent_at IS NULL").bind(now, row.id).run();
    if (!claimed.meta.changes) continue;
    const parsed = parse({ ...row, created_at: now, sent_at: null, answered_at: null, outcome: null, created_by: "" });
    try {
      const content = clarificationEmail({ title: row.title, company: row.company, questions: parsed.questions, round: row.round, expiresAt: row.expires_at,
        updateUrl: `${appUrl}/post-job?${row.edit_of ? "edit" : "from"}=${encodeURIComponent(row.edit_of ?? row.job_id)}`, replyTo, edit: Boolean(row.edit_of) });
      await send({ to: row.submitter_email, from: { email: "jobs@ugc.community", name: "ugc.community" }, replyTo, headers: { "X-Clarification-ID": row.id, "X-Listing-ID": row.edit_of ?? row.job_id }, ...content });
      sent++;
    } catch (error) {
      failed++;
      console.error("Clarification email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_job_clarifications SET sent_at=NULL WHERE id=?").bind(row.id).run();
    }
  }
  return { sent, failed };
}
