import type { D1Database } from "@/cloudflare-env";
import { confirmReminderEmail, LIST_SENDER, unsubscribeHeaders } from "./emails";
import { CONFIRM_TTL_MS, hashToken, randomToken, type Subscriber } from "./store";
import type { DigestError, DigestSend } from "./digest";

// One reminder, a day after the confirmation email, to someone who signed up for a list and never opened the link
// (docs/email-lists.md). Run from the 10-minute cron. Measured by email_subscribers.confirm_reminder_sent_at and
// confirmed_at.
const BATCH = 10;

export async function sendDueConfirmReminders(db: D1Database, send: DigestSend, options: { postalAddress: string; origin?: string; now?: Date }) {
  const now = options.now ?? new Date(), at = now.toISOString(), origin = options.origin || "https://ugc.community";
  // Not to an address that unsubscribed from anything, and not once the sign-up is a week old (after a long outage).
  const { results } = await db.prepare(`SELECT s.* FROM email_subscribers s
    WHERE s.confirm_remind_at<=? AND s.status='pending' AND s.confirm_reminder_sent_at IS NULL AND s.confirm_sent_at>?
      AND NOT EXISTS (SELECT 1 FROM email_subscribers o WHERE o.email=s.email AND o.status='unsubscribed')
    ORDER BY s.confirm_remind_at LIMIT ?`).bind(at, new Date(now.getTime() - CONFIRM_TTL_MS).toISOString(), BATCH).all<Subscriber & { confirm_remind_at: string }>();
  let sent = 0, failed = 0;
  for (const row of results) {
    const confirmToken = randomToken();
    // Claimed before sending, so overlapping runs can't send it twice, and only if they still haven't confirmed.
    const claimed = await db.prepare(`UPDATE email_subscribers SET confirm_remind_at=NULL, confirm_reminder_hash=?, confirm_reminder_sent_at=?
      WHERE id=? AND status='pending' AND confirm_reminder_sent_at IS NULL`).bind(await hashToken(confirmToken), at, row.id).run();
    if (!claimed.meta.changes) continue;
    const token = encodeURIComponent(row.token);
    const message = confirmReminderEmail(row.list, {
      confirmUrl: `${origin}/api/email/confirm?token=${encodeURIComponent(confirmToken)}`,
      stopUrl: `${origin}/email/unsubscribe?token=${token}`, postalAddress: options.postalAddress,
    });
    try {
      await send({ to: row.email, from: LIST_SENDER, headers: unsubscribeHeaders(`${origin}/api/email/unsubscribe?token=${token}`), ...message });
      sent++;
    } catch (error) {
      const { code } = (error || {}) as DigestError;
      if (code === "E_RATE_LIMIT_EXCEEDED" || code === "E_DAILY_LIMIT_EXCEEDED") {
        // Refused before acceptance: due again on the next run.
        await db.prepare("UPDATE email_subscribers SET confirm_remind_at=?, confirm_reminder_hash=NULL, confirm_reminder_sent_at=NULL WHERE id=?").bind(row.confirm_remind_at, row.id).run();
        return { sent, failed, throttled: true };
      }
      failed++; // Rejected, or outcome unknown: never tried again.
    }
  }
  return { sent, failed, throttled: false };
}
