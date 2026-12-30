import type { D1Database } from "@/cloudflare-env";
import { emailPlainText, type NativeEmail } from "../email/delivery";
import { emailBrandMark } from "../email/brand";
import { isSuppressed } from "./brand-email";

// "Can this address receive mail?" A listing's contact and application addresses must be proven before it goes live:
// either it is the account's verified sign-in email, or someone read our email there and entered its code or used its
// link. Submitting never waits for it. An approval given earlier is kept and applied on confirmation
// (held-approvals.ts). Addresses already on a live listing aren't asked for again when it is edited.

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
export const CONFIRM_LIMITS = { codeMinutes: 30, attempts: 5, cooldownMs: MINUTE, perAddressDay: 5, perAccountDay: 10, remindAfterMs: 3 * HOUR } as const;
const encoder = new TextEncoder();
const norm = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();
const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);

/** A problem the poster can act on; its message is safe to show. */
export class ListingEmailError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export type EmailSend = (message: NativeEmail) => Promise<unknown>;

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sign(secret: string, text: string) {
  if (!secret) throw new Error("Listing email confirmation needs a signing secret");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text))));
}
function same(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
const codeHash = (secret: string, userId: string, email: string, code: string) => sign(secret, `listing-email-code:${userId}:${email}:${code}`);

/** The link in the email: the account and address, signed. It proves the inbox, so it works without signing in. */
export async function linkToken(secret: string, userId: string, email: string) {
  const payload = base64url(encoder.encode(JSON.stringify([userId, norm(email)])));
  return `${payload}.${await sign(secret, `listing-email-link:${payload}`)}`;
}
export async function readLinkToken(secret: string, token: string | null | undefined): Promise<{ userId: string; email: string } | null> {
  const [payload, sig] = (token ?? "").slice(0, 1000).split(".");
  if (!payload || !sig || !same(await sign(secret, `listing-email-link:${payload}`), sig)) return null;
  const bytes = Uint8Array.from(atob(payload.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  const [userId, email] = JSON.parse(new TextDecoder().decode(bytes)) as [string, string];
  return { userId, email };
}

/**
 * Whether the domain can receive mail at all, from its DNS. Catches typos like gmial.con; it can't tell whether the
 * mailbox exists. A lookup that fails counts as fine: this is a hint, the code is the proof.
 */
export async function domainTakesMail(email: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const domain = norm(email).split("@").pop() ?? "";
  const lookup = async (type: "MX" | "A" | "AAAA") => {
    const response = await fetcher(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error("DNS lookup failed");
    const result = await response.json() as { Status: number; Answer?: { type: number; data: string }[] };
    if (result.Status !== 0 && result.Status !== 3) throw new Error("DNS lookup failed");
    return (result.Answer ?? []).filter(answer => answer.type === { MX: 15, A: 1, AAAA: 28 }[type]);
  };
  try {
    const mx = await lookup("MX");
    // "0 ." is a domain saying it takes no mail. Without any MX, mail goes to the domain's own address.
    if (mx.length) return mx.some(answer => !/^\d+\s+\.?$/.test(answer.data.trim()));
    return (await Promise.all([lookup("A"), lookup("AAAA")])).some(answers => answers.length > 0);
  } catch { return true; }
}

/** True for the account's own verified email and for addresses confirmed before. */
export async function isConfirmed(db: D1Database, userId: string, email: string) {
  return Boolean(await db.prepare(`SELECT 1 FROM users WHERE id=?1 AND email_verified=1 AND lower(email)=?2
    UNION ALL SELECT 1 FROM board_email_confirmations WHERE user_id=?1 AND email=?2 AND confirmed_at IS NOT NULL LIMIT 1`).bind(userId, norm(email)).first());
}

/**
 * The addresses on this listing nobody has confirmed. Empty when its owner has no account here (older listings): there
 * is nobody to ask. For an edit, addresses the live listing already uses are left out.
 */
export async function unconfirmedEmails(db: D1Database, jobId: string): Promise<{ userId: string; emails: string[] }> {
  const job = await db.prepare(`SELECT u.id AS user_id, j.submitter_email, j.application_email, l.submitter_email AS live_contact, l.application_email AS live_application
    FROM board_jobs j JOIN users u ON u.id=j.submitter_user_id LEFT JOIN board_jobs l ON l.id=j.edit_of WHERE j.id=?`).bind(jobId)
    .first<{ user_id: string; submitter_email: string | null; application_email: string | null; live_contact: string | null; live_application: string | null }>();
  if (!job) return { userId: "", emails: [] };
  const live = [norm(job.live_contact), norm(job.live_application)];
  const wanted = [...new Set([norm(job.submitter_email), norm(job.application_email)])].filter(email => email && !live.includes(email));
  const emails: string[] = [];
  for (const email of wanted) if (!await isConfirmed(db, job.user_id, email)) emails.push(email);
  return { userId: job.user_id, emails };
}

/** Unconfirmed addresses across the account's listings that wait for review. */
export async function pendingEmails(db: D1Database, userId: string) {
  const jobs = await db.prepare("SELECT id FROM board_jobs WHERE submitter_user_id=? AND status='pending_review' ORDER BY created_at DESC LIMIT 20").bind(userId).all<{ id: string }>();
  const found = await Promise.all(jobs.results.map(job => unconfirmedEmails(db, job.id)));
  return [...new Set(found.flatMap(item => item.emails))];
}

export function confirmationMessage(input: { code: string; url: string }) {
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#1A1614;line-height:1.6">${emailBrandMark()}
<h1 style="margin:20px 0 8px;font-size:22px;line-height:1.3">Confirm this address</h1>
<p style="margin:0 0 16px;font-size:15px;color:#453D37">Someone added this address to a job they’re posting on ugc.community, so creators’ applications and updates about the listing would come here.</p>
<p style="margin:0 0 4px;font-size:14px;color:#625850">Enter this code on the form:</p>
<p style="margin:0 0 16px;font-family:monospace;font-size:30px;font-weight:600;letter-spacing:6px">${input.code}</p>
<p style="margin:0 0 16px;font-size:14px;color:#625850">The code works for ${CONFIRM_LIMITS.codeMinutes} minutes. After that, or if someone else is filling in the form, use the button:</p>
<p style="margin:0 0 20px"><a href="${escape(input.url)}" style="display:inline-block;padding:13px 22px;background:#1A1614;color:#FFFFFF;border-radius:8px;font-weight:600;text-decoration:none">Confirm this address</a></p>
<p style="margin:0;font-size:13px;color:#625850">Not expecting this? Ignore this email, and the listing won’t go live with this address.</p></div>`;
  return { subject: `${input.code} is your ugc.community confirmation code`, html, text: emailPlainText(html) };
}

/**
 * Emails a fresh code (and the link) to the address. Refuses when it's too soon or the address or account had its
 * share for the day, so the form can't be used to flood somebody's inbox.
 */
export async function sendConfirmation(db: D1Database, send: EmailSend, input: { userId: string; email: string; secret: string; origin?: string }, now = new Date()) {
  const email = norm(input.email), iso = now.toISOString(), dayAgo = new Date(now.getTime() - DAY).toISOString();
  if (await isConfirmed(db, input.userId, email)) return { confirmed: true as const };
  const used = await db.prepare(`SELECT COALESCE(SUM(CASE WHEN email=?1 THEN day_sends END), 0) AS address, COALESCE(SUM(CASE WHEN user_id=?2 THEN day_sends END), 0) AS account
    FROM board_email_confirmations WHERE (email=?1 OR user_id=?2) AND day_started_at>?3`).bind(email, input.userId, dayAgo).first<{ address: number; account: number }>();
  if (Number(used?.address) >= CONFIRM_LIMITS.perAddressDay || Number(used?.account) >= CONFIRM_LIMITS.perAccountDay) throw new ListingEmailError("That’s all the codes we can send today. Use the link in the last email, or use another address.", 429);
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
  // The cooldown is part of the write, so two requests at once send one email.
  const claimed = await db.prepare(`INSERT INTO board_email_confirmations (user_id, email, code_hash, code_expires_at, sent_at, day_started_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
    ON CONFLICT (user_id, email) DO UPDATE SET code_hash=?3, code_expires_at=?4, attempts=0, sent_at=?5,
      day_sends=CASE WHEN day_started_at>?6 THEN day_sends+1 ELSE 1 END, day_started_at=CASE WHEN day_started_at>?6 THEN day_started_at ELSE ?5 END
    WHERE confirmed_at IS NULL AND sent_at<=?7`)
    .bind(input.userId, email, await codeHash(input.secret, input.userId, email, code), new Date(now.getTime() + CONFIRM_LIMITS.codeMinutes * MINUTE).toISOString(), iso, dayAgo,
      new Date(now.getTime() - CONFIRM_LIMITS.cooldownMs).toISOString()).run();
  if (!claimed.meta.changes) throw new ListingEmailError("We just sent a code. Wait a minute before asking for another.", 429);
  const url = `${(input.origin || "https://ugc.community").replace(/\/$/, "")}/email/confirm-listing-email?token=${encodeURIComponent(await linkToken(input.secret, input.userId, email))}`;
  try { await send({ to: email, from: { email: "noreply@ugc.community", name: "ugc.community" }, ...confirmationMessage({ code, url }) }); }
  catch (error) {
    if (isSuppressed(error)) throw new ListingEmailError("This address isn’t accepting mail. Use another one.", 409);
    // Not sent: no cooldown, and the sweep below sends it again.
    await db.prepare("UPDATE board_email_confirmations SET sent_at='' WHERE user_id=? AND email=?").bind(input.userId, email).run();
    throw error;
  }
  return { confirmed: false as const };
}

const markConfirmed = async (db: D1Database, userId: string, email: string, now: Date) => (await db.prepare(`UPDATE board_email_confirmations
  SET confirmed_at=COALESCE(confirmed_at, ?), code_hash=NULL WHERE user_id=? AND email=?`).bind(now.toISOString(), userId, norm(email)).run()).meta.changes > 0;

/** Checks a code typed by the signed-in poster. Every try counts, right or wrong. */
export async function confirmCode(db: D1Database, input: { userId: string; email: string; code: string; secret: string }, now = new Date()) {
  const email = norm(input.email);
  if (await isConfirmed(db, input.userId, email)) return;
  const row = await db.prepare(`UPDATE board_email_confirmations SET attempts=attempts+1 WHERE user_id=? AND email=? AND code_hash IS NOT NULL AND attempts<? AND code_expires_at>? RETURNING code_hash`)
    .bind(input.userId, email, CONFIRM_LIMITS.attempts, now.toISOString()).first<{ code_hash: string }>();
  if (!row) throw new ListingEmailError("That code has expired. Ask for a new one.", 410);
  if (!same(await codeHash(input.secret, input.userId, email, input.code.replace(/\D/g, "")), row.code_hash)) throw new ListingEmailError("That code isn’t right. Check the latest email and try again.");
  await markConfirmed(db, input.userId, email, now);
}
/** Confirms from the emailed link. False when the link isn't one of ours. */
export async function confirmLink(db: D1Database, secret: string, token: string | null | undefined, now = new Date()) {
  const found = await readLinkToken(secret, token).catch(() => null);
  return found && await markConfirmed(db, found.userId, found.email, now) ? found : null;
}

function reminderMessage(input: { email: string; title: string; editUrl: string }) {
  const short = input.title.length > 80 ? `${input.title.slice(0, 77)}…` : input.title;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#1A1614;line-height:1.6">${emailBrandMark()}
<h1 style="margin:20px 0 8px;font-size:22px;line-height:1.3">One step before your listing goes live</h1>
<p style="margin:0 0 16px;font-size:15px;color:#453D37">We emailed ${escape(input.email)} to check that it can receive mail for “${escape(short)}”, and nobody has confirmed it yet.</p>
<p style="margin:0 0 16px;font-size:15px;color:#453D37">Open that email and press the button. If it never arrived, the address may be wrong: change it, or use this one, which is already confirmed.</p>
<p style="margin:0"><a href="${escape(input.editUrl)}" style="display:inline-block;padding:13px 22px;background:#1A1614;color:#FFFFFF;border-radius:8px;font-weight:600;text-decoration:none">Change the address</a></p></div>`;
  return { subject: `Confirm ${input.email} so your listing can go live`, html, text: emailPlainText(html) };
}

/**
 * For listings waiting for review: emails each unconfirmed address that hasn't had a code yet (submitted without asking
 * for one), and after a few hours tells the poster at their account email, once per address. That second email is the
 * one that gets through when the address is dead.
 */
export async function sendDueConfirmations(db: D1Database, send: EmailSend, options: { secret: string; origin?: string; jobId?: string }, now = new Date()) {
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, "");
  const jobs = await db.prepare(`SELECT j.id, j.edit_of, j.title, u.id AS user_id, u.email, u.email_verified FROM board_jobs j JOIN users u ON u.id=j.submitter_user_id
    WHERE j.status='pending_review' AND u.status='active' AND (?1='' OR j.id=?1)
      AND EXISTS (SELECT 1 FROM (SELECT lower(trim(j.submitter_email)) AS e UNION SELECT lower(trim(j.application_email))) a WHERE a.e<>'' AND NOT (a.e=lower(u.email) AND u.email_verified=1)
        AND NOT EXISTS (SELECT 1 FROM board_email_confirmations c WHERE c.user_id=u.id AND c.email=a.e AND (c.confirmed_at IS NOT NULL OR c.owner_reminded_at IS NOT NULL)))
    ORDER BY j.created_at DESC LIMIT 50`).bind(options.jobId ?? "").all<{ id: string; edit_of: string | null; title: string; user_id: string; email: string; email_verified: number }>();
  let sent = 0, reminded = 0, failed = 0;
  for (const job of jobs.results) for (const email of (await unconfirmedEmails(db, job.id)).emails) {
    try {
      const row = await db.prepare("SELECT sent_at FROM board_email_confirmations WHERE user_id=? AND email=?").bind(job.user_id, email).first<{ sent_at: string }>();
      if (!row?.sent_at) { await sendConfirmation(db, send, { userId: job.user_id, email, secret: options.secret, origin }, now); sent++; continue; }
      if (row.sent_at > new Date(now.getTime() - CONFIRM_LIMITS.remindAfterMs).toISOString() || !job.email_verified || /placeholder\.invalid$/i.test(job.email)) continue;
      const claimed = await db.prepare("UPDATE board_email_confirmations SET owner_reminded_at=? WHERE user_id=? AND email=? AND owner_reminded_at IS NULL").bind(now.toISOString(), job.user_id, email).run();
      if (!claimed.meta.changes) continue;
      try {
        await send({ to: job.email, from: { email: "noreply@ugc.community", name: "ugc.community" }, ...reminderMessage({ email, title: job.title, editUrl: `${origin}/post-job?edit=${encodeURIComponent(job.edit_of ?? job.id)}` }) });
        reminded++;
      } catch (error) {
        if (!isSuppressed(error)) await db.prepare("UPDATE board_email_confirmations SET owner_reminded_at=NULL WHERE user_id=? AND email=?").bind(job.user_id, email).run();
        throw error;
      }
    } catch (error) {
      failed++;
      console.error("Listing address confirmation failed", job.id, error instanceof Error ? error.message : error);
    }
  }
  return { sent, reminded, failed };
}
