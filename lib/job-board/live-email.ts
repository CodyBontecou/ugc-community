import type { D1Database } from "@/cloudflare-env";
import { emailBrandMark } from "@/lib/email/brand";
import { emailPlainText } from "@/lib/email/delivery";
import { RESULTS_AFTER_DAYS } from "./results-email";

// "Your listing is live": one transactional email to the brand when its listing is published, whoever published it
// (admin review or the review agent; both only write the row, and this cron sweep sends). No offer and no list footer:
// it confirms the brand's own submission. The day-3 results email carries the numbers and the Boost offer.
// One email per listing (board_jobs.live_email_sent_at), so a listing closed and published again isn't announced twice.

const DAY = 86400_000;
/** A listing published longer ago than this when the sweep first sees it gets no email (the news is stale). */
export const LIVE_WINDOW_DAYS = 2;
const BATCH = 10;
const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const utm = (url: string, content: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=listing-live&utm_content=${content}`;

export interface LiveEmailInput { jobId: string; title: string; company: string; closingAt: string | null; origin: string; replyTo: string }

export function liveEmail(input: LiveEmailInput) {
  const short = input.title.length > 80 ? `${input.title.slice(0, 77)}…` : input.title;
  const subject = `Your listing is live: “${short}”`;
  const listingUrl = utm(`${input.origin}/jobs/${encodeURIComponent(input.jobId)}`, "listing");
  const dashboardUrl = utm(`${input.origin}/dashboard/postings?job=${encodeURIComponent(input.jobId)}`, "dashboard");
  const editUrl = utm(`${input.origin}/post-job?edit=${encodeURIComponent(input.jobId)}`, "edit");
  const closing = input.closingAt ? ` It stays up until <strong>${escape(day(input.closingAt))}</strong>.` : "";
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524;line-height:1.55">${emailBrandMark()}`
    + `<h1 style="font-size:20px">Your listing is live</h1>`
    + `<p>Thanks for posting on ugc.community. <strong>${escape(input.title)}</strong> at ${escape(input.company)} is now in the job feed, where creators can find it and apply.${closing}</p>`
    + `<p><a href="${escape(listingUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:24px;text-decoration:none">See your listing</a></p>`
    + `<p>Reviewers sometimes tidy a listing's wording or labels before publishing, so it may read a little differently from what you sent. If anything should change, now or later, <a href="${escape(editUrl)}" style="color:#1A1614">edit your listing</a>. It stays live while we review the changes.</p>`
    + `<p>Views and apply clicks show up on <a href="${escape(dashboardUrl)}" style="color:#1A1614">your dashboard</a>, and in ${RESULTS_AFTER_DAYS} days we'll email you how it's doing.</p>`
    + `<p style="font-size:13px;color:#625850">You received this because you submitted this listing on ugc.community. Replies go to ${escape(input.replyTo)}.</p></div>`;
  return { subject, html, text: emailPlainText(html) };
}

export interface LiveMessage { to: string; from: { email: string; name: string }; replyTo: string; subject: string; html: string; text: string; headers: Record<string, string> }
type DueRow = { id: string; title: string; company: string; closing_at: string | null; submitter_email: string };

/**
 * Sends the live email for listings published in the last LIVE_WINDOW_DAYS that haven't had one. A row is claimed before
 * sending (overlapping cron runs never send twice) and released if the send fails, so the next run tries again.
 */
export async function sendDueLiveEmails(db: D1Database, send: (message: LiveMessage) => Promise<unknown>, options: { replyTo: string; origin?: string }, now = new Date()) {
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const due = await db.prepare(`SELECT id, title, company, closing_at, submitter_email FROM board_jobs
    WHERE status='published' AND live_email_sent_at IS NULL AND submitter_email IS NOT NULL AND submitter_email<>''
      AND published_at>? AND (closing_at IS NULL OR closing_at>?)
    ORDER BY published_at LIMIT ${BATCH}`).bind(new Date(now.getTime() - LIVE_WINDOW_DAYS * DAY).toISOString(), iso).all<DueRow>();
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare("UPDATE board_jobs SET live_email_sent_at=? WHERE id=? AND live_email_sent_at IS NULL").bind(iso, row.id).run();
    if (!claimed.meta.changes) continue;
    try {
      const content = liveEmail({ jobId: row.id, title: row.title, company: row.company, closingAt: row.closing_at, origin, replyTo: options.replyTo });
      await send({ to: row.submitter_email, from: { email: "jobs@ugc.community", name: "ugc.community" }, replyTo: options.replyTo, headers: { "X-Listing-ID": row.id }, ...content });
      sent++;
    } catch (error) {
      failed++;
      console.error("Live email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_jobs SET live_email_sent_at=NULL WHERE id=?").bind(row.id).run();
    }
  }
  return { sent, failed };
}

export interface EditLiveEmailInput { jobId: string; title: string; company: string; origin: string; replyTo: string }

/** "Your changes are live": sent when an edit to a live listing is approved (lib/job-board/listing-edits.ts). */
export function editLiveEmail(input: EditLiveEmailInput) {
  const short = input.title.length > 80 ? `${input.title.slice(0, 77)}…` : input.title;
  const campaign = (url: string, content: string) => utm(url, content).replace("listing-live", "listing-edit-live");
  const listingUrl = campaign(`${input.origin}/jobs/${encodeURIComponent(input.jobId)}`, "listing");
  const editUrl = campaign(`${input.origin}/post-job?edit=${encodeURIComponent(input.jobId)}`, "edit");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524;line-height:1.55">${emailBrandMark()}`
    + `<h1 style="font-size:20px">Your changes are live</h1>`
    + `<p>We approved your changes to <strong>${escape(input.title)}</strong> at ${escape(input.company)}. Creators see the new version now. The link and the applications you already have are unchanged.</p>`
    + `<p><a href="${escape(listingUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:24px;text-decoration:none">See your listing</a></p>`
    + `<p>Something else to change? <a href="${escape(editUrl)}" style="color:#1A1614">Edit it again</a>.</p>`
    + `<p style="font-size:13px;color:#625850">You received this because you edited this listing on ugc.community. Replies go to ${escape(input.replyTo)}.</p></div>`;
  return { subject: `Your changes are live: “${short}”`, html, text: emailPlainText(html) };
}

/** Sends editLiveEmail once per approved edit, claimed on the edit's own row like the live email above. */
export async function sendDueEditLiveEmails(db: D1Database, send: (message: LiveMessage) => Promise<unknown>, options: { replyTo: string; origin?: string }, now = new Date()) {
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const due = await db.prepare(`SELECT e.id, l.id AS job_id, l.title, l.company, l.submitter_email FROM board_jobs e JOIN board_jobs l ON l.id=e.edit_of
    WHERE e.edit_of IS NOT NULL AND e.edit_applied_at>? AND e.live_email_sent_at IS NULL AND l.status='published' AND l.submitter_email IS NOT NULL AND l.submitter_email<>''
    ORDER BY e.edit_applied_at LIMIT ${BATCH}`).bind(new Date(now.getTime() - LIVE_WINDOW_DAYS * DAY).toISOString())
    .all<{ id: string; job_id: string; title: string; company: string; submitter_email: string }>();
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare("UPDATE board_jobs SET live_email_sent_at=? WHERE id=? AND live_email_sent_at IS NULL").bind(iso, row.id).run();
    if (!claimed.meta.changes) continue;
    try {
      const content = editLiveEmail({ jobId: row.job_id, title: row.title, company: row.company, origin, replyTo: options.replyTo });
      await send({ to: row.submitter_email, from: { email: "jobs@ugc.community", name: "ugc.community" }, replyTo: options.replyTo, headers: { "X-Listing-ID": row.job_id }, ...content });
      sent++;
    } catch (error) {
      failed++;
      console.error("Edit live email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_jobs SET live_email_sent_at=NULL WHERE id=?").bind(row.id).run();
    }
  }
  return { sent, failed };
}
