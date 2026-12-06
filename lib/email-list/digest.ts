import type { D1Database } from "@/cloudflare-env";
import { VISIBLE, visibleBindings } from "@/lib/job-board/search";
import { digestEmail, LIST_SENDER, unsubscribeHeaders, type DigestJob } from "./emails";

/** Fewer new jobs than this, and the week is skipped: an empty email teaches people to ignore us. */
export const MIN_DIGEST_JOBS = 3;
export const MAX_DIGEST_JOBS = 12;
/** Sends per cron run (every 10 minutes), well under the Worker's subrequest limit. */
export const DIGEST_BATCH = 50;
/** Monday 14:00 UTC (9 AM Eastern in winter). Sending stops 24 hours later: a late Monday email is worse than none. */
const SEND_HOUR_UTC = 14, WINDOW_MS = 24 * 3_600_000;

/** The edition being sent now, or null outside the Monday window. `start` is when sending opens. */
export function currentEdition(now = new Date()) {
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (now.getUTCDay() + 6) % 7));
  const start = new Date(monday.getTime() + SEND_HOUR_UTC * 3_600_000);
  if (now < start || now.getTime() - start.getTime() >= WINDOW_MS) return null;
  return { edition: monday.toISOString().slice(0, 10), start };
}

/** Jobs published in the 7 days before the edition opened that are still open now; featured first. */
export async function digestJobs(db: D1Database, start: Date, now = new Date()) {
  const since = new Date(start.getTime() - 7 * 86_400_000).toISOString(), at = now.toISOString();
  const { results } = await db.prepare(`SELECT id, title, company, deliverables, compensation_type, compensation_text, cash_amount, closing_at, featured_until
    FROM board_jobs WHERE ${VISIBLE} AND published_at>=? AND published_at<?
    ORDER BY CASE WHEN featured_until>? THEN 0 ELSE 1 END, published_at DESC, id LIMIT ?`)
    .bind(...visibleBindings(at), since, start.toISOString(), at, MAX_DIGEST_JOBS).all<DigestJob & { cash_amount: number | null }>();
  return results;
}

export type DigestSend = (message: { to: string; subject: string; html: string; text: string; headers: Record<string, string>; from: typeof LIST_SENDER }) => Promise<string>;
export interface DigestError extends Error { code?: string }

/**
 * Sends this week's Monday jobs email to the next batch of confirmed subscribers. Called from the 10-minute cron,
 * so a big list finishes over several runs. Each address gets an edition at most once: the send row is claimed
 * before the email goes out, and only a send refused before acceptance is released for the next run.
 */
export async function sendDigestBatch(db: D1Database, send: DigestSend, options: { postalAddress?: string; origin?: string; now?: Date }) {
  const now = options.now ?? new Date();
  const edition = currentEdition(now);
  if (!edition) return { status: "outside-window" as const };
  // CAN-SPAM requires a postal address on bulk mail; without one configured, nothing goes out.
  if (!options.postalAddress?.trim()) return { status: "no-postal-address" as const };
  const jobs = await digestJobs(db, edition.start, now);
  if (jobs.length < MIN_DIGEST_JOBS) return { status: "skipped" as const, jobs: jobs.length };
  const origin = options.origin ?? "https://ugc.community";
  const { results: recipients } = await db.prepare(`SELECT s.id, s.email, s.token, s.confirmed_at FROM email_subscribers s
    WHERE s.list='jobs' AND s.status='subscribed' AND s.confirmed_at<?
      AND NOT EXISTS (SELECT 1 FROM email_sends e WHERE e.subscriber_id=s.id AND e.edition=?)
    ORDER BY s.confirmed_at, s.id LIMIT ?`).bind(edition.start.toISOString(), edition.edition, DIGEST_BATCH).all<{ id: string; email: string; token: string; confirmed_at: string }>();
  let sent = 0, failed = 0;
  for (const recipient of recipients) {
    const claimed = await db.prepare("INSERT INTO email_sends (subscriber_id, edition, status, sent_at) VALUES (?, ?, 'sending', ?) ON CONFLICT DO NOTHING")
      .bind(recipient.id, edition.edition, now.toISOString()).run();
    if (!claimed.meta.changes) continue;
    const unsubscribeUrl = `${origin}/api/email/unsubscribe?token=${encodeURIComponent(recipient.token)}`;
    const content = digestEmail({ jobs, edition: edition.edition, now, unsubscribeUrl: `${origin}/email/unsubscribe?token=${encodeURIComponent(recipient.token)}`, preferencesUrl: `${origin}/dashboard/settings#email`, signedUpAt: recipient.confirmed_at, postalAddress: options.postalAddress, origin });
    try {
      const messageId = await send({ to: recipient.email, from: LIST_SENDER, headers: unsubscribeHeaders(unsubscribeUrl), ...content });
      await db.prepare("UPDATE email_sends SET status='sent', message_id=? WHERE subscriber_id=? AND edition=?").bind(messageId, recipient.id, edition.edition).run();
      sent++;
    } catch (error) {
      const { code } = (error || {}) as DigestError;
      if (code === "E_RATE_LIMIT_EXCEEDED" || code === "E_DAILY_LIMIT_EXCEEDED") {
        // Refused before acceptance, so nothing reached the inbox: release it for a later run and stop for now.
        await db.prepare("DELETE FROM email_sends WHERE subscriber_id=? AND edition=? AND status='sending'").bind(recipient.id, edition.edition).run();
        return { status: "throttled" as const, edition: edition.edition, sent, failed, code };
      }
      // Rejected (suppressed, invalid) or outcome unknown: never resend, so nobody gets an edition twice.
      await db.prepare("UPDATE email_sends SET status='failed' WHERE subscriber_id=? AND edition=?").bind(recipient.id, edition.edition).run();
      failed++;
    }
  }
  return { status: "sent" as const, edition: edition.edition, jobs: jobs.length, sent, failed, remaining: recipients.length === DIGEST_BATCH };
}
