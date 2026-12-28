import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { EMAIL_LISTS, type EmailList, type EmailSource } from "./lists";
export { EMAIL_LISTS, EMAIL_SOURCES, type EmailList, type EmailSource } from "./lists";

export type SubscriberStatus = "pending" | "subscribed" | "unsubscribed";
export interface Subscriber {
  id: string; email: string; list: EmailList; status: SubscriberStatus; token: string; confirm_token_hash: string | null;
  confirm_sent_at: string | null; confirm_count: number; confirm_window_at: string | null; user_id: string | null; source: EmailSource;
  created_at: string; confirmed_at: string | null; unsubscribed_at: string | null; unsubscribe_reason: string | null;
  confirm_reminder_sent_at: string | null;
}

/** Confirmation links work for 7 days. */
export const CONFIRM_TTL_MS = 7 * 86_400_000;
/** Someone who hasn't confirmed a day after the confirmation email gets one reminder (confirm-reminder.ts). */
export const CONFIRM_REMIND_AFTER_MS = 86_400_000;
/** At most 3 confirmation emails per address and list in 24 hours, and one a minute, so the form can't flood an inbox. */
export const CONFIRM_LIMIT = 3;
const CONFIRM_WINDOW_MS = 86_400_000, CONFIRM_GAP_MS = 60_000;
export const UNSUBSCRIBE_REASONS = ["too_often", "not_a_fit", "found_work", "other"] as const;
export type UnsubscribeReason = (typeof UNSUBSCRIBE_REASONS)[number];

const emailSchema = z.email().max(254);
/** A trimmed, lower-cased address, or null when it isn't a usable one. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return emailSchema.safeParse(email).success ? email : null;
}

export function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function hashToken(token: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
const validToken = (token: unknown): token is string => typeof token === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(token);

export type SubscribeResult =
  /** A confirmation email should go out with this token. */
  | { kind: "pending"; subscriber: Subscriber; confirmToken: string }
  /** Turned on straight away: a signed-in account with its own verified address. */
  | { kind: "subscribed"; subscriber: Subscriber }
  | { kind: "already"; subscriber: Subscriber }
  /** Too many confirmation emails to this address lately. Nothing is sent. */
  | { kind: "limited"; subscriber: Subscriber };

/**
 * Starts a double opt-in, or turns the list on at once for a verified account using its own address.
 * Re-joining after an unsubscribe goes through confirmation again.
 */
export async function subscribe(db: D1Database, input: { email: string; list: EmailList; source: EmailSource; account?: { id: string; email: string; emailVerified: boolean } | null }, now = new Date()): Promise<SubscribeResult> {
  const at = now.toISOString();
  const email = normalizeEmail(input.email);
  if (!email) throw new Error("Invalid email address");
  input = { ...input, email };
  const verified = Boolean(input.account?.emailVerified && normalizeEmail(input.account.email) === email);
  let row = await findSubscriber(db, email, input.list);
  if (!row) {
    await db.prepare(`INSERT INTO email_subscribers (id, email, list, status, token, user_id, source, created_at) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?)
      ON CONFLICT(email, list) DO NOTHING`).bind(crypto.randomUUID(), input.email, input.list, randomToken(), verified ? input.account!.id : null, input.source, at).run();
    row = (await findSubscriber(db, input.email, input.list))!;
  }
  if (row.status === "subscribed") {
    if (verified && !row.user_id) await db.prepare("UPDATE email_subscribers SET user_id=? WHERE id=?").bind(input.account!.id, row.id).run();
    return { kind: "already", subscriber: row };
  }
  if (verified) {
    await db.prepare(`UPDATE email_subscribers SET status='subscribed', user_id=?, source=?, confirmed_at=?, unsubscribed_at=NULL, unsubscribe_reason=NULL WHERE id=?`)
      .bind(input.account!.id, input.source, at, row.id).run();
    return { kind: "subscribed", subscriber: (await findSubscriber(db, input.email, input.list))! };
  }
  const windowOpen = row.confirm_window_at && now.getTime() - Date.parse(row.confirm_window_at) < CONFIRM_WINDOW_MS;
  const count = windowOpen ? row.confirm_count : 0;
  if (count >= CONFIRM_LIMIT || (row.confirm_sent_at && now.getTime() - Date.parse(row.confirm_sent_at) < CONFIRM_GAP_MS)) return { kind: "limited", subscriber: row };
  const confirmToken = randomToken();
  await db.prepare(`UPDATE email_subscribers SET status='pending', source=?, confirm_token_hash=?, confirm_sent_at=?, confirm_count=?, confirm_window_at=?,
      confirm_remind_at=CASE WHEN confirm_reminder_sent_at IS NULL THEN ? END WHERE id=?`)
    .bind(input.source, await hashToken(confirmToken), at, count + 1, windowOpen ? row.confirm_window_at : at, new Date(now.getTime() + CONFIRM_REMIND_AFTER_MS).toISOString(), row.id).run();
  return { kind: "pending", subscriber: (await findSubscriber(db, input.email, input.list))!, confirmToken };
}

/** Undoes the count for a confirmation email that failed to send. Its link was never delivered, so it is dropped too. */
export async function releaseConfirmation(db: D1Database, id: string) {
  await db.prepare("UPDATE email_subscribers SET confirm_count=MAX(confirm_count-1, 0), confirm_sent_at=NULL, confirm_token_hash=NULL, confirm_remind_at=NULL WHERE id=?").bind(id).run();
}

/** Opens a confirmation link, from the first email or the reminder; each works for 7 days from its own email. Opening it twice is fine; an expired or replaced link returns null. */
export async function confirm(db: D1Database, token: unknown, now = new Date()): Promise<Subscriber | null> {
  if (!validToken(token)) return null;
  const hash = await hashToken(token);
  const row = await db.prepare("SELECT * FROM email_subscribers WHERE confirm_token_hash=?1 OR confirm_reminder_hash=?1").bind(hash).first<Subscriber>();
  const sentAt = row?.confirm_token_hash === hash ? row.confirm_sent_at : row?.confirm_reminder_sent_at;
  if (!row || !sentAt || now.getTime() - Date.parse(sentAt) > CONFIRM_TTL_MS) return null;
  if (row.status === "pending") {
    await db.prepare("UPDATE email_subscribers SET status='subscribed', confirmed_at=?, unsubscribed_at=NULL, unsubscribe_reason=NULL WHERE id=? AND status='pending'").bind(now.toISOString(), row.id).run();
    return { ...row, status: "subscribed", confirmed_at: now.toISOString() };
  }
  return row.status === "subscribed" ? row : null;
}

export async function subscriberByToken(db: D1Database, token: unknown): Promise<Subscriber | null> {
  if (!validToken(token)) return null;
  return db.prepare("SELECT * FROM email_subscribers WHERE token=?").bind(token).first<Subscriber>();
}

/** One-click unsubscribe from an email link or header. Idempotent. */
export async function unsubscribe(db: D1Database, token: unknown, now = new Date()): Promise<Subscriber | null> {
  const row = await subscriberByToken(db, token);
  if (!row) return null;
  if (row.status !== "unsubscribed") await db.prepare("UPDATE email_subscribers SET status='unsubscribed', unsubscribed_at=? WHERE id=?").bind(now.toISOString(), row.id).run();
  return { ...row, status: "unsubscribed" };
}

export async function recordUnsubscribeReason(db: D1Database, token: unknown, reason: unknown) {
  if (!UNSUBSCRIBE_REASONS.includes(reason as UnsubscribeReason)) return false;
  const row = await subscriberByToken(db, token);
  if (!row || row.status !== "unsubscribed") return false;
  await db.prepare("UPDATE email_subscribers SET unsubscribe_reason=? WHERE id=?").bind(reason, row.id).run();
  return true;
}

/**
 * "Resubscribe" on the unsubscribe page. The token came from an email we sent, which proves the inbox, so an address
 * that had confirmed before goes straight back on. One that never confirmed must still confirm.
 */
export async function resubscribe(db: D1Database, token: unknown, now = new Date()): Promise<Subscriber | null> {
  const row = await subscriberByToken(db, token);
  if (!row || !row.confirmed_at) return null;
  await db.prepare("UPDATE email_subscribers SET status='subscribed', unsubscribed_at=NULL, unsubscribe_reason=NULL, confirmed_at=COALESCE(confirmed_at, ?) WHERE id=?").bind(now.toISOString(), row.id).run();
  return { ...row, status: "subscribed" };
}

export async function findSubscriber(db: D1Database, email: string, list: EmailList) {
  return db.prepare("SELECT * FROM email_subscribers WHERE email=? AND list=?").bind(email, list).first<Subscriber>();
}

/** The account's lists, by its own address (sign-ups made before signing in count too). */
export async function accountLists(db: D1Database, email: string): Promise<Record<EmailList, SubscriberStatus | null>> {
  const address = normalizeEmail(email);
  const rows = address ? (await db.prepare("SELECT list, status FROM email_subscribers WHERE email=?").bind(address).all<{ list: EmailList; status: SubscriberStatus }>()).results : [];
  return Object.fromEntries(EMAIL_LISTS.map(list => [list, rows.find(row => row.list === list)?.status ?? null])) as Record<EmailList, SubscriberStatus | null>;
}

/** The toggles in Settings › Email preferences. Turning one off is an unsubscribe; on needs a verified address. */
export async function setAccountList(db: D1Database, account: { id: string; email: string; emailVerified: boolean }, list: EmailList, on: boolean, source: EmailSource, now = new Date()): Promise<SubscribeResult | { kind: "off" }> {
  const email = normalizeEmail(account.email);
  if (!email) throw new Error("This account has no usable email address");
  if (on) return subscribe(db, { email, list, source, account }, now);
  const row = await findSubscriber(db, email, list);
  if (row && row.status !== "unsubscribed") await db.prepare("UPDATE email_subscribers SET status='unsubscribed', unsubscribed_at=? WHERE id=?").bind(now.toISOString(), row.id).run();
  return { kind: "off" };
}
