import type { D1Database } from "@/cloudflare-env";
import { escape, shell, unsubscribeHeaders, LIST_SENDER } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";
import { FEATURED_DAYS, FEATURED_FROM_LABEL } from "./featured-terms";
import { featuredPrice } from "./listing-offer";
import { featuredOfferPath } from "./listing-offer-terms";
import { canFeature, type ListingFacts } from "./listing-state";
import { readProfile } from "./profile-read";
import { resultsToken } from "./results-email";

// "Applicants are waiting" (docs/job-board.md, "Applicant inbox"): brings a listing's poster back to the applicant inbox
// when quick-apply applications have waited WAIT_HOURS without them opening it. Brands get every application by email
// already, and until this no poster had opened the inbox (2026-12-18: 17 applications on 4 listings, 0 seen).
// - Due: a published listing whose oldest unseen application
//   (status 'sent', brand_viewed_at NULL, still labelled New, at most STALE_DAYS old) has waited WAIT_HOURS.
// - At most one per listing every EVERY_DAYS, and only when an application came in after the last one, so a poster who
//   ignores it isn't emailed again about the same people. Opening the inbox marks them seen, which stops it.
// - Not within a day of the day-3 results email, which already links the inbox.
// - To the account that posted the listing (the inbox needs its sign-in), never the application address. Honours the
//   listing-email opt-out (board_results_email_optouts). Measured by utm_campaign=new-applicants and by
//   board_applicants_emails: was the inbox opened within 3 days of a send.

const HOUR = 3600_000, DAY = 24 * HOUR;
export const WAIT_HOURS = 24;
export const EVERY_DAYS = 3;
export const STALE_DAYS = 14;
/** Applicants shown in the email; the rest are counted. */
export const SHOWN = 5;
const BATCH = 10;
const CAMPAIGN = "new-applicants";
const utm = (url: string, content: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=${CAMPAIGN}&utm_content=${content}`;
const clip = (text: string, max: number) => { const flat = text.replace(/\s+/g, " ").trim(); return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat; };

export interface WaitingApplicant { name: string; headline: string; location: string; message: string }
export interface ApplicantsEmailInput {
  jobId: string; title: string; unseen: number; applicants: WaitingApplicant[]; signInEmail: string;
  origin: string; optOutUrl: string; postalAddress: string;
  /** The listing can be featured and a place is free: offer it below the applicants. */
  featurable?: boolean;
}

export function applicantsSubject(title: string, unseen: number, first?: string) {
  const short = title.length > 60 ? `${title.slice(0, 57)}…` : title;
  return unseen === 1 && first ? `${first} applied to “${short}”` : `${unseen} creators applied to “${short}”`;
}

const featureBlock = (href: string) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:separate;margin:24px 0 0"><tr><td style="padding:18px 20px;background:#FFF1D1;border-radius:8px;color:#1A1614">
<p style="margin:0 0 4px;font-size:15px;font-weight:600">Want more creators to choose from?</p>
<p style="margin:0 0 12px;font-size:14px;color:#453D37">Pin this listing to the top of the feed for ${FEATURED_DAYS} days, from ${FEATURED_FROM_LABEL}.</p>
<a href="${escape(href)}" style="display:inline-block;padding:10px 16px;border:1px solid #1A1614;border-radius:6px;color:#1A1614;font-size:14px;font-weight:600;text-decoration:none">Feature this listing</a>
</td></tr></table>`;

export function applicantsEmail(input: ApplicantsEmailInput) {
  const inbox = utm(`${input.origin}/dashboard/postings/${encodeURIComponent(input.jobId)}/applicants`, "review");
  const shown = input.applicants.slice(0, SHOWN), more = Math.max(0, input.unseen - shown.length);
  const heading = input.unseen === 1 ? "A creator is waiting to hear from you" : `${input.unseen} creators are waiting to hear from you`;
  const cards = shown.map(a => {
    const meta = [a.headline, a.location].map(part => clip(part, 70)).filter(Boolean).join(" · ");
    return `<tr><td style="padding:14px 16px;border:1px solid #EFE2DB;border-radius:8px">
<div style="font-size:15px;font-weight:600;color:#1A1614">${escape(clip(a.name, 60))}</div>
${meta ? `<div style="margin-top:2px;font-size:13px;color:#625850">${escape(meta)}</div>` : ""}
${a.message.trim() ? `<div style="margin-top:8px;font-size:14px;line-height:1.5;color:#453D37">“${escape(clip(a.message, 160))}”</div>` : ""}
</td></tr><tr><td style="height:8px;line-height:8px;font-size:0">&nbsp;</td></tr>`;
  }).join("");
  const inner = `<tr><td style="padding:36px 36px 28px;font-size:15px;line-height:1.55;color:#292524">
<p style="margin:0 0 28px;font-size:16px;font-weight:600;color:#1A1614"><img src="https://ugc.community/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1A1614">${escape(heading)}</h1>
<p style="margin:0 0 20px">${input.unseen === 1 ? "Someone has" : "They have"} applied to <strong>${escape(input.title)}</strong>. See everyone side by side, shortlist the ones you like and reply from one place.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:separate;margin:0 0 ${more ? "4" : "16"}px">${cards}</table>
${more ? `<p style="margin:0 0 16px;font-size:14px;color:#625850">and ${more} more</p>` : ""}
<p style="margin:0 0 12px"><a href="${escape(inbox)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:6px;text-decoration:none;font-weight:600">Review applicants</a></p>
<p style="margin:0;font-size:13px;color:#625850">Sign in as ${escape(input.signInEmail)} to see them. Each application was also emailed to you when it came in. Creators can see when you open their application, not how you sort it.</p>
${input.featurable ? featureBlock(utm(`${input.origin}${featuredOfferPath(input.jobId)}`, "feature")) : ""}</td></tr>`;
  const footer = `You get this when applicants have waited a day without being seen, at most every ${EVERY_DAYS} days for a listing. <a href="${escape(input.optOutUrl)}" style="color:#625850">Turn listing emails off</a>.<br>${escape(input.postalAddress)}`;
  const html = shell(inner, footer);
  return { subject: applicantsSubject(input.title, input.unseen, shown[0]?.name.trim().split(/\s+/)[0]), html, text: emailPlainText(html) };
}

export interface ApplicantsSend { (message: { to: string; from: { email: string; name: string }; subject: string; html: string; text: string; headers: Record<string, string> }): Promise<unknown> }
type DueRow = { id: string; title: string; submitter_email: string; applicants_email_at: string | null; unseen: number } & ListingFacts;

/** Applications on a listing the poster hasn't seen yet and hasn't labelled, newer than `since`. */
const UNSEEN = "a.status='sent' AND a.brand_viewed_at IS NULL AND a.brand_status='new' AND a.created_at>?";

/**
 * Sends the email for due listings (see the top of this file). A listing is claimed before sending (overlapping cron runs
 * never send twice) and released if the send fails, so the next run tries again.
 */
export async function sendDueApplicantsEmails(db: D1Database, send: ApplicantsSend, options: { secret: string; postalAddress: string; origin?: string }, now = new Date()) {
  if (!options.secret || !options.postalAddress.trim()) return { sent: 0, failed: 0, status: "not-configured" as const };
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const stale = ago(STALE_DAYS * DAY);
  const due = await db.prepare(`SELECT j.id, j.title, j.submitter_email, j.applicants_email_at, COUNT(*) AS unseen,
      j.status, j.closing_at AS closingAt, j.featured_paid_at AS featuredPaidAt, j.featured_until AS featuredUntil, j.featured_refunded_at AS featuredRefundedAt
    FROM board_jobs j JOIN board_applications a ON a.job_id=j.id
    WHERE ${UNSEEN}
      AND j.status='published'
      AND j.submitter_user_id IS NOT NULL AND j.submitter_email IS NOT NULL AND j.submitter_email<>''
      AND (j.applicants_email_at IS NULL OR j.applicants_email_at<=?)
      AND (j.results_email_sent_at IS NULL OR j.results_email_sent_at<=?)
      AND NOT EXISTS (SELECT 1 FROM board_results_email_optouts o WHERE o.email=lower(j.submitter_email))
    GROUP BY j.id
    HAVING MIN(a.created_at)<=? AND MAX(a.created_at)>COALESCE(j.applicants_email_at, '')
    ORDER BY MIN(a.created_at) LIMIT ${BATCH}`)
    .bind(stale, ago(EVERY_DAYS * DAY), ago(DAY), ago(WAIT_HOURS * HOUR)).all<DueRow>();
  if (!due.results.length) return { sent: 0, failed: 0, status: "none-due" as const };
  const placeFree = await featuredPrice(db, iso).then(price => !price.full).catch(() => false);
  let sent = 0, failed = 0;
  for (const row of due.results) {
    const claimed = await db.prepare("UPDATE board_jobs SET applicants_email_at=? WHERE id=? AND applicants_email_at IS ?").bind(iso, row.id, row.applicants_email_at).run();
    if (!claimed.meta.changes) continue;
    try {
      const rows = (await db.prepare(`SELECT a.profile_json, a.message FROM board_applications a WHERE a.job_id=? AND ${UNSEEN} ORDER BY a.created_at DESC LIMIT ${SHOWN}`)
        .bind(row.id, stale).all<{ profile_json: string; message: string }>()).results;
      const applicants = rows.map(a => { const p = readProfile(a.profile_json); return { name: p?.name || "A creator", headline: p?.headline ?? "", location: p?.location ?? "", message: a.message }; });
      const token = await resultsToken(options.secret, row.id);
      const content = applicantsEmail({
        jobId: row.id, title: row.title, unseen: Number(row.unseen), applicants, signInEmail: row.submitter_email,
        origin, optOutUrl: `${origin}/email/listing-results?token=${encodeURIComponent(token)}`, postalAddress: options.postalAddress,
        featurable: placeFree && canFeature(row, iso),
      });
      await send({ to: row.submitter_email, from: LIST_SENDER, headers: { ...unsubscribeHeaders(`${origin}/api/job-board/results-email?token=${encodeURIComponent(token)}`), "X-Listing-ID": row.id }, ...content });
      sent++;
      await db.prepare("INSERT OR IGNORE INTO board_applicants_emails (job_id, sent_at, unseen) VALUES (?, ?, ?)").bind(row.id, iso, Number(row.unseen)).run()
        .catch(error => console.error("Applicants email: send not recorded", row.id, error instanceof Error ? error.message : error));
    } catch (error) {
      failed++;
      console.error("Applicants email failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_jobs SET applicants_email_at=? WHERE id=? AND applicants_email_at=?").bind(row.applicants_email_at, row.id, iso).run();
    }
  }
  return { sent, failed, status: "ran" as const };
}

/** Of the emails sent in [start, end): how many led to the poster opening the inbox within 3 days. */
export async function applicantsEmailReport(db: D1Database, start: string, end: string) {
  const row = await db.prepare(`SELECT COUNT(*) AS sent, COALESCE(SUM(EXISTS (SELECT 1 FROM board_applications a WHERE a.job_id=e.job_id
      AND a.brand_viewed_at>=e.sent_at AND julianday(a.brand_viewed_at)-julianday(e.sent_at)<=3)),0) AS opened
    FROM board_applicants_emails e WHERE e.sent_at>=? AND e.sent_at<?`).bind(start, end).first<{ sent: number; opened: number }>();
  return { sent: Number(row?.sent || 0), opened: Number(row?.opened || 0) };
}
