import type { D1Database } from "@/cloudflare-env";
import { escape, shell, unsubscribeHeaders, LIST_SENDER } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";

// Post-a-job drafts: the job form as a signed-in brand left it, saved on the server so it opens on any device, and one
// "finish your listing" email when a draft sits untouched for a day. One open draft per account; posting a listing
// closes it (posted_at) and clears its fields, and the row stays for the numbers (draftFunnel).
// Email links carry utm_campaign=post-draft. Whether it works: drafts posted within 7 days of their reminder.

const DAY = 86400_000;
export const REMIND_AFTER_HOURS = 24;
/** A draft untouched for longer than this when the sweep first sees it gets no email. */
export const REMIND_WINDOW_DAYS = 14;
/** Fields of a draft nobody saved for this long are cleared; the row's timestamps stay for the numbers. */
export const KEEP_FIELDS_DAYS = 30;
/** A reminded draft counts as won back when it's posted within this many days of the email. */
export const WON_BACK_DAYS = 7;
const BATCH = 10;
const CAMPAIGN = "post-draft";
const MAX_PAIRS = 200, MAX_VALUE = 12_000, MAX_BYTES = 64_000;
const encoder = new TextEncoder();

export type DraftFields = [string, string][];

/** The form's [name, value] pairs, or null when it isn't shaped like one. Only field names the form could send: letters,
 * then letters or digits (numbered fields like exampleVideo1). */
export function parseDraftFields(input: unknown): DraftFields | null {
  if (!Array.isArray(input) || input.length > MAX_PAIRS) return null;
  const pairs: DraftFields = [];
  for (const pair of input) {
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    const [name, value] = pair;
    if (typeof name !== "string" || typeof value !== "string" || !/^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(name) || value.length > MAX_VALUE) return null;
    pairs.push([name, value]);
  }
  return JSON.stringify(pairs).length > MAX_BYTES ? null : pairs;
}

const valueOf = (fields: DraftFields, name: string) => fields.find(([key]) => key === name)?.[1]?.trim() || "";
/** A draft worth keeping: the brand typed something of their own, not just the form's defaults. */
export const hasContent = (fields: DraftFields) => ["company", "title", "description", "companyWebsite"].some(name => valueOf(fields, name));

/** Saves the account's open draft, starting one if there's none. Returns false when there's nothing worth saving. */
export async function saveDraft(db: D1Database, userId: string, fields: DraftFields, now = new Date().toISOString()) {
  if (!hasContent(fields)) return false;
  const company = valueOf(fields, "company").slice(0, 160) || null, title = valueOf(fields, "title").slice(0, 200) || null;
  const updated = await db.prepare("UPDATE board_post_drafts SET fields=?, company=?, title=?, updated_at=? WHERE user_id=? AND posted_at IS NULL")
    .bind(JSON.stringify(fields), company, title, now, userId).run();
  if (updated.meta.changes) return true;
  // A save still in flight when the listing was submitted must not reopen it as a new draft: skip for a minute after a post.
  const inserted = await db.prepare(`INSERT INTO board_post_drafts (id, user_id, fields, company, title, created_at, updated_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?6 WHERE NOT EXISTS (SELECT 1 FROM board_post_drafts WHERE user_id=?2 AND posted_at>?7)
      ON CONFLICT(user_id) WHERE posted_at IS NULL DO UPDATE SET fields=excluded.fields, company=excluded.company, title=excluded.title, updated_at=excluded.updated_at`)
    .bind(crypto.randomUUID(), userId, JSON.stringify(fields), company, title, now, new Date(Date.parse(now) - 60_000).toISOString()).run();
  return Boolean(inserted.meta.changes);
}

/** The account's open draft, for the job form. */
export async function openDraft(db: D1Database, userId: string) {
  const row = await db.prepare("SELECT fields, updated_at FROM board_post_drafts WHERE user_id=? AND posted_at IS NULL AND fields IS NOT NULL")
    .bind(userId).first<{ fields: string; updated_at: string }>();
  if (!row) return null;
  try { const fields = parseDraftFields(JSON.parse(row.fields)); return fields ? { fields, updatedAt: row.updated_at } : null; }
  catch { return null; }
}

/** Closes the account's open draft when it posts a listing. */
export async function markDraftPosted(db: D1Database, userId: string, jobId: string, now = new Date().toISOString()) {
  await db.prepare("UPDATE board_post_drafts SET posted_at=?, posted_job_id=?, fields=NULL WHERE user_id=? AND posted_at IS NULL").bind(now, jobId, userId).run();
}

// --- Signed opt-out links: the token is the user id and an HMAC of it, so nothing secret is stored. ---
const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function signature(secret: string, userId: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(`post-draft-reminders:${userId}`))).slice(0, 32);
}
export async function reminderToken(secret: string, userId: string) {
  if (!secret) throw new Error("Draft reminder links need a signing secret");
  return `${userId}.${await signature(secret, userId)}`;
}
/** The user id a token is for, or null when we didn't sign it. */
export async function verifyReminderToken(secret: string, token: string | null | undefined) {
  if (!secret || !token || token.length > 200) return null;
  const at = token.lastIndexOf(".");
  const userId = token.slice(0, at), sig = token.slice(at + 1);
  if (at < 1 || !sig || !/^[a-zA-Z0-9_-]{1,64}$/.test(userId)) return null;
  const expected = await signature(secret, userId);
  let diff = expected.length ^ sig.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  return diff === 0 ? userId : null;
}
/** The account a token is for, for the opt-out page. */
export async function reminderAccountFor(db: D1Database, secret: string, token: string | null | undefined) {
  const userId = await verifyReminderToken(secret, token);
  if (!userId) return null;
  const row = await db.prepare(`SELECT u.email, o.created_at AS optedOutAt FROM users u LEFT JOIN board_post_draft_optouts o ON o.user_id=u.id WHERE u.id=?`)
    .bind(userId).first<{ email: string; optedOutAt: string | null }>();
  return row ? { userId, email: row.email, optedOut: Boolean(row.optedOutAt) } : null;
}
export async function optOutOfReminders(db: D1Database, secret: string, token: string | null | undefined, now = new Date().toISOString()) {
  const found = await reminderAccountFor(db, secret, token);
  if (!found) return false;
  await db.prepare("INSERT OR IGNORE INTO board_post_draft_optouts (user_id, created_at) VALUES (?, ?)").bind(found.userId, now).run();
  return true;
}
export async function optBackIntoReminders(db: D1Database, secret: string, token: string | null | undefined) {
  const found = await reminderAccountFor(db, secret, token);
  if (!found) return false;
  await db.prepare("DELETE FROM board_post_draft_optouts WHERE user_id=?").bind(found.userId).run();
  return true;
}

// --- The email ---
const utm = (url: string, content: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=${CAMPAIGN}&utm_content=${content}`;
const greeting = (name: string) => {
  const first = name.trim().split(/\s+/)[0];
  return first && first.length <= 30 && !first.includes("@") ? `Hi ${escape(first)},` : "Hi,";
};

export interface ReminderEmailInput { name: string; company: string | null; title: string | null; origin: string; replyTo: string; optOutUrl: string; postalAddress: string }

/** "Finish your listing": the draft has been untouched for a day. */
export function draftReminderEmail(input: ReminderEmailInput) {
  const url = utm(`${input.origin}/post-job`, "finish");
  const what = input.title ? `“${escape(input.title)}”` : "a job listing";
  const forWho = input.company ? ` for ${escape(input.company)}` : "";
  const inner = `<tr><td style="padding:36px 36px 28px;font-size:15px;line-height:1.55;color:#292524">
<p style="margin:0 0 28px;font-size:16px;font-weight:600;color:#1A1614"><img src="https://ugc.community/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1A1614">Your listing is saved</h1>
<p style="margin:0 0 16px">${greeting(input.name)}</p>
<p style="margin:0 0 16px">You started ${what}${forWho} on ugc.community but didn’t post it. We kept everything you filled in, so you can pick up where you left off on any device.</p>
<p style="margin:0 0 22px">Posting is free. Every listing is reviewed before it reaches the board, and creators apply on your site or by email.</p>
<p style="margin:0 0 24px"><a href="${escape(url)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:6px;text-decoration:none;font-weight:600">Finish my listing</a></p>
<p style="margin:0;color:#625850">Stuck on something, or not sure what to put? Reply to this email and we’ll help.</p>
</td></tr>`;
  const footer = `You got this because you started a job listing at ugc.community. We send this reminder once per draft. <a href="${escape(input.optOutUrl)}" style="color:#625850">Turn these reminders off</a>.<br>${escape(input.postalAddress)}`;
  const html = shell(inner, footer);
  const subject = input.title ? `Finish your listing: ${input.title.slice(0, 80)}` : "Your job listing is almost ready";
  return { subject, html, text: emailPlainText(html) };
}

// --- Who is due ---
type DueDraft = { id: string; user_id: string; email: string; name: string; display_name: string | null; company: string | null; title: string | null };

export async function dueDraftReminders(db: D1Database, now = new Date()) {
  return (await db.prepare(`SELECT d.id, d.user_id, u.email, u.name, u.display_name, d.company, d.title
    FROM board_post_drafts d JOIN users u ON u.id=d.user_id
    WHERE d.reminder_sent_at IS NULL AND d.posted_at IS NULL AND d.fields IS NOT NULL
      AND d.updated_at<=?1 AND d.updated_at>?2
      AND u.status='active' AND u.email_verified=1
      AND NOT EXISTS (SELECT 1 FROM board_post_draft_optouts o WHERE o.user_id=u.id)
      AND NOT EXISTS (SELECT 1 FROM email_subscribers s WHERE lower(s.email)=lower(u.email) AND s.status='unsubscribed')
      AND NOT EXISTS (SELECT 1 FROM board_jobs j WHERE j.submitter_user_id=u.id AND j.edit_of IS NULL AND j.created_at>=d.created_at)
    ORDER BY d.updated_at LIMIT ${BATCH}`)
    .bind(new Date(now.getTime() - REMIND_AFTER_HOURS * 3600_000).toISOString(), new Date(now.getTime() - REMIND_WINDOW_DAYS * DAY).toISOString()).all<DueDraft>()).results;
}

// --- The sweep ---
export interface ReminderSend { (message: { to: string; from: { email: string; name: string }; replyTo: string; subject: string; html: string; text: string; headers: Record<string, string> }): Promise<unknown> }

/**
 * Sends the reminders that are due, up to a batch per run, and clears old drafts' fields. A draft is claimed before
 * sending (overlapping cron runs never send twice) and released if the send fails, so the next run tries again.
 */
export async function sendDueDraftReminders(db: D1Database, send: ReminderSend, options: { secret: string; postalAddress: string; replyTo: string; origin?: string }, now = new Date()) {
  await db.prepare("UPDATE board_post_drafts SET fields=NULL WHERE posted_at IS NULL AND fields IS NOT NULL AND updated_at<?")
    .bind(new Date(now.getTime() - KEEP_FIELDS_DAYS * DAY).toISOString()).run();
  if (!options.secret || !options.postalAddress.trim()) return { sent: 0, failed: 0, status: "not-configured" as const };
  const due = await dueDraftReminders(db, now);
  if (!due.length) return { sent: 0, failed: 0, status: "none-due" as const };
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  let sent = 0, failed = 0;
  for (const row of due) {
    const claimed = await db.prepare("UPDATE board_post_drafts SET reminder_sent_at=? WHERE id=? AND reminder_sent_at IS NULL").bind(iso, row.id).run();
    if (!claimed.meta.changes) continue;
    try {
      const token = await reminderToken(options.secret, row.user_id);
      const content = draftReminderEmail({ name: row.display_name?.trim() || row.name || "", company: row.company, title: row.title, origin, replyTo: options.replyTo,
        optOutUrl: `${origin}/email/listing-reminders?token=${encodeURIComponent(token)}`, postalAddress: options.postalAddress });
      await send({ to: row.email, from: LIST_SENDER, replyTo: options.replyTo,
        headers: { ...unsubscribeHeaders(`${origin}/api/job-board/post-drafts/reminders?token=${encodeURIComponent(token)}`), "X-Post-Draft": row.id }, ...content });
      sent++;
    } catch (error) {
      failed++;
      console.error("Draft reminder failed", row.id, error instanceof Error ? error.message : error);
      await db.prepare("UPDATE board_post_drafts SET reminder_sent_at=NULL WHERE id=?").bind(row.id).run();
    }
  }
  return { sent, failed, status: "ran" as const };
}

// --- The numbers, for the admin email page ---
export interface DraftFunnel {
  started: number; posted: number; postedWithoutReminder: number; reminded: number; wonBack: number; waiting: number;
  open: { userId: string; email: string; company: string | null; title: string | null; createdAt: string; updatedAt: string; remindedAt: string | null }[];
}

export async function draftFunnel(db: D1Database, now = new Date()): Promise<DraftFunnel> {
  const [counts, open] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS started,
        SUM(posted_at IS NOT NULL) AS posted,
        SUM(posted_at IS NOT NULL AND reminder_sent_at IS NULL) AS postedWithoutReminder,
        SUM(reminder_sent_at IS NOT NULL) AS reminded,
        SUM(reminder_sent_at IS NOT NULL AND posted_at IS NOT NULL AND posted_at<=strftime('%Y-%m-%dT%H:%M:%fZ', reminder_sent_at, '+${WON_BACK_DAYS} days')) AS wonBack,
        SUM(reminder_sent_at IS NOT NULL AND posted_at IS NULL AND reminder_sent_at>?) AS waiting
      FROM board_post_drafts`).bind(new Date(now.getTime() - WON_BACK_DAYS * DAY).toISOString())
      .first<Record<"started" | "posted" | "postedWithoutReminder" | "reminded" | "wonBack" | "waiting", number | null>>(),
    db.prepare(`SELECT d.user_id AS userId, u.email, d.company, d.title, d.created_at AS createdAt, d.updated_at AS updatedAt, d.reminder_sent_at AS remindedAt
      FROM board_post_drafts d JOIN users u ON u.id=d.user_id WHERE d.posted_at IS NULL AND d.fields IS NOT NULL ORDER BY d.updated_at DESC LIMIT 25`).all<DraftFunnel["open"][number]>(),
  ]);
  const n = (key: keyof NonNullable<typeof counts>) => Number(counts?.[key] || 0);
  return { started: n("started"), posted: n("posted"), postedWithoutReminder: n("postedWithoutReminder"), reminded: n("reminded"), wonBack: n("wonBack"), waiting: n("waiting"), open: open.results };
}
