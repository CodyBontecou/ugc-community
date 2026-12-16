import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { buttonStyle, escape, header, jobRowHtml, jobRowText, LIST_SENDER, shell, unsubscribeHeaders } from "@/lib/email-list/emails";
import { PAY_TYPES } from "./display";
import { describeAlert, FREQUENCIES, SITE, type Frequency } from "./alert-terms";
export { describeAlert, filterQuery, FREQUENCIES, SITE, type Frequency } from "./alert-terms";
import type { BoardJob } from "./model";
import { maxPayValue, minPayValue } from "./pay";
import { filterClauses, PUBLIC_FIELDS } from "./search";
import { TAGS } from "./tags";

// Job alerts: a saved feed search mailed daily or weekly. Anyone can ask for one. Nothing is sent until the address
// is confirmed from the email we send it, unless the person is signed in with that same address. Every email links
// to a page where the alerts for that address can be confirmed, changed or stopped. Links carry the alert id and an
// HMAC of it, so nothing secret is stored and a link can't be guessed or pointed at another alert.

/** Active alerts one address may hold. */
// Confirmed alerts one address may hold. Unconfirmed ones don't count, so a stranger can't fill someone's quota.
export const MAX_ALERTS_PER_EMAIL = 10;
/** New alerts one address may be sent a confirmation for a day, so the form can't be used to flood someone's inbox. */
export const MAX_CONFIRMATIONS_PER_DAY = 3;
/** A repeated request for the same unconfirmed alert resends its confirmation at most this often, this many times. */
const RESEND_AFTER_MS = 3600_000, MAX_RESENDS = 5;
const MAX_JOBS_PER_EMAIL = 10;

export const alertInputSchema = z.object({
  email: z.email("Enter a valid email address").max(254).transform(value => value.trim().toLowerCase()),
  q: z.string().trim().max(100).default(""),
  pay: z.union([z.enum(PAY_TYPES), z.literal("")]).default(""),
  tag: z.union([z.enum(TAGS), z.literal("")]).default(""),
  minPay: z.preprocess(value => minPayValue(value), z.number().nullable()),
  maxPay: z.preprocess(value => maxPayValue(value), z.number().nullable()),
  frequency: z.enum(FREQUENCIES).default("daily"),
});
export type AlertInput = z.infer<typeof alertInputSchema>;

export interface Alert {
  id: string; email: string; user_id: string | null; q: string; pay: string; tag: string; min_pay: number | null; max_pay: number | null;
  frequency: Frequency; created_at: string; confirmed_at: string | null; unsubscribed_at: string | null; last_run_at: string | null; sent_count: number;
  confirm_sent_at: string | null; confirmations_sent: number;
}

const encoder = new TextEncoder();
const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function signature(secret: string, id: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(`job-alert:${id}`))).slice(0, 32);
}
/** The token in an alert's links: its id and a signature of it. */
export async function alertToken(secret: string, id: string) {
  if (!secret) throw new Error("Alert links need a signing secret");
  return `${id}.${await signature(secret, id)}`;
}
/** The alert id a token is for, or null when the token isn't one we signed. */
export async function verifyAlertToken(secret: string, token: string | null | undefined) {
  if (!secret || !token || token.length > 200) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[a-zA-Z0-9-]{1,64}$/.test(id)) return null;
  const expected = await signature(secret, id);
  let diff = expected.length ^ sig.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  return diff === 0 ? id : null;
}
export const manageUrl = (token: string) => `${SITE}/alerts?token=${encodeURIComponent(token)}`;

export type CreateResult =
  | { status: "active"; alert: Alert }
  /** A confirmation email should go out for this alert. */
  | { status: "confirm"; alert: Alert }
  /** Too many confirmation emails today, or too many alerts: nothing is sent. Shown to the visitor the same as "confirm". */
  | { status: "limited" };

/**
 * Saves an alert. Asking again for the same search reuses the existing alert. A signed-in person asking for their own
 * address skips confirmation.
 */
export async function createAlert(db: D1Database, input: AlertInput, viewer: { userId: string; email: string } | null, now = new Date().toISOString()): Promise<CreateResult> {
  const own = Boolean(viewer && viewer.email.trim().toLowerCase() === input.email);
  const existing = await db.prepare(`SELECT * FROM board_alerts WHERE email=? AND q=? AND pay=? AND tag=? AND min_pay IS ? AND max_pay IS ? AND unsubscribed_at IS NULL`)
    .bind(input.email, input.q, input.pay, input.tag, input.minPay, input.maxPay).first<Alert>();
  if (existing) {
    // Confirming a signed-in person's own alert counts toward their quota like confirming by email.
    if (own && !existing.confirmed_at && await confirmedCount(db, input.email) >= MAX_ALERTS_PER_EMAIL) return { status: "limited" };
    if (existing.frequency !== input.frequency || (own && !existing.confirmed_at)) {
      await db.prepare("UPDATE board_alerts SET frequency=?, confirmed_at=COALESCE(confirmed_at, ?), last_run_at=COALESCE(last_run_at, ?), user_id=COALESCE(user_id, ?) WHERE id=?")
        .bind(input.frequency, own ? now : null, own ? now : null, own ? viewer!.userId : null, existing.id).run();
    }
    const alert = (await db.prepare("SELECT * FROM board_alerts WHERE id=?").bind(existing.id).first<Alert>())!;
    if (alert.confirmed_at) return { status: "active", alert };
    const recent = alert.confirm_sent_at && Date.parse(now) - Date.parse(alert.confirm_sent_at) < RESEND_AFTER_MS;
    return recent || alert.confirmations_sent >= MAX_RESENDS ? { status: "limited" } : { status: "confirm", alert };
  }
  if (await confirmedCount(db, input.email) >= MAX_ALERTS_PER_EMAIL) return { status: "limited" };
  if (!own && await confirmationsToday(db, input.email, now) >= MAX_CONFIRMATIONS_PER_DAY) return { status: "limited" };
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO board_alerts (id, email, user_id, q, pay, tag, min_pay, max_pay, frequency, created_at, confirmed_at, last_run_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, input.email, own ? viewer!.userId : null, input.q, input.pay, input.tag, input.minPay, input.maxPay, input.frequency, now, own ? now : null, own ? now : null).run();
  const alert = (await db.prepare("SELECT * FROM board_alerts WHERE id=?").bind(id).first<Alert>())!;
  return { status: own ? "active" : "confirm", alert };
}

/** Call after sending an alert's confirmation email. */
async function confirmedCount(db: D1Database, email: string) {
  return (await db.prepare("SELECT COUNT(*) AS n FROM board_alerts WHERE email=? AND confirmed_at IS NOT NULL AND unsubscribed_at IS NULL").bind(email).first<{ n: number }>())?.n || 0;
}

export async function markConfirmationSent(db: D1Database, id: string, now = new Date().toISOString()) {
  await db.prepare("UPDATE board_alerts SET confirm_sent_at=?, confirmations_sent=confirmations_sent+1 WHERE id=?").bind(now, id).run();
}

async function confirmationsToday(db: D1Database, email: string, now: string) {
  const since = new Date(Date.parse(now) - 86400_000).toISOString();
  return (await db.prepare("SELECT COUNT(*) AS n FROM board_alerts WHERE email=? AND created_at>=? AND user_id IS NULL").bind(email, since).first<{ n: number }>())?.n || 0;
}

/** The alert a token is for and every other alert of the same address, for the manage page. */
export async function alertsForToken(db: D1Database, secret: string, token: string | null | undefined) {
  const id = await verifyAlertToken(secret, token);
  if (!id) return null;
  const alert = await db.prepare("SELECT * FROM board_alerts WHERE id=?").bind(id).first<Alert>();
  if (!alert) return null;
  const all = await db.prepare("SELECT * FROM board_alerts WHERE email=? AND unsubscribed_at IS NULL ORDER BY created_at").bind(alert.email).all<Alert>();
  return { alert, alerts: all.results };
}

export type ManageAction = "confirm" | "unsubscribe" | "unsubscribe_all" | "daily" | "weekly";
/**
 * Applies an action from the manage page. The token proves the person received an email about one alert of this
 * address. Confirming only confirms that alert; the others of the address can be stopped or changed.
 */
export async function manageAlerts(db: D1Database, secret: string, token: string, action: ManageAction, targetId?: string, now = new Date().toISOString()): Promise<false | "done" | "limit"> {
  const found = await alertsForToken(db, secret, token);
  if (!found) return false;
  const email = found.alert.email, target = targetId || found.alert.id;
  if (action === "confirm") {
    if (found.alert.confirmed_at || found.alert.unsubscribed_at) return "done";
    // The quota is checked in the same statement, so two confirms at once can't both slip past it.
    const result = await db.prepare(`UPDATE board_alerts SET confirmed_at=?, last_run_at=COALESCE(last_run_at, ?) WHERE id=? AND confirmed_at IS NULL AND unsubscribed_at IS NULL
        AND (SELECT COUNT(*) FROM board_alerts WHERE email=? AND confirmed_at IS NOT NULL AND unsubscribed_at IS NULL) < ?`)
      .bind(now, now, found.alert.id, email, MAX_ALERTS_PER_EMAIL).run();
    if (!result.meta.changes) return "limit";
  } else if (action === "unsubscribe_all") {
    // Everything we send this address: its alerts and the Monday lists (the link proves it gets our email).
    await db.batch([
      db.prepare("UPDATE board_alerts SET unsubscribed_at=? WHERE email=? AND unsubscribed_at IS NULL").bind(now, email),
      db.prepare("UPDATE email_subscribers SET status='unsubscribed', unsubscribed_at=?, confirm_token_hash=NULL WHERE email=? AND status!='unsubscribed'").bind(now, email),
    ]);
  } else if (action === "unsubscribe") {
    await db.prepare("UPDATE board_alerts SET unsubscribed_at=? WHERE id=? AND email=? AND unsubscribed_at IS NULL").bind(now, target, email).run();
  } else {
    await db.prepare("UPDATE board_alerts SET frequency=? WHERE id=? AND email=? AND unsubscribed_at IS NULL").bind(action, target, email).run();
  }
  return "done";
}

/** Jobs published since the alert last ran that match it, newest first. */
export async function alertMatches(db: D1Database, alert: Pick<Alert, "q" | "pay" | "tag" | "min_pay"> & Partial<Pick<Alert, "max_pay">>, since: string, now: string) {
  const { where, values } = filterClauses({ q: alert.q, pay: alert.pay, tag: alert.tag, minPay: alert.min_pay, maxPay: alert.max_pay }, now);
  const rows = await db.prepare(`SELECT ${PUBLIC_FIELDS} FROM board_jobs WHERE ${where} AND published_at>? ORDER BY published_at DESC, id LIMIT ?`)
    .bind(...values, since, MAX_JOBS_PER_EMAIL + 1).all<BoardJob>();
  return rows.results;
}

const oneLine = (text: string) => text.replace(/[\r\n]+/g, " ").trim();
/** The one-click unsubscribe endpoint for one alert (RFC 8058), for the List-Unsubscribe header. */
export const alertUnsubscribeUrl = (token: string) => `${SITE}/api/job-board/alerts/manage?token=${encodeURIComponent(token)}&action=unsubscribe`;

function alertFooter(alert: Alert, token: string, postalAddress: string) {
  const what = describeAlert(alert), url = manageUrl(token);
  return {
    html: `You get this ${alert.frequency === "daily" ? "daily" : "weekly"} because you asked for UGC job alerts about ${escape(what)}.<br><a href="${escape(url)}" style="color:#625850">Change or unsubscribe</a> · <a href="${SITE}/dashboard/settings#email" style="color:#625850">Email preferences</a><br>ugc.community · ${escape(postalAddress)}`,
    text: `You get this ${alert.frequency} because you asked for UGC job alerts about ${what}.\nChange or unsubscribe: ${url}\nEmail preferences: ${SITE}/dashboard/settings#email\nugc.community · ${postalAddress}`,
  };
}

/** The confirmation email for a new alert. */
export function confirmationEmail(alert: Alert, token: string) {
  const url = manageUrl(token), what = describeAlert(alert);
  const html = shell(`<tr><td style="padding:36px 36px 28px">${header("Job alert")}
<h1 style="margin:28px 0 12px;font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-0.03em">Confirm your job alert</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#453D37">You asked for ${alert.frequency} emails about <strong>${escape(what)}</strong>. We only send one when a new job matches.</p>
<a href="${escape(url)}" style="${buttonStyle}">Confirm My Alert</a>
<p style="margin:24px 0 0;font-size:13px;line-height:1.55;color:#625850">Didn’t ask for this? Ignore it and we won’t email you again.</p>
</td></tr>`, "You got this because someone entered this address at ugc.community.");
  return { subject: "Confirm your UGC job alert", html, text: `Confirm your UGC job alert\n\nYou asked for ${alert.frequency} emails about ${what}. We only send one when a new job matches.\n\nConfirm: ${url}\n\nDidn’t ask for this? Ignore it and we won’t email you again.` };
}

/** New jobs matching an alert, in the Monday email's layout. */
export function digestEmail(alert: Alert, jobs: BoardJob[], token: string, { postalAddress, now = new Date() }: { postalAddress: string; now?: Date }) {
  const shown = jobs.slice(0, MAX_JOBS_PER_EMAIL), more = jobs.length > MAX_JOBS_PER_EMAIL;
  const what = describeAlert(alert);
  const link = (job: BoardJob) => `${SITE}/jobs/${encodeURIComponent(job.id)}?utm_source=email&utm_medium=email&utm_campaign=job-alert`;
  const browse = new URL(`${SITE}/jobs`);
  for (const [key, value] of [["q", alert.q], ["pay", alert.pay], ["tag", alert.tag], ["min", alert.min_pay ? String(alert.min_pay) : ""]] as const) if (value) browse.searchParams.set(key, value);
  browse.hash = "jobs";
  const subject = oneLine(`${shown.length}${more ? "+" : ""} new UGC job${shown.length === 1 && !more ? "" : "s"}: ${shown[0] ? `${shown[0].title} at ${shown[0].company}` : what}`).slice(0, 200);
  const featured = (job: BoardJob) => Boolean(job.featured_until && Date.parse(job.featured_until) > now.getTime());
  const footer = alertFooter(alert, token, postalAddress);
  const date = now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const html = shell(`<tr><td style="padding:32px 36px 8px">
${header(date)}
<h1 style="margin:28px 0 8px;font-size:26px;line-height:1.15;font-weight:600;letter-spacing:-0.035em">New jobs for your alert</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#453D37">${escape(what)}. Every brief was reviewed before it went live.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${shown.map(job => jobRowHtml(job, featured(job), now, link(job))).join("")}</table>
<p style="margin:0;padding:20px 0 28px;border-top:1px solid #F4EAE5"><a href="${escape(browse.href)}" style="${buttonStyle}">${more ? "See All New Matches" : "See These Jobs"}</a></p>
</td></tr>`, footer.html);
  const text = `New jobs for your alert: ${what}\n\n${shown.map(job => jobRowText(job, featured(job), now, link(job))).join("\n\n")}\n\nAll matches: ${browse.href}\n\n${footer.text}`;
  return { subject, html, text };
}

export type AlertMessage = { to: string; subject: string; html: string; text: string; headers: Record<string, string>; from: typeof LIST_SENDER };
export interface AlertMailer { send(message: AlertMessage): Promise<unknown> }

/**
 * Sends the alerts that are due: daily ones a day after they last ran, weekly ones a week after. An alert with no new
 * matches is still marked as run, so it doesn't send a burst later. Run from the cron, a batch at a time.
 * Like the Monday email: nothing goes out without a postal address (CAN-SPAM), every email has a one-click unsubscribe
 * header, a send refused for rate limits leaves the rest for the next run, and any other failure isn't retried.
 */
export async function sendDueAlerts(db: D1Database, mailer: AlertMailer, secret: string, options: { postalAddress?: string; now?: string; limit?: number }) {
  if (!options.postalAddress?.trim()) return { status: "no-postal-address" as const, checked: 0, sent: 0, failed: 0 };
  const now = options.now ?? new Date().toISOString(), at = Date.parse(now), slack = 15 * 60_000;
  const dailyBefore = new Date(at - 86400_000 + slack).toISOString(), weeklyBefore = new Date(at - 7 * 86400_000 + slack).toISOString();
  const due = await db.prepare(`SELECT * FROM board_alerts WHERE confirmed_at IS NOT NULL AND unsubscribed_at IS NULL
      AND ((frequency='daily' AND last_run_at<=?) OR (frequency='weekly' AND last_run_at<=?)) ORDER BY last_run_at LIMIT ?`)
    .bind(dailyBefore, weeklyBefore, options.limit ?? 40).all<Alert>();
  let sent = 0, failed = 0;
  for (const alert of due.results) {
    const jobs = await alertMatches(db, alert, alert.last_run_at || alert.confirmed_at || now, now);
    let delivered = false;
    if (jobs.length) {
      try {
        const token = await alertToken(secret, alert.id);
        await mailer.send({ to: alert.email, from: LIST_SENDER, headers: unsubscribeHeaders(alertUnsubscribeUrl(token)), ...digestEmail(alert, jobs, token, { postalAddress: options.postalAddress, now: new Date(now) }) });
        sent++; delivered = true;
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        // Refused before acceptance: leave it due and stop, the next run picks it up.
        if (code === "E_RATE_LIMIT_EXCEEDED" || code === "E_DAILY_LIMIT_EXCEEDED") return { status: "throttled" as const, checked: due.results.length, sent, failed };
        // Rejected or unknown: mark it run anyway, so a bad address isn't retried every 10 minutes.
        console.error("Job alert email failed", error instanceof Error ? error.message : "unknown");
        failed++;
      }
    }
    await db.prepare("UPDATE board_alerts SET last_run_at=?, sent_count=sent_count+? WHERE id=?").bind(now, delivered ? 1 : 0, alert.id).run();
  }
  return { status: "ok" as const, checked: due.results.length, sent, failed };
}

/** Alerts for a signed-in account's own (verified) address, for Settings › Email preferences. */
export async function accountAlerts(db: D1Database, email: string) {
  const { results } = await db.prepare("SELECT * FROM board_alerts WHERE email=? AND unsubscribed_at IS NULL ORDER BY created_at").bind(email.trim().toLowerCase()).all<Alert>();
  return results.map(alert => ({ id: alert.id, label: describeAlert(alert), frequency: alert.frequency, confirmed: Boolean(alert.confirmed_at) }));
}

/** Stop an account's alert or change how often it sends. Only alerts of the account's own address. */
export async function updateAccountAlert(db: D1Database, email: string, id: string, action: "unsubscribe" | Frequency, now = new Date().toISOString()) {
  const owner = email.trim().toLowerCase();
  const result = action === "unsubscribe"
    ? await db.prepare("UPDATE board_alerts SET unsubscribed_at=? WHERE id=? AND email=? AND unsubscribed_at IS NULL").bind(now, id, owner).run()
    : await db.prepare("UPDATE board_alerts SET frequency=? WHERE id=? AND email=? AND unsubscribed_at IS NULL").bind(action, id, owner).run();
  return result.meta.changes > 0;
}
