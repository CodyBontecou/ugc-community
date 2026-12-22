import type { D1Database } from "@/cloudflare-env";
import { escape, shell, unsubscribeHeaders, LIST_SENDER } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";
import { EXTEND_DAYS } from "./listing-state";
import { listingResults, resultsToken, type ListingResults } from "./results-email";

// "Your listing closes soon" (docs/job-board.md): CLOSING_NOTICE_DAYS before a published listing's closing date, one email
// to the brand with what the listing got and a link to the dashboard's Extend button (listing-actions.ts, extendListing).
// After the closing date the listing is closed everywhere (feed, job page, apply) without anyone acting on it.
// One per closing date: board_jobs.closing_email_for holds the closing_at it was sent for, so an extended listing gets its
// own reminder before its new date. A listing with a running paid feature that closes around its end (renewalCoversClosing)
// is left to the Featured renewal email (renewal-email.ts), which gives the closing date and claims this reminder, and to the
// "featured run ended" email (featured-ended-email.ts), which offers the free extension: one email at each step instead of
// two on the same day (owner decision 2026-12-21). A featured listing that closes well before its feature ends gets this
// reminder as usual. Honours the listing-email opt-out
// (board_results_email_optouts). Measured by utm_campaign=listing-closing and by extensions after the send
// (board_closing_emails, pnpm db:jobs:closing-email-report).

const DAY = 86400_000;
export const CLOSING_NOTICE_DAYS = 2;
/** A listing that went live this recently had its closing date in the live email; it gets no reminder. */
export const MIN_LIVE_DAYS = 2;
/** The renewal email goes out this long before a feature ends (renewal-email.ts RENEW_NOTICE_DAYS; kept here to avoid an import cycle). */
const RENEW_NOTICE_DAYS = 2;
/**
 * Whether the Featured emails speak for this closing date: the listing closes after the renewal reminder goes out and no
 * later than CLOSING_NOTICE_DAYS after the feature ends, so this reminder would land within a day or two of theirs.
 */
export function renewalCoversClosing(closingAt: string | null, featuredUntil: string | null) {
  if (!closingAt || !featuredUntil) return false;
  const close = Date.parse(closingAt), end = Date.parse(featuredUntil);
  return close > end - RENEW_NOTICE_DAYS * DAY && close <= end + CLOSING_NOTICE_DAYS * DAY;
}
const BATCH = 10;
const CAMPAIGN = "listing-closing";
const utm = (url: string, content: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=${CAMPAIGN}&utm_content=${content}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const longDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

export interface ClosingEmailInput {
  jobId: string; title: string; closingAt: string; results: ListingResults; emailApply: boolean;
  origin: string; optOutUrl: string; postalAddress: string;
}

export function closingSubject(title: string, closingAt: string) {
  const short = title.length > 60 ? `${title.slice(0, 57)}…` : title;
  return `“${short}” closes on ${new Date(closingAt).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}`;
}

export function closingEmail(input: ClosingEmailInput) {
  const { results: r, origin } = input;
  const dashboard = `${origin}/dashboard/postings?job=${encodeURIComponent(input.jobId)}`;
  const extendUrl = utm(dashboard, "extend") + "#listing-actions";
  const stat = (value: number, label: string, span = false) => `<td ${span ? 'colspan="2"' : 'width="50%"'} style="padding:14px 8px;border:1px solid #EFE2DB;text-align:center;vertical-align:top">
<div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:24px;font-weight:600;color:#1A1614">${value.toLocaleString("en-US")}</div>
<div style="margin-top:4px;font-size:12px;color:#625850">${label}</div></td>`;
  const got = r.applications ? `${plural(r.applications, "application")} and ${plural(r.views, "view")}` : `${plural(r.views, "view")} and ${plural(r.applyClicks, "apply click")}`;
  const inner = `<tr><td style="padding:36px 36px 28px;font-size:15px;line-height:1.55;color:#292524">
<p style="margin:0 0 28px;font-size:16px;font-weight:600;color:#1A1614"><img src="https://ugc.community/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1A1614">Your listing closes ${escape(longDay(input.closingAt))}</h1>
<p style="margin:0 0 20px"><strong>${escape(input.title)}</strong> has had ${got} so far.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 0 24px">
<tr>${stat(r.impressions, "Seen in the feed")}${stat(r.views, "Brief views")}</tr>
<tr>${input.emailApply ? `${stat(r.applyClicks, "Apply clicks")}${stat(r.applications, "Applications")}` : stat(r.applyClicks, "Clicks to your application page", true)}</tr>
</table>
<p style="margin:0 0 18px">On that day it comes off the job board and stops taking applications. Still hiring? Extend it by ${EXTEND_DAYS} days from your dashboard. If you've found your creators, there's nothing to do: it closes on its own.</p>
<p style="margin:0 0 24px"><a href="${escape(extendUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:6px;text-decoration:none;font-weight:600">Extend my listing</a></p>
<p style="margin:0"><a href="${escape(utm(dashboard, "analytics"))}" style="color:#1A1614">See day-by-day analytics</a></p>
</td></tr>`;
  const footer = `Views and impressions count visitors we measure (people in the EU and UK aren’t tracked without consent), so real numbers are a little higher. Apply clicks count every click to your application page.<br><br>
You get this once before each closing date. <a href="${escape(input.optOutUrl)}" style="color:#625850">Turn listing emails off</a>.<br>${escape(input.postalAddress)}`;
  const html = shell(inner, footer);
  return { subject: closingSubject(input.title, input.closingAt), html, text: emailPlainText(html) };
}

export interface ClosingSend { (message: { to: string; from: { email: string; name: string }; subject: string; html: string; text: string; headers: Record<string, string> }): Promise<unknown> }
type DueRow = { id: string; title: string; submitter_email: string; application_email: string | null; closing_at: string };

/**
 * Sends the reminder for published listings that close within CLOSING_NOTICE_DAYS and haven't had one for this closing
 * date. A row is claimed before sending (overlapping cron runs never send twice) and released if the send fails.
 */
export async function sendDueClosingEmails(db: D1Database, send: ClosingSend, options: { secret: string; postalAddress: string; origin?: string }, now = new Date()) {
  if (!options.secret || !options.postalAddress.trim()) return { sent: 0, failed: 0, status: "not-configured" as const };
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const due = await db.prepare(`SELECT j.id, j.title, j.submitter_email, j.application_email, j.closing_at FROM board_jobs j
    WHERE j.status='published' AND j.closing_at>?1 AND j.closing_at<=?2 AND (j.closing_email_for IS NULL OR j.closing_email_for<>j.closing_at)
      AND j.published_at IS NOT NULL AND j.published_at<=?3
      AND NOT (j.featured_paid_at IS NOT NULL AND j.featured_refunded_at IS NULL AND j.featured_until>?1
        AND j.closing_at>strftime('%Y-%m-%dT%H:%M:%fZ', j.featured_until, '-${RENEW_NOTICE_DAYS} days'))
      AND j.submitter_email IS NOT NULL AND j.submitter_email<>''
      AND NOT EXISTS (SELECT 1 FROM board_results_email_optouts o WHERE o.email=lower(j.submitter_email))
    ORDER BY j.closing_at LIMIT ${BATCH}`)
    .bind(iso, new Date(now.getTime() + CLOSING_NOTICE_DAYS * DAY).toISOString(), new Date(now.getTime() - MIN_LIVE_DAYS * DAY).toISOString()).all<DueRow>();
  if (!due.results.length) return { sent: 0, failed: 0, status: "none-due" as const };
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare(`UPDATE board_jobs SET closing_email_for=closing_at
      WHERE id=? AND closing_at=? AND (closing_email_for IS NULL OR closing_email_for<>closing_at)`).bind(row.id, row.closing_at).run();
    if (!claimed.meta.changes) continue;
    try {
      const token = await resultsToken(options.secret, row.id);
      const content = closingEmail({
        jobId: row.id, title: row.title, closingAt: row.closing_at, results: await listingResults(db, row.id), emailApply: Boolean(row.application_email?.trim()),
        origin, optOutUrl: `${origin}/email/listing-results?token=${encodeURIComponent(token)}`, postalAddress: options.postalAddress,
      });
      await send({ to: row.submitter_email, from: LIST_SENDER, headers: { ...unsubscribeHeaders(`${origin}/api/job-board/results-email?token=${encodeURIComponent(token)}`), "X-Listing-ID": row.id }, ...content });
      sent++;
      await db.prepare("INSERT OR IGNORE INTO board_closing_emails (job_id, closing_at, sent_at) VALUES (?, ?, ?)").bind(row.id, row.closing_at, new Date().toISOString()).run()
        .catch(error => console.error("Closing email: send not recorded", row.id, error instanceof Error ? error.message : error));
    } catch (error) {
      failed++;
      console.error("Closing email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_jobs SET closing_email_for=NULL WHERE id=? AND closing_email_for=?").bind(row.id, row.closing_at).run();
    }
  }
  return { sent, failed, status: "ran" as const };
}
