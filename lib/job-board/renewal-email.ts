import type { D1Database } from "@/cloudflare-env";
import { escape, shell, unsubscribeHeaders, LIST_SENDER } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";
import { liftReport, listingLift, type Lift } from "./featured-lift";
import { FEATURED_DAYS, priceLabel, renewalQuote } from "./featured";
import { listingResults, resultsToken, type ListingResults } from "./results-email";
import { renewalCoversClosing } from "./closing-email";

// Featured renewal reminder: RENEW_NOTICE_DAYS before a listing's paid feature ends, one email to the brand with what
// the listing got and a one-click way to keep it featured for FEATURED_DAYS more (lib/job-board/featured.ts, renewals).
// One per feature window: board_jobs.featured_renewal_email_for holds the featured_until it was sent for, so a renewed
// feature gets its own reminder before its new end. It honours the listing-email opt-out (board_results_email_optouts).
// Measured by renewals paid after the send (board_featured_renewals.paid_at) and utm_campaign=featured-renewal.

const DAY = 86400_000;
export const RENEW_NOTICE_DAYS = 2;
const BATCH = 10;
const CAMPAIGN = "featured-renewal";
const utm = (url: string, content: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=${CAMPAIGN}&utm_content=${content}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const longDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

export interface RenewalEmailInput {
  jobId: string; title: string; featuredUntil: string; results: ListingResults; emailApply: boolean;
  /** The renewal price, and whether it's the price the brand already pays (kept) rather than today's. */
  cents: number; keepsPrice: boolean;
  /** Set when the listing closes around the feature's end (closing-email.ts renewalCoversClosing): this email then gives that date too. */
  closingAt?: string | null;
  /** This listing's featured days vs an average standard listing; null without enough data. */
  ownLift: Lift;
  origin: string; optOutUrl: string; postalAddress: string;
}

export function renewalSubject(title: string, featuredUntil: string) {
  const short = title.length > 60 ? `${title.slice(0, 57)}…` : title;
  return `“${short}” stops being featured on ${new Date(featuredUntil).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}`;
}

/** The closing date, for a listing that closes around the feature's end, so the brand hears about both in one email. */
function closing(input: RenewalEmailInput) {
  if (!input.closingAt) return "";
  const after = Date.parse(input.closingAt) > Date.parse(input.featuredUntil);
  return `<p style="margin:0 0 18px">Your listing also closes ${escape(longDay(input.closingAt))}: it comes off the job board then and stops taking applications.${after
    ? " If you don’t renew, we’ll email you once more when the featured spot ends, with a free way to keep the listing open longer."
    : ""}</p>`;
}

export function renewalEmail(input: RenewalEmailInput) {
  const { results: r, origin } = input;
  const analytics = `${origin}/dashboard/postings?job=${encodeURIComponent(input.jobId)}`;
  const renewUrl = utm(`${analytics}&offer=1`, "renew") + "#listing-actions";
  const stat = (value: number, label: string, span = false) => `<td ${span ? 'colspan="2"' : 'width="50%"'} style="padding:14px 8px;border:1px solid #EFE2DB;text-align:center;vertical-align:top">
<div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:24px;font-weight:600;color:#1A1614">${value.toLocaleString("en-US")}</div>
<div style="margin-top:4px;font-size:12px;color:#625850">${label}</div></td>`;
  const own = input.ownLift ? ` While featured, it had ${input.ownLift.times}× the ${input.ownLift.metric} of an average standard listing, per day.` : "";
  const got = r.applications ? `${plural(r.applications, "application")} and ${plural(r.views, "view")}` : `${plural(r.views, "view")} and ${plural(r.applyClicks, "apply click")}`;
  const price = input.keepsPrice ? `<strong>${priceLabel(input.cents)}</strong>, the same as you paid` : `<strong>${priceLabel(input.cents)}</strong>`;
  const inner = `<tr><td style="padding:36px 36px 28px;font-size:15px;line-height:1.55;color:#292524">
<p style="margin:0 0 28px;font-size:16px;font-weight:600;color:#1A1614"><img src="https://ugc.community/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1A1614">Your featured spot ends ${escape(longDay(input.featuredUntil))}</h1>
<p style="margin:0 0 20px"><strong>${escape(input.title)}</strong> has been pinned at the top of the job feed. So far it has had ${got}.${own}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 0 24px">
<tr>${stat(r.impressions, "Seen in the feed")}${stat(r.views, "Brief views")}</tr>
<tr>${input.emailApply ? `${stat(r.applyClicks, "Apply clicks")}${stat(r.applications, "Applications")}` : stat(r.applyClicks, "Clicks to your application page", true)}</tr>
</table>
${closing(input)}<p style="margin:0 0 18px">${input.closingAt ? "" : "After that it drops back among the other listings. "}To keep it at the top and first in the Monday jobs email for ${FEATURED_DAYS} more days: ${price}. The new days start when these end, and your listing stays open at least that long.</p>
<p style="margin:0 0 24px"><a href="${escape(renewUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:6px;text-decoration:none;font-weight:600">Keep it featured</a></p>
<p style="margin:0"><a href="${escape(utm(analytics, "analytics"))}" style="color:#1A1614">See day-by-day analytics</a></p>
</td></tr>`;
  const footer = `Views and impressions count visitors we measure (people in the EU and UK aren’t tracked without consent), so real numbers are a little higher. Apply clicks count every click to your application page.<br><br>
You get this once before each featured period ends. <a href="${escape(input.optOutUrl)}" style="color:#625850">Turn listing emails off</a>.<br>${escape(input.postalAddress)}`;
  const html = shell(inner, footer);
  return { subject: renewalSubject(input.title, input.featuredUntil), html, text: emailPlainText(html) };
}

export interface RenewalSend { (message: { to: string; from: { email: string; name: string }; subject: string; html: string; text: string; headers: Record<string, string> }): Promise<unknown> }
type DueRow = { id: string; title: string; submitter_email: string; application_email: string | null; featured_until: string; closing_at: string | null; featured_amount_cents: number | null; featured_spots: number | null };

/**
 * Sends the reminder for paid features that end within RENEW_NOTICE_DAYS and haven't had one for this end date. A row is
 * claimed before sending (overlapping cron runs never send twice) and released if the send fails.
 */
export async function sendDueRenewalEmails(db: D1Database, send: RenewalSend, options: { secret: string; postalAddress: string; origin?: string }, now = new Date()) {
  if (!options.secret || !options.postalAddress.trim()) return { sent: 0, failed: 0, status: "not-configured" as const };
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const due = await db.prepare(`SELECT j.id, j.title, j.submitter_email, j.application_email, j.featured_until, j.closing_at, j.featured_amount_cents, j.featured_spots FROM board_jobs j
    WHERE j.status='published' AND (j.closing_at IS NULL OR j.closing_at>?1) AND j.featured_paid_at IS NOT NULL AND j.featured_refunded_at IS NULL
      AND j.featured_until>?1 AND j.featured_until<=?2 AND (j.featured_renewal_email_for IS NULL OR j.featured_renewal_email_for<>j.featured_until)
      AND j.submitter_email IS NOT NULL AND j.submitter_email<>''
      AND NOT EXISTS (SELECT 1 FROM board_results_email_optouts o WHERE o.email=lower(j.submitter_email))
    ORDER BY j.featured_until LIMIT ${BATCH}`)
    .bind(iso, new Date(now.getTime() + RENEW_NOTICE_DAYS * DAY).toISOString()).all<DueRow>();
  if (!due.results.length) return { sent: 0, failed: 0, status: "none-due" as const };
  const report = await liftReport(db, now, true).catch(error => {
    console.error("Renewal email: featured report unavailable", error instanceof Error ? error.message : error);
    return null;
  });
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare(`UPDATE board_jobs SET featured_renewal_email_for=featured_until
      WHERE id=? AND featured_until=? AND (featured_renewal_email_for IS NULL OR featured_renewal_email_for<>featured_until)`).bind(row.id, row.featured_until).run();
    if (!claimed.meta.changes) continue;
    // This email gives the closing date too, so the "closes soon" reminder for that date isn't sent as well.
    const closingAt = renewalCoversClosing(row.closing_at, row.featured_until) ? row.closing_at : null;
    const tookClosing = closingAt ? (await db.prepare(`UPDATE board_jobs SET closing_email_for=closing_at
      WHERE id=? AND closing_at=? AND (closing_email_for IS NULL OR closing_email_for<>closing_at)`).bind(row.id, closingAt).run()).meta.changes > 0 : false;
    try {
      const quote = await renewalQuote(db, row, iso);
      const token = await resultsToken(options.secret, row.id);
      const content = renewalEmail({
        jobId: row.id, title: row.title, featuredUntil: row.featured_until, results: await listingResults(db, row.id), emailApply: Boolean(row.application_email?.trim()),
        cents: quote.cents, keepsPrice: quote.keepsPrice, closingAt, ownLift: report ? listingLift(report, row.id) : null,
        origin, optOutUrl: `${origin}/email/listing-results?token=${encodeURIComponent(token)}`, postalAddress: options.postalAddress,
      });
      await send({ to: row.submitter_email, from: LIST_SENDER, headers: { ...unsubscribeHeaders(`${origin}/api/job-board/results-email?token=${encodeURIComponent(token)}`), "X-Listing-ID": row.id }, ...content });
      sent++;
    } catch (error) {
      failed++;
      console.error("Renewal email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_jobs SET featured_renewal_email_for=NULL WHERE id=? AND featured_renewal_email_for=?").bind(row.id, row.featured_until).run();
      if (tookClosing) await db.prepare("UPDATE board_jobs SET closing_email_for=NULL WHERE id=? AND closing_email_for=?").bind(row.id, closingAt).run();
    }
  }
  return { sent, failed, status: "ran" as const };
}
