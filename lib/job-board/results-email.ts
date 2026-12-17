import type { D1Database } from "@/cloudflare-env";
import { escape, shell, unsubscribeHeaders, LIST_SENDER } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";
import { liftFrom, liftReport, listingLift, liftSentence, type Lift } from "./featured-lift";
import { currentFeaturedPrice, FEATURED_DAYS, priceLabel, spotsLeft } from "./featured";
import { boostPriceCents } from "./boost-terms";
import { UPGRADES } from "./upgrade-terms";

// Day-3 results email: three days after a brand's listing goes live, one email with what it got so far (feed
// impressions, views, apply clicks, applications) and, when the listing isn't featured yet, the Boost offer.
// Day 3 is when a brand starts wondering whether posting worked, so it's when the numbers and the offer are most useful.
// One email per listing (board_jobs.results_email_sent_at). Its footer turns them off for the address
// (board_results_email_optouts). Links carry utm_campaign=listing-results, and a Featured or Boost bought after
// results_email_sent_at is what this email is measured by.

const DAY = 86400_000;
export const RESULTS_AFTER_DAYS = 3;
/** A listing published longer ago than this when the sweep first sees it gets no email (stale numbers). */
const RESULTS_WINDOW_DAYS = 7;
const BATCH = 10;
const CAMPAIGN = "listing-results";
const encoder = new TextEncoder();

// --- Signed opt-out links: the token is the job id and an HMAC of it, so nothing secret is stored. ---
const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function signature(secret: string, jobId: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(`listing-results:${jobId}`))).slice(0, 32);
}
export async function resultsToken(secret: string, jobId: string) {
  if (!secret) throw new Error("Results email links need a signing secret");
  return `${jobId}.${await signature(secret, jobId)}`;
}
/** The job id a token is for, or null when we didn't sign it. */
export async function verifyResultsToken(secret: string, token: string | null | undefined) {
  if (!secret || !token || token.length > 200) return null;
  const [jobId, sig] = token.split(".");
  if (!jobId || !sig || !/^[a-zA-Z0-9-]{1,64}$/.test(jobId)) return null;
  const expected = await signature(secret, jobId);
  let diff = expected.length ^ sig.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  return diff === 0 ? jobId : null;
}
/** The address a token's listing was submitted from, for the opt-out page. */
export async function resultsEmailFor(db: D1Database, secret: string, token: string | null | undefined) {
  const jobId = await verifyResultsToken(secret, token);
  if (!jobId) return null;
  const row = await db.prepare(`SELECT j.submitter_email AS email, o.created_at AS optedOutAt FROM board_jobs j
    LEFT JOIN board_results_email_optouts o ON o.email=lower(j.submitter_email) WHERE j.id=?`).bind(jobId).first<{ email: string | null; optedOutAt: string | null }>();
  return row?.email ? { email: row.email, optedOut: Boolean(row.optedOutAt) } : null;
}
export async function optOutOfResults(db: D1Database, secret: string, token: string | null | undefined, now = new Date().toISOString()) {
  const found = await resultsEmailFor(db, secret, token);
  if (!found) return false;
  await db.prepare("INSERT OR IGNORE INTO board_results_email_optouts (email, created_at) VALUES (?, ?)").bind(found.email.toLowerCase(), now).run();
  return true;
}
export async function optBackIntoResults(db: D1Database, secret: string, token: string | null | undefined) {
  const found = await resultsEmailFor(db, secret, token);
  if (!found) return false;
  await db.prepare("DELETE FROM board_results_email_optouts WHERE email=?").bind(found.email.toLowerCase()).run();
  return true;
}

// --- What the listing got ---
export interface ListingResults { impressions: number; views: number; applyClicks: number; applications: number }
/** Everything since publication: feed impressions and brief opens are measured sessions; apply clicks are counted on the server. */
export async function listingResults(db: D1Database, jobId: string): Promise<ListingResults> {
  const [events, clicks, sent] = await Promise.all([
    db.prepare(`SELECT COUNT(DISTINCT CASE WHEN name='job_impression' THEN session_id END) AS impressions,
        COUNT(DISTINCT CASE WHEN name='job_brief_open' THEN session_id END) AS views
      FROM analytics_events WHERE json_extract(properties,'$.jobId')=? AND name IN ('job_impression','job_brief_open')`).bind(jobId).first<{ impressions: number; views: number }>(),
    db.prepare("SELECT COALESCE(SUM(clicks),0) AS n FROM board_apply_clicks WHERE job_id=?").bind(jobId).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM board_applications WHERE job_id=? AND status='sent'").bind(jobId).first<{ n: number }>(),
  ]);
  return { impressions: Number(events?.impressions || 0), views: Number(events?.views || 0), applyClicks: Number(clicks?.n || 0), applications: Number(sent?.n || 0) };
}


// --- The email ---
export interface ResultsEmailInput {
  jobId: string; title: string; company: string; results: ListingResults; origin: string;
  /** Whole days since publication (3 at the earliest; more when the sweep runs late). */
  daysLive: number;
  /** Whether creators can apply by email on ugc.community. Link-only listings get their applications on the brand's site, so no Applications count. */
  emailApply: boolean;
  /** ISO end of a running feature, or null. */
  featuredUntil: string | null;
  /** Prices when the listing can still be featured and a spot is free; null hides the offer. */
  offer: { featuredCents: number; boostCents: number } | null;
  /** Featured vs standard listings, site-wide (shown with the offer); null without enough data. */
  lift: Lift;
  /** This listing's own Featured days vs an average standard listing (shown while it's featured); null without enough data. */
  ownLift?: Lift;
  optOutUrl: string; postalAddress: string;
}
const utm = (url: string, content: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=${CAMPAIGN}&utm_content=${content}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export function resultsSubject(title: string, r: ListingResults, days = RESULTS_AFTER_DAYS) {
  const short = title.length > 60 ? `${title.slice(0, 57)}…` : title;
  if (r.applications) return `“${short}”: ${plural(r.applications, "application")} in its first ${days} days`;
  if (r.views || r.applyClicks) return `“${short}”: ${plural(r.views, "view")} and ${plural(r.applyClicks, "apply click")} so far`;
  return `How “${short}” is doing after ${days} days`;
}

export function resultsEmail(input: ResultsEmailInput) {
  const { results: r, origin } = input, days = Math.max(RESULTS_AFTER_DAYS, Math.floor(input.daysLive));
  const analytics = `${origin}/dashboard/postings?job=${encodeURIComponent(input.jobId)}`;
  const boostUrl = utm(`${analytics}&offer=1`, "boost") + "#listing-actions";
  // The applicant inbox (applicant-inbox.ts), once the listing has quick-apply applications to show.
  const applicants = input.emailApply && r.applications ? `${origin}/dashboard/postings/${encodeURIComponent(input.jobId)}/applicants` : "";
  // Two by two, so the numbers fit a 320px phone (email clients ignore most media queries).
  const stat = (value: number, label: string, span = false) => `<td ${span ? 'colspan="2"' : 'width="50%"'} style="padding:14px 8px;border:1px solid #EFE2DB;text-align:center;vertical-align:top">
<div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:24px;font-weight:600;color:#1A1614">${value.toLocaleString("en-US")}</div>
<div style="margin-top:4px;font-size:12px;color:#625850">${label}</div></td>`;
  const quiet = !r.views && !r.applyClicks && !r.applications;
  const intro = quiet
    ? `<p style="margin:0 0 20px">Your listing <strong>${escape(input.title)}</strong> has been live for ${days} days. It hasn’t had measured views yet. Most creators find jobs at the top of the feed and in the Monday jobs email.</p>`
    : `<p style="margin:0 0 20px">Your listing <strong>${escape(input.title)}</strong> has been live for ${days} days. Here’s what it got so far.</p>`;
  const lift = input.lift ? ` ${liftSentence(input.lift)}` : "";
  const own = input.ownLift ? ` Since it was featured, it has had ${input.ownLift.times}× the ${input.ownLift.metric} of an average standard listing, per day.` : "";
  const offer = input.featuredUntil
    ? `<p style="margin:0 0 20px">It’s featured until <strong>${new Date(input.featuredUntil).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}</strong>.${own}</p>`
    : input.offer ? `<p style="margin:0 0 8px;font-size:17px;font-weight:600">Want more creators to see it?</p>
<p style="margin:0 0 18px"><strong>Boost</strong> puts it at the top of the feed and first in the Monday jobs email for ${FEATURED_DAYS} days, highlights its row and bumps it back to the top every ${UPGRADES.bump.everyDays} days for ${UPGRADES.bump.days} days: <strong>${priceLabel(input.offer.boostCents)}</strong>. Featured alone is ${priceLabel(input.offer.featuredCents)}.${lift}</p>
<p style="margin:0 0 24px"><a href="${escape(boostUrl)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:6px;text-decoration:none;font-weight:600">Boost this listing</a></p>` : "";
  const inner = `<tr><td style="padding:36px 36px 28px;font-size:15px;line-height:1.55;color:#292524">
<p style="margin:0 0 28px;font-size:16px;font-weight:600;color:#1A1614"><img src="https://ugc.community/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1A1614">Your listing’s first ${days} days</h1>
${intro}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 0 24px">
<tr>${stat(r.impressions, "Seen in the feed")}${stat(r.views, "Brief views")}</tr>
<tr>${input.emailApply ? `${stat(r.applyClicks, "Apply clicks")}${stat(r.applications, "Applications")}` : stat(r.applyClicks, "Clicks to your application page", true)}</tr>
</table>
${offer}
<p style="margin:0">${applicants ? `<a href="${escape(utm(applicants, "applicants"))}" style="color:#1A1614">See your applicants</a> · ` : ""}<a href="${escape(utm(analytics, "analytics"))}" style="color:#1A1614">See day-by-day analytics</a></p>
</td></tr>`;
  const footer = `Views and impressions count visitors we measure (people in the EU and UK aren’t tracked without consent), so real numbers are a little higher. Apply clicks count every click to your application page.<br><br>
You get this once for each listing you post on ugc.community. <a href="${escape(input.optOutUrl)}" style="color:#625850">Turn these emails off</a>.<br>${escape(input.postalAddress)}`;
  const html = shell(inner, footer);
  return { subject: resultsSubject(input.title, r, days), html, text: emailPlainText(html) };
}

// --- The sweep ---
export interface ResultsSend { (message: { to: string; from: { email: string; name: string }; subject: string; html: string; text: string; headers: Record<string, string> }): Promise<unknown> }
type DueRow = { id: string; published_at: string; title: string; company: string; submitter_email: string; application_email: string | null; featured_until: string | null; featured_paid_at: string | null; featured_refunded_at: string | null };

/**
 * Sends the results email for brand listings that went live 3–7 days ago and haven't had one. A row is claimed before
 * sending (overlapping cron runs never send twice) and released if the send fails, so the next run tries again.
 */
export async function sendDueResultsEmails(db: D1Database, send: ResultsSend, options: { secret: string; postalAddress: string; origin?: string }, now = new Date()) {
  if (!options.secret || !options.postalAddress.trim()) return { sent: 0, failed: 0, status: "not-configured" as const };
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const due = await db.prepare(`SELECT j.id, j.published_at, j.title, j.company, j.submitter_email, j.application_email, j.featured_until, j.featured_paid_at, j.featured_refunded_at FROM board_jobs j
    WHERE j.status='published' AND j.results_email_sent_at IS NULL AND j.submitter_email IS NOT NULL
      AND j.published_at<=?1 AND j.published_at>?2 AND (j.closing_at IS NULL OR j.closing_at>?3)
      AND NOT EXISTS (SELECT 1 FROM board_results_email_optouts o WHERE o.email=lower(j.submitter_email))
    ORDER BY j.published_at LIMIT ${BATCH}`)
    .bind(new Date(now.getTime() - RESULTS_AFTER_DAYS * DAY).toISOString(), new Date(now.getTime() - RESULTS_WINDOW_DAYS * DAY).toISOString(), iso).all<DueRow>();
  if (!due.results.length) return { sent: 0, failed: 0, status: "none-due" as const };
  // Shared by the batch: today's prices, spots left and the featured-vs-rest comparison.
  const [price, report] = await Promise.all([currentFeaturedPrice(db, iso), liftReport(db, now, true).catch(error => {
    console.error("Results email: featured report unavailable", error instanceof Error ? error.message : error);
    return null;
  })]);
  const lift = report ? liftFrom(report) : null;
  const open = spotsLeft(price.activeFeatured) > 0;
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare("UPDATE board_jobs SET results_email_sent_at=? WHERE id=? AND results_email_sent_at IS NULL").bind(iso, row.id).run();
    if (!claimed.meta.changes) continue;
    try {
      const running = row.featured_until && row.featured_until > iso && !row.featured_refunded_at ? row.featured_until : null;
      const token = await resultsToken(options.secret, row.id);
      const content = resultsEmail({
        jobId: row.id, title: row.title, company: row.company, results: await listingResults(db, row.id), origin, emailApply: Boolean(row.application_email?.trim()),
        daysLive: (now.getTime() - Date.parse(row.published_at)) / DAY,
        featuredUntil: running,
        // Bought once per listing: a listing that paid before (even refunded) gets no offer.
        offer: !row.featured_paid_at && open ? { featuredCents: price.cents, boostCents: boostPriceCents(price.cents) } : null,
        lift, ownLift: report && running ? listingLift(report, row.id) : null, optOutUrl: `${origin}/email/listing-results?token=${encodeURIComponent(token)}`, postalAddress: options.postalAddress,
      });
      await send({ to: row.submitter_email, from: LIST_SENDER, headers: { ...unsubscribeHeaders(`${origin}/api/job-board/results-email?token=${encodeURIComponent(token)}`), "X-Listing-ID": row.id }, ...content });
      sent++;
    } catch (error) {
      failed++;
      console.error("Results email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_jobs SET results_email_sent_at=NULL WHERE id=?").bind(row.id).run();
    }
  }
  return { sent, failed, status: "ran" as const };
}
