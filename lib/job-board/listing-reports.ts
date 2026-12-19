import type { D1Database } from "@/cloudflare-env";
import { buttonStyle, escape, LIST_SENDER, shell, unsubscribeHeaders } from "@/lib/email-list/emails";

/**
 * One email to whoever posted a listing from their account (board_jobs.submitter_user_id), never to imported listings'
 * contacts: REPORT_DAYS after the listing went live, its final stats and a "did you hire anyone?" question. Brands
 * already get early numbers in the day-3 results email (results-email.ts), so this is the only listing report.
 * Sent once per listing, within a short window so a cron outage doesn't send stale ones. Answers and "stop these
 * emails" go through a page with a POST button, because mail scanners open links. See docs/job-board.md, "Listing reports".
 */
export const REPORT_DAYS = 14;
const WINDOW_DAYS = 3;
/** Listings that went live before server click counts (/go) existed aren't reported on: their numbers would be partial. */
export const REPORTS_FROM = "2026-12-07T00:00:00.000Z";
export const OUTCOMES = ["hired", "not_yet", "no"] as const;
export type Outcome = typeof OUTCOMES[number];
export const OUTCOME_LABELS: Record<Outcome, string> = { hired: "Yes, we hired someone", not_yet: "Not yet, still deciding", no: "No, no one suitable" };
const SITE = "https://ugc.community";

const encoder = new TextEncoder();
const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function signature(secret: string, jobId: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(`listing-report:${jobId}`))).slice(0, 32);
}
/** The token in a listing report's links: the listing id and a signature of it. */
export async function reportToken(secret: string, jobId: string) {
  if (!secret) throw new Error("Listing report links need a signing secret");
  return `${jobId}.${await signature(secret, jobId)}`;
}
export async function verifyReportToken(secret: string, token: string | null | undefined) {
  if (!secret || !token || token.length > 200) return null;
  const dot = token.lastIndexOf(".");
  const jobId = token.slice(0, dot), sig = token.slice(dot + 1);
  if (dot < 1 || !/^[a-zA-Z0-9_-]{1,100}$/.test(jobId)) return null;
  const expected = await signature(secret, jobId);
  let diff = expected.length ^ sig.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  return diff === 0 ? jobId : null;
}
export const reportPageUrl = (token: string, answer?: Outcome | "stop") => `${SITE}/listing-report?token=${encodeURIComponent(token)}${answer ? `&answer=${answer}` : ""}`;
export const reportUnsubscribeUrl = (token: string) => `${SITE}/api/job-board/listing-report?token=${encodeURIComponent(token)}`;

export type ListingStats = { sentToSite: number; emailApplications: number; opened: number; emailApply: boolean };
type Due = { id: string; title: string; company: string; published_at: string; application_email: string | null; user_id: string; email: string; name: string };

/** Counts since the listing went live: server clicks through /go and email applications are complete; opens are measured visitors only. */
export async function listingStats(db: D1Database, job: { id: string; published_at: string; application_email: string | null }): Promise<ListingStats> {
  const [clicks, applications, opened] = await Promise.all([
    db.prepare("SELECT COALESCE(SUM(clicks),0) AS n FROM board_apply_clicks WHERE job_id=?").bind(job.id).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM board_applications WHERE job_id=? AND status='sent'").bind(job.id).first<{ n: number }>(),
    db.prepare("SELECT COUNT(DISTINCT session_id) AS n FROM analytics_events WHERE name='job_brief_open' AND json_extract(properties,'$.jobId')=? AND received_at>=?").bind(job.id, job.published_at).first<{ n: number }>(),
  ]);
  return { sentToSite: Number(clicks?.n || 0), emailApplications: Number(applications?.n || 0), opened: Number(opened?.n || 0), emailApply: Boolean(job.application_email) };
}

const n = (value: number) => value.toLocaleString("en-US");
const plural = (value: number, one: string, many: string) => `${n(value)} ${value === 1 ? one : many}`;
const oneLine = (text: string) => text.replace(/[\r\n]+/g, " ").trim();
const firstName = (name: string) => oneLine(name).split(/\s+/)[0] || "there";

function footer(token: string, postalAddress?: string) {
  const stop = reportPageUrl(token, "stop");
  return {
    html: `You get this because you posted this listing on ugc.community. We send this once per listing, two weeks after it went live.<br><a href="${escape(stop)}" style="color:#625850">Stop these emails</a>${postalAddress ? `<br>ugc.community · ${escape(postalAddress)}` : ""}`,
    text: `You get this because you posted this listing on ugc.community. We send this once per listing, two weeks after it went live.\nStop these emails: ${stop}${postalAddress ? `\nugc.community · ${postalAddress}` : ""}`,
  };
}
const brandLine = `<p style="margin:0 0 24px;font-size:16px;font-weight:600;color:#1A1614"><img src="${SITE}/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>`;
const statRow = (value: number, label: string, note = "") => `<tr><td style="padding:12px 0;border-top:1px solid #F4EAE5;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:500;width:96px;vertical-align:top">${n(value)}</td><td style="padding:16px 0 12px 12px;border-top:1px solid #F4EAE5;font-size:15px;line-height:1.5;color:#453D37">${label}${note ? `<br><span style="font-size:13px;color:#625850">${note}</span>` : ""}</td></tr>`;

/** Two weeks after a listing went live: its stats since then, then one question with three one-click answers. */
export function reportEmail(job: Pick<Due, "id" | "title" | "company" | "name">, stats: ListingStats, token: string, postalAddress?: string) {
  const dashboard = `${SITE}/dashboard/postings?job=${encodeURIComponent(job.id)}`;
  const applicants = `${SITE}/dashboard/postings/${encodeURIComponent(job.id)}/applicants`;
  const subject = oneLine(`Your listing's two weeks, and did you hire anyone? (${job.title})`).slice(0, 200);
  const rows = [
    stats.emailApply ? statRow(stats.emailApplications, "applied by email", `Each application is in your inbox, from the creator's address.${stats.emailApplications ? ` <a href="${escape(applicants)}" style="color:#1A1614">See your applicants</a>` : ""}`) : statRow(stats.sentToSite, "clicked through to your application page", "Every visitor, counted on our server."),
    stats.emailApply && stats.sentToSite ? statRow(stats.sentToSite, "clicked through to your site") : "",
    statRow(stats.opened, "opened the full listing", "Visitors who allow analytics only, so the real number is higher."),
  ].join("");
  const tracking = stats.emailApply ? "" : `<p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#453D37">In your own analytics these visits show up with <strong>utm_source=ugc.community</strong> (and <strong>utm_content=${escape(job.id)}</strong> for this listing), with ugc.community as the referrer.</p>`;
  const answer = (outcome: Outcome) => `<a href="${escape(reportPageUrl(token, outcome))}" style="${buttonStyle};margin:0 8px 8px 0">${OUTCOME_LABELS[outcome]}</a>`;
  const f = footer(token, postalAddress);
  const html = shell(`<tr><td style="padding:32px 36px 28px">${brandLine}
<h1 style="margin:0 0 8px;font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-0.03em">Hi ${escape(firstName(job.name))}, here’s how your listing did</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#453D37">${escape(job.title)} at ${escape(job.company)}, in the two weeks since it went live.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${rows}</table>${tracking}
<h2 style="margin:28px 0 8px;font-size:20px;line-height:1.3;font-weight:600;letter-spacing:-0.02em">Did you hire anyone through ugc.community?</h2>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#453D37">One click tells us whether it worked, which helps us send you better creators.</p>
<p style="margin:0">${OUTCOMES.map(answer).join("")}</p>
<p style="margin:20px 0 0;font-size:14px;color:#453D37"><a href="${escape(dashboard)}" style="color:#1A1614">See full stats</a> · Hiring for something else? <a href="${SITE}/post-job" style="color:#1A1614">Post another job</a>, it’s free.</p>
</td></tr>`, f.html);
  const text = [`Hi ${firstName(job.name)}, here’s how ${job.title} at ${job.company} did in the two weeks since it went live.`, "",
    stats.emailApply ? `${n(stats.emailApplications)} applied by email.${stats.emailApplications ? ` See your applicants: ${applicants}` : ""}` : `${n(stats.sentToSite)} clicked through to your application page (every visitor, counted on our server).`,
    stats.emailApply && stats.sentToSite ? `${n(stats.sentToSite)} clicked through to your site.` : "",
    `${n(stats.opened)} opened the full listing (visitors who allow analytics only).`, "",
    stats.emailApply ? "" : `In your analytics these visits show up with utm_source=ugc.community (utm_content=${job.id}).`, "",
    "Did you hire anyone through ugc.community?",
    ...OUTCOMES.map(outcome => `${OUTCOME_LABELS[outcome]}: ${reportPageUrl(token, outcome)}`), "",
    `Full stats: ${dashboard}`, `Post another job: ${SITE}/post-job`, "", f.text].filter((line, i, all) => line || all[i - 1]).join("\n");
  return { subject, html, text };
}

async function dueListings(db: D1Database, now: Date, limit: number) {
  const latest = new Date(now.getTime() - REPORT_DAYS * 86400_000).toISOString();
  const earliest = new Date(now.getTime() - (REPORT_DAYS + WINDOW_DAYS) * 86400_000).toISOString();
  return (await db.prepare(`SELECT j.id, j.title, j.company, j.published_at, j.application_email, u.id AS user_id, u.email, u.name
    FROM board_jobs j JOIN users u ON u.id=j.submitter_user_id LEFT JOIN board_listing_reports r ON r.job_id=j.id
    WHERE j.status IN ('published','closed') AND j.published_at IS NOT NULL AND j.published_at<=? AND j.published_at>? AND j.published_at>=?
      AND r.sent_at IS NULL AND r.outcome IS NULL
      AND NOT EXISTS (SELECT 1 FROM board_report_optouts o WHERE o.user_id=u.id)
    ORDER BY j.published_at LIMIT ?`).bind(latest, earliest, REPORTS_FROM, limit).all<Due>()).results;
}

export type ReportMessage = { to: string; from: typeof LIST_SENDER; subject: string; html: string; text: string; headers: Record<string, string> };

/** Sends the listing reports that are due, a batch per cron run. Each listing is marked sent before the next, whether or not delivery worked, so a bad address isn't retried every 10 minutes; a rate-limit refusal leaves the rest for the next run. */
export async function sendListingReports(db: D1Database, send: (message: ReportMessage) => Promise<unknown>, secret: string, options: { postalAddress?: string; now?: Date; limit?: number } = {}) {
  const now = options.now ?? new Date(), limit = options.limit ?? 20;
  const result = { sent: 0, failed: 0, status: "ok" as "ok" | "throttled" };
  for (const job of await dueListings(db, now, limit)) {
    const token = await reportToken(secret, job.id);
    const message = reportEmail(job, await listingStats(db, job), token, options.postalAddress);
    try {
      await send({ to: job.email, from: LIST_SENDER, headers: unsubscribeHeaders(reportUnsubscribeUrl(token)), ...message });
      result.sent++;
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === "E_RATE_LIMIT_EXCEEDED" || code === "E_DAILY_LIMIT_EXCEEDED") return { ...result, status: "throttled" as const };
      result.failed++;
    }
    await db.prepare("INSERT INTO board_listing_reports (job_id, sent_at) VALUES (?, ?) ON CONFLICT (job_id) DO UPDATE SET sent_at=excluded.sent_at").bind(job.id, now.toISOString()).run();
  }
  return result;
}

/** What a report link's page shows: the listing, its answer if any, and whether its poster stopped these emails. */
export async function reportForToken(db: D1Database, secret: string, token: string | null | undefined) {
  const jobId = await verifyReportToken(secret, token);
  if (!jobId) return null;
  return db.prepare(`SELECT j.id, j.title, j.company, r.outcome, (SELECT 1 FROM board_report_optouts o WHERE o.user_id=j.submitter_user_id) AS stopped
    FROM board_jobs j LEFT JOIN board_listing_reports r ON r.job_id=j.id WHERE j.id=? AND j.submitter_user_id IS NOT NULL`).bind(jobId).first<{ id: string; title: string; company: string; outcome: Outcome | null; stopped: number | null }>();
}

/** Records an answer, or stops listing reports for the account that posted the listing. Returns false for a link we didn't sign. */
export async function answerReport(db: D1Database, secret: string, token: string, action: Outcome | "stop", now = new Date()) {
  const jobId = await verifyReportToken(secret, token);
  if (!jobId) return false;
  const job = await db.prepare("SELECT submitter_user_id AS userId FROM board_jobs WHERE id=?").bind(jobId).first<{ userId: string | null }>();
  if (!job?.userId) return false;
  if (action === "stop") {
    await db.prepare("INSERT INTO board_report_optouts (user_id, created_at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING").bind(job.userId, now.toISOString()).run();
  } else {
    await db.prepare(`INSERT INTO board_listing_reports (job_id, outcome, outcome_at) VALUES (?, ?, ?)
      ON CONFLICT (job_id) DO UPDATE SET outcome=excluded.outcome, outcome_at=excluded.outcome_at`).bind(jobId, action, now.toISOString()).run();
  }
  return true;
}

/** Admin summary: how many listings were asked, and how they answered, in a window (by when the email was sent). */
export async function outcomeSummary(db: D1Database, start: string, end: string) {
  const row = await db.prepare(`SELECT COUNT(*) AS asked, COALESCE(SUM(outcome='hired'),0) AS hired, COALESCE(SUM(outcome='not_yet'),0) AS notYet, COALESCE(SUM(outcome='no'),0) AS no
    FROM board_listing_reports WHERE sent_at>=? AND sent_at<?`).bind(start, end).first<{ asked: number; hired: number; notYet: number; no: number }>();
  return { asked: Number(row?.asked || 0), hired: Number(row?.hired || 0), notYet: Number(row?.notYet || 0), no: Number(row?.no || 0) };
}
