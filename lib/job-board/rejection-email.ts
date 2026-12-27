import type { D1Database } from "@/cloudflare-env";
import { emailBrandMark } from "@/lib/email/brand";
import { emailPlainText } from "@/lib/email/delivery";

// "Your listing wasn't approved": one transactional email to the brand when its listing is rejected, whoever rejected it
// (admin review or the review agent; both only write the row, and this cron sweep sends). It carries the reviewer's
// brand-facing reason (board_jobs.rejection_reason) when there is one, never the private review notes, and links the
// form to edit and resubmit. One email per rejection (board_jobs.rejection_email_sent_at); see docs/job-board.md.

const DAY = 86400_000;
/** A listing rejected longer ago than this when the sweep first sees it gets no email (the news is stale). */
export const REJECTION_WINDOW_DAYS = 2;
/** The longest brand-facing reason a reviewer can write. */
export const MAX_REJECTION_REASON = 1500;
const BATCH = 10;
const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
const utm = (url: string, content: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=listing-rejected&utm_content=${content}`;
const paragraphs = (text: string) => text.split(/\n{2,}/).map(part => part.trim()).filter(Boolean)
  .map(part => `<p style="margin:0 0 10px">${escape(part).replace(/\n/g, "<br>")}</p>`).join("");

export interface RejectionEmailInput { jobId: string; title: string; company: string; reason: string | null; paid: boolean; origin: string; replyTo: string; /** The live listing, when what was rejected is an edit of it (jobId is then ignored in links). */ editOf?: string | null }

export function rejectionEmail(input: RejectionEmailInput) {
  const short = input.title.length > 80 ? `${input.title.slice(0, 77)}…` : input.title;
  if (input.editOf) return editRejectionEmail(input, short, input.editOf);
  const subject = `Your listing wasn’t approved: “${short}”`;
  const editUrl = utm(`${input.origin}/post-job?from=${encodeURIComponent(input.jobId)}`, "resubmit");
  const dashboardUrl = utm(`${input.origin}/dashboard/postings?job=${encodeURIComponent(input.jobId)}`, "dashboard");
  const reason = input.reason?.trim();
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524;line-height:1.55">${emailBrandMark()}`
    + `<h1 style="font-size:20px">Your listing wasn’t approved</h1>`
    + `<p>Thanks for posting on ugc.community. We reviewed <strong>${escape(input.title)}</strong> at ${escape(input.company)}, and it won’t appear in the job feed as submitted.</p>`
    + (reason
      ? `<p style="margin-bottom:6px"><strong>From our reviewer:</strong></p><div style="border-left:3px solid #E7E1DC;padding:2px 0 2px 14px;margin:0 0 16px">${paragraphs(reason)}</div>`
      : `<p>Every listing needs to state its pay, deliverables, eligibility and usage rights truthfully, with a working application link and a real job creators can do now.</p>`)
    + (input.paid ? `<p>Your payment for this listing is refunded in full. It can take 5 to 10 days to reach your account.</p>` : "")
    + `<p>You’re welcome to submit it again. The form opens with your listing filled in, and it goes back through review.</p>`
    + `<p><a href="${escape(editUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:24px;text-decoration:none">Edit and resubmit</a></p>`
    + `<p>Your listing stays on <a href="${escape(dashboardUrl)}" style="color:#1A1614">your dashboard</a>. If you have questions, reply to this email.</p>`
    + `<p style="font-size:13px;color:#625850">You received this because you submitted this listing on ugc.community. Replies go to ${escape(input.replyTo)}.</p></div>`;
  return { subject, html, text: emailPlainText(html) };
}

/** An edit that was turned down: the live listing is still up as it was, so the email says that first. */
function editRejectionEmail(input: RejectionEmailInput, short: string, jobId: string) {
  const editUrl = utm(`${input.origin}/post-job?edit=${encodeURIComponent(jobId)}`, "edit-again"), reason = input.reason?.trim();
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524;line-height:1.55">${emailBrandMark()}`
    + `<h1 style="font-size:20px">Your changes weren’t approved</h1>`
    + `<p>We reviewed your changes to <strong>${escape(input.title)}</strong> at ${escape(input.company)} and didn’t apply them. Your listing is still up as it was before.</p>`
    + (reason
      ? `<p style="margin-bottom:6px"><strong>From our reviewer:</strong></p><div style="border-left:3px solid #E7E1DC;padding:2px 0 2px 14px;margin:0 0 16px">${paragraphs(reason)}</div>`
      : `<p>Every listing needs to state its pay, deliverables, eligibility and usage rights truthfully, with a working application link and a real job creators can do now.</p>`)
    + `<p><a href="${escape(editUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:24px;text-decoration:none">Edit your listing</a></p>`
    + `<p style="font-size:13px;color:#625850">You received this because you edited this listing on ugc.community. Replies go to ${escape(input.replyTo)}.</p></div>`;
  return { subject: `Your changes weren’t approved: “${short}”`, html, text: emailPlainText(html) };
}

export interface RejectionMessage { to: string; from: { email: string; name: string }; replyTo: string; subject: string; html: string; text: string; headers: Record<string, string> }
type DueRow = { id: string; edit_of: string | null; title: string; company: string; rejection_reason: string | null; featured_paid_at: string | null; paid_upgrades: number; submitter_email: string };

/**
 * Sends the rejection email for listings rejected in the last REJECTION_WINDOW_DAYS that haven't had one. A row is claimed
 * before sending (overlapping cron runs never send twice) and released if the send fails, so the next run tries again.
 */
export async function sendDueRejectionEmails(db: D1Database, send: (message: RejectionMessage) => Promise<unknown>, options: { replyTo: string; origin?: string }, now = new Date()) {
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const due = await db.prepare(`SELECT j.id, j.edit_of, j.title, j.company, j.rejection_reason, j.featured_paid_at, j.submitter_email,
      (SELECT COUNT(*) FROM board_job_upgrades u WHERE u.job_id=j.id) AS paid_upgrades FROM board_jobs j
    WHERE j.status='rejected' AND j.rejection_email_sent_at IS NULL AND j.submitter_email IS NOT NULL AND j.submitter_email<>'' AND j.rejected_at>?
    ORDER BY j.rejected_at LIMIT ${BATCH}`).bind(new Date(now.getTime() - REJECTION_WINDOW_DAYS * DAY).toISOString()).all<DueRow>();
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare("UPDATE board_jobs SET rejection_email_sent_at=? WHERE id=? AND rejection_email_sent_at IS NULL AND status='rejected'").bind(iso, row.id).run();
    if (!claimed.meta.changes) continue;
    try {
      const content = rejectionEmail({ jobId: row.id, editOf: row.edit_of, title: row.title, company: row.company, reason: row.rejection_reason,
        paid: Boolean(row.featured_paid_at) || row.paid_upgrades > 0, origin, replyTo: options.replyTo });
      await send({ to: row.submitter_email, from: { email: "jobs@ugc.community", name: "ugc.community" }, replyTo: options.replyTo, headers: { "X-Listing-ID": row.id }, ...content });
      sent++;
    } catch (error) {
      failed++;
      console.error("Rejection email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_jobs SET rejection_email_sent_at=NULL WHERE id=?").bind(row.id).run();
    }
  }
  return { sent, failed };
}
