import type { D1Database } from "@/cloudflare-env";
import { escape, shell, unsubscribeHeaders, LIST_SENDER } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";
import { liftReport, listingLift, type Lift } from "./featured-lift";
import { FEATURED_DAYS, RENEW_KEEP_PRICE_DAYS, priceLabel, renewalQuote } from "./featured";
import { resultsToken } from "./results-email";
import { CLOSING_NOTICE_DAYS } from "./closing-email";
import { EXTEND_DAYS } from "./listing-state";

// "Your featured run ended": once a paid feature is over (and wasn't renewed), one email to the brand with what the
// listing got while it was featured, and a way to feature it again. One per feature window:
// board_jobs.featured_ended_email_for holds the featured_until it was sent for. It honours the listing-email opt-out.
// Only features that ended in the last SEND_WITHIN_DAYS are picked up, so a late deploy or outage never mails old ones.
// Measured by renewals paid after featured_until (board_featured_renewals.paid_at) and utm_campaign=featured-ended.

const DAY = 86400_000;
export const SEND_WITHIN_DAYS = 3;
const BATCH = 10;
const CAMPAIGN = "featured-ended";
const utm = (url: string, content: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=${CAMPAIGN}&utm_content=${content}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const longDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

export interface FeaturedRun {
  /** Distinct measured sessions that saw the listing in the feed / opened its brief / clicked apply. */
  impressions: number; opens: number; applySessions: number;
  /** Clicks to the brand's application page counted on the server (/go), and applications sent on ugc.community. */
  outboundClicks: number; applications: number;
}

/** What the listing got between `from` and `to` (its featured window). */
export async function featuredRunResults(db: D1Database, jobId: string, from: string, to: string): Promise<FeaturedRun> {
  const [events, clicks, sent] = await Promise.all([
    db.prepare(`SELECT COUNT(DISTINCT CASE WHEN name='job_impression' THEN session_id END) AS impressions,
        COUNT(DISTINCT CASE WHEN name='job_brief_open' THEN session_id END) AS opens,
        COUNT(DISTINCT CASE WHEN name='apply_click' THEN session_id END) AS apply_sessions
      FROM analytics_events WHERE json_extract(properties,'$.jobId')=?1 AND name IN ('job_impression','job_brief_open','apply_click')
        AND occurred_at>=?2 AND occurred_at<?3`).bind(jobId, from, to).first<{ impressions: number; opens: number; apply_sessions: number }>(),
    db.prepare("SELECT COALESCE(SUM(clicks),0) AS n FROM board_apply_clicks WHERE job_id=? AND day>=? AND day<=?").bind(jobId, from.slice(0, 10), to.slice(0, 10)).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM board_applications WHERE job_id=? AND status='sent' AND created_at>=? AND created_at<?").bind(jobId, from, to).first<{ n: number }>(),
  ]);
  return {
    impressions: Number(events?.impressions || 0), opens: Number(events?.opens || 0), applySessions: Number(events?.apply_sessions || 0),
    outboundClicks: Number(clicks?.n || 0), applications: Number(sent?.n || 0),
  };
}

export interface FeaturedEndedInput {
  jobId: string; title: string; featuredFrom: string; featuredUntil: string; results: FeaturedRun; emailApply: boolean;
  /** Renewal offer: price, whether it's the price they paid (kept), and the last day that price holds. Null: no offer (listing closed or no spot free). */
  offer: { cents: number; keepsPrice: boolean; keepUntil: string } | null;
  /** Where the listing stands: open as usual, closing within CLOSING_NOTICE_DAYS (this email then stands in for the
   * "closes soon" reminder and offers the free extension), or already closed. */
  listing: { state: "open" } | { state: "closing"; closingAt: string } | { state: "closed" };
  ownLift: Lift;
  origin: string; optOutUrl: string; postalAddress: string;
}

export function featuredEndedSubject(title: string, r: FeaturedRun) {
  const short = title.length > 50 ? `${title.slice(0, 47)}…` : title;
  if (r.applications) return `“${short}” while featured: ${plural(r.applications, "application")}, ${plural(r.opens, "view")}`;
  if (r.opens || r.applySessions) return `“${short}” while featured: ${plural(r.opens, "view")}, ${plural(r.applySessions, "apply click")}`;
  return `Your featured run for “${short}” has ended`;
}

export function featuredEndedEmail(input: FeaturedEndedInput) {
  const { results: r, origin } = input;
  const days = Math.max(1, Math.round((Date.parse(input.featuredUntil) - Date.parse(input.featuredFrom)) / DAY));
  const analytics = `${origin}/dashboard/postings?job=${encodeURIComponent(input.jobId)}`;
  const renewUrl = utm(`${analytics}&offer=1`, "renew") + "#listing-actions";
  // Two by two, so the numbers fit a 320px phone (email clients ignore most media queries).
  const stat = (value: string | number, label: string, span = false) => `<td ${span ? 'colspan="2"' : 'width="50%"'} style="padding:14px 8px;border:1px solid #EFE2DB;text-align:center;vertical-align:top">
<div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:24px;font-weight:600;color:#1A1614">${typeof value === "number" ? value.toLocaleString("en-US") : value}</div>
<div style="margin-top:4px;font-size:12px;color:#625850">${label}</div></td>`;
  const openRate = r.impressions ? `${Math.round((r.opens / r.impressions) * 100)}%` : "–";
  const lastRow = input.emailApply
    ? stat(r.applications, "Applications sent", true)
    : stat(r.outboundClicks, "Clicks to your application page", true);
  const own = input.ownLift ? `<p style="margin:0 0 20px">Per day, that’s <strong>${input.ownLift.times}× the ${input.ownLift.metric}</strong> of an average standard listing.</p>` : "";
  const extendUrl = utm(analytics, "extend") + "#listing-actions";
  const where = input.listing.state === "closed" ? "The listing has closed, so it no longer shows on the job board or takes applications."
    : input.listing.state === "closing" ? `It’s now back among the other listings until it closes ${escape(longDay(input.listing.closingAt))}, when it comes off the job board and stops taking applications.`
    : "It’s now back among the other listings.";
  const renew = input.offer ? `To put it at the top of the feed and first in the Monday jobs email for another ${FEATURED_DAYS} days: <strong>${priceLabel(input.offer.cents)}</strong>${input.offer.keepsPrice ? `, the same as you paid, if you renew by ${escape(shortDay(input.offer.keepUntil))}` : ""}${input.listing.state === "closing" ? ". That keeps it open at least as long" : ""}.` : "";
  const button = (href: string, text: string, primary: boolean) => `<a href="${escape(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 20px;${primary ? "background:#1A1614;color:#FFFFFF" : "background:#FFFFFF;color:#1A1614;border:1px solid #D6CCC4"};border-radius:6px;text-decoration:none;font-weight:600">${text}</a>`;
  const offer = input.listing.state === "closing"
    ? `<p style="margin:0 0 18px">${where} Still hiring? Extend it by ${EXTEND_DAYS} days for free from your dashboard.${renew ? ` ${renew}` : ""}</p>
<p style="margin:0 0 16px">${button(extendUrl, "Extend my listing", true)}${input.offer ? `
${button(renewUrl, "Feature it again", false)}` : ""}</p>`
    : input.offer
      ? `<p style="margin:0 0 18px">${where} ${renew}</p>
<p style="margin:0 0 24px"><a href="${escape(renewUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:6px;text-decoration:none;font-weight:600">Feature it again</a></p>`
      : `<p style="margin:0 0 24px">${where}</p>`;
  const inner = `<tr><td style="padding:36px 36px 28px;font-size:15px;line-height:1.55;color:#292524">
<p style="margin:0 0 28px;font-size:16px;font-weight:600;color:#1A1614"><img src="https://ugc.community/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1A1614">Your featured run has ended</h1>
<p style="margin:0 0 20px"><strong>${escape(input.title)}</strong> was featured for ${plural(days, "day")}, ${escape(shortDay(input.featuredFrom))} to ${escape(shortDay(input.featuredUntil))}. Here’s what it got in that time.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 0 24px">
<tr>${stat(r.impressions, "Saw it in the feed")}${stat(r.opens, "Opened the listing")}</tr>
<tr>${stat(openRate, "Open rate")}${stat(r.applySessions, "Clicked apply")}</tr>
<tr>${lastRow}</tr>
</table>
${own}${offer}
<p style="margin:0"><a href="${escape(utm(analytics, "analytics"))}" style="color:#1A1614">See day-by-day analytics</a></p>
</td></tr>`;
  const footer = `“Saw it”, “Opened” and “Clicked apply” count people we measure (visitors in the EU and UK aren’t tracked without consent), so real numbers are a little higher.${input.emailApply ? "" : " Clicks to your application page are counted on our server and can include link previews and bots."}<br><br>
You get this once after each featured period ends. <a href="${escape(input.optOutUrl)}" style="color:#625850">Turn listing emails off</a>.<br>${escape(input.postalAddress)}`;
  const html = shell(inner, footer);
  return { subject: featuredEndedSubject(input.title, r), html, text: emailPlainText(html) };
}

export interface FeaturedEndedSend { (message: { to: string; from: { email: string; name: string }; subject: string; html: string; text: string; headers: Record<string, string> }): Promise<unknown> }
type DueRow = {
  id: string; title: string; status: string; closing_at: string | null; submitter_email: string; application_email: string | null; published_at: string | null;
  featured_paid_at: string; featured_until: string; featured_amount_cents: number | null; featured_spots: number | null;
};

/**
 * Sends the summary for paid features that ended in the last SEND_WITHIN_DAYS and haven't had one for this end date.
 * A renewed feature has a later featured_until, so it isn't due until its new end. A row is claimed before sending
 * (overlapping cron runs never send twice) and released if the send fails.
 */
export async function sendDueFeaturedEndedEmails(db: D1Database, send: FeaturedEndedSend, options: { secret: string; postalAddress: string; origin?: string }, now = new Date()) {
  if (!options.secret || !options.postalAddress.trim()) return { sent: 0, failed: 0, status: "not-configured" as const };
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const due = await db.prepare(`SELECT j.id, j.title, j.status, j.closing_at, j.submitter_email, j.application_email, j.published_at, j.featured_paid_at,
      j.featured_until, j.featured_amount_cents, j.featured_spots FROM board_jobs j
    WHERE j.featured_paid_at IS NOT NULL AND j.featured_refunded_at IS NULL
      AND j.featured_until<=?1 AND j.featured_until>?2 AND (j.featured_ended_email_for IS NULL OR j.featured_ended_email_for<>j.featured_until)
      AND j.submitter_email IS NOT NULL AND j.submitter_email<>''
      AND NOT EXISTS (SELECT 1 FROM board_results_email_optouts o WHERE o.email=lower(j.submitter_email))
    ORDER BY j.featured_until LIMIT ${BATCH}`)
    .bind(iso, new Date(now.getTime() - SEND_WITHIN_DAYS * DAY).toISOString()).all<DueRow>();
  if (!due.results.length) return { sent: 0, failed: 0, status: "none-due" as const };
  const report = await liftReport(db, now, true).catch(error => {
    console.error("Featured ended email: featured report unavailable", error instanceof Error ? error.message : error);
    return null;
  });
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare(`UPDATE board_jobs SET featured_ended_email_for=featured_until
      WHERE id=? AND featured_until=? AND (featured_ended_email_for IS NULL OR featured_ended_email_for<>featured_until)`).bind(row.id, row.featured_until).run();
    if (!claimed.meta.changes) continue;
    const open = row.status === "published" && (!row.closing_at || row.closing_at > iso);
    // Closing within CLOSING_NOTICE_DAYS: this email gives the date and the free extension, so the "closes soon" reminder
    // for that date isn't sent minutes later (closing-email.ts). The cron runs this before the closing reminders.
    const closingAt = open && row.closing_at && Date.parse(row.closing_at) <= now.getTime() + CLOSING_NOTICE_DAYS * DAY ? row.closing_at : null;
    const tookClosing = closingAt ? (await db.prepare(`UPDATE board_jobs SET closing_email_for=closing_at
      WHERE id=? AND closing_at=? AND (closing_email_for IS NULL OR closing_email_for<>closing_at)`).bind(row.id, closingAt).run()).meta.changes > 0 : false;
    try {
      // The feature starts when the paid listing went live, or at payment if it was already live.
      const from = [row.published_at, row.featured_paid_at].filter(Boolean).sort().pop()!;
      const quote = open ? await renewalQuote(db, row, iso) : null;
      const token = await resultsToken(options.secret, row.id);
      const content = featuredEndedEmail({
        jobId: row.id, title: row.title, featuredFrom: from, featuredUntil: row.featured_until,
        results: await featuredRunResults(db, row.id, from, row.featured_until), emailApply: Boolean(row.application_email?.trim()),
        offer: quote?.spotFree ? { cents: quote.cents, keepsPrice: quote.keepsPrice, keepUntil: new Date(Date.parse(row.featured_until) + RENEW_KEEP_PRICE_DAYS * DAY).toISOString() } : null,
        listing: closingAt ? { state: "closing", closingAt } : open ? { state: "open" } : { state: "closed" },
        ownLift: report ? listingLift(report, row.id) : null,
        origin, optOutUrl: `${origin}/email/listing-results?token=${encodeURIComponent(token)}`, postalAddress: options.postalAddress,
      });
      await send({ to: row.submitter_email, from: LIST_SENDER, headers: { ...unsubscribeHeaders(`${origin}/api/job-board/results-email?token=${encodeURIComponent(token)}`), "X-Listing-ID": row.id }, ...content });
      sent++;
    } catch (error) {
      failed++;
      console.error("Featured ended email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_jobs SET featured_ended_email_for=NULL WHERE id=? AND featured_ended_email_for=?").bind(row.id, row.featured_until).run();
      if (tookClosing) await db.prepare("UPDATE board_jobs SET closing_email_for=NULL WHERE id=? AND closing_email_for=?").bind(row.id, closingAt).run();
    }
  }
  return { sent, failed, status: "ran" as const };
}
